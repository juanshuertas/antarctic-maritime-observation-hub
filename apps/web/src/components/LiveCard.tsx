// SPDX-License-Identifier: AGPL-3.0-or-later
// Lo que ve quien toca la tarjeta: la base adoptada, ahora. El chip nunca cambia; la página sí.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import './live-card.css';
import { distanceKm } from '../lib/passport';

interface Base { name: string; country: string; season: string; lon: number; lat: number }
interface Now { temp: number; wind: number; at: string }
const B = import.meta.env.BASE_URL, RAD = Math.PI / 180, n = (v: number, d = 0) => v.toLocaleString('es-CO', { maximumFractionDigits: d });
let list: Promise<Base[]> | null = null;
export const bases = (): Promise<Base[]> => list ??= fetch(`${B}data/bases_antarticas_olea.geojson`).then(r => r.json()).then((d: { features: { geometry: { coordinates: number[] }; properties: Record<string, string> }[] }) => d.features.map((f): Base => ({ name: f.properties.base, country: f.properties.pais ?? '', season: f.properties.temporada ?? '', lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }))).catch(e => { list = null; throw e; });
export const spot = (b: { lat: number; lon: number }) => `${n(Math.abs(b.lat), 2)}° S, ${n(Math.abs(b.lon), 2)}° ${b.lon < 0 ? 'O' : 'E'}`;
/** Altura del Sol y hora solar, con la fórmula corta de la NOAA (error menor de un grado). */
export function sun(lat: number, lon: number, when = new Date()) {
  const day = (when.getTime() - Date.UTC(when.getUTCFullYear(), 0, 1)) / 86_400_000, g = 2 * Math.PI / 365 * (day - .5), dec = .006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g), eq = 229.18 * (.000075 + .001868 * Math.cos(g) - .032077 * Math.sin(g) - .014615 * Math.cos(2 * g) - .040849 * Math.sin(2 * g));
  const mins = ((when.getUTCHours() * 60 + when.getUTCMinutes() + eq + 4 * lon) % 1440 + 1440) % 1440, h = (mins / 4 - 180) * RAD, up = Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(h)) / RAD, least = Math.asin(Math.sin(lat * RAD) * Math.sin(dec) - Math.cos(lat * RAD) * Math.cos(dec)) / RAD, most = Math.asin(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec)) / RAD;
  return { up, clock: `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(Math.floor(mins % 60)).padStart(2, '0')}`, say: least > 0 ? 'Hoy el Sol no se pone' : most < -.8 ? 'Hoy el Sol no sale' : up > 0 ? 'Es de día' : up > -6 ? 'Está clareando u oscureciendo' : 'Es de noche' };
}
export default function LiveCard({ base: wanted, small = false }: { base: string; small?: boolean }) {
  const [base, setBase] = useState<Base | null | undefined>(), [now, setNow] = useState<Now | null | undefined>(), [pass, setPass] = useState<{ name: string; aos: string } | null>(null), [birds, setBirds] = useState<number | null>(null), [cam, setCam] = useState<{ name: string; km: number } | null>(null), [, tick] = useState(0);
  useEffect(() => { let on = true; setBase(undefined); setNow(undefined); setPass(null); setBirds(null); setCam(null);
    void bases().then(l => l.find(b => b.name === wanted) ?? null).catch(() => null).then(b => { if (!on) return; setBase(b); if (!b) return;
      void fetch(`https://api.open-meteo.com/v1/forecast?latitude=${b.lat.toFixed(3)}&longitude=${b.lon.toFixed(3)}&current=temperature_2m,wind_speed_10m&wind_speed_unit=kmh&timezone=UTC`, { cache: 'no-store', signal: AbortSignal.timeout(12000) }).then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(d => { if (on) setNow(Number.isFinite(d.current?.temperature_2m) ? { temp: d.current.temperature_2m, wind: d.current.wind_speed_10m, at: `${d.current.time}Z` } : null); }).catch(() => { if (on) setNow(null); });
      void import('../lib/observatory-orbits').then(m => m.nextSatellitePasses(b.lat, b.lon, { hours: 4, minElevationDeg: 25, limit: 1 })).then(p => { if (on && p[0]) setPass(p[0]); }).catch(() => {});
      void fetch(`${B}data/web/geojson/penguin_colonies.geojson`).then(r => r.json()).then(d => { if (on) setBirds(d.features.filter((f: { geometry: { coordinates: number[] } }) => distanceKm(b, { lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }) < 60).length); }).catch(() => {});
      void fetch(`${B}data/live/ocean/cameras.json`, { cache: 'no-cache' }).then(r => r.json()).then(d => { const c = d.cameras.map((q: { name: string; lat: number; lon: number }) => ({ name: q.name, km: distanceKm(b, q) })).sort((x: { km: number }, y: { km: number }) => x.km - y.km)[0]; if (on && c?.km < 60) setCam(c); }).catch(() => {}); });
    return () => { on = false; }; }, [wanted]);
  useEffect(() => { const id = setInterval(() => tick(v => v + 1), 20_000); return () => clearInterval(id); }, []);
  if (base === undefined) return <section className="alive" data-small={small || undefined}><p role="status">Buscando la base…</p></section>;
  if (!base) return <section className="alive" data-small={small || undefined}><p>No se pudo cargar esa base.</p></section>;
  const s = sun(base.lat, base.lon), mins = pass ? Math.round((Date.parse(pass.aos) - Date.now()) / 60_000) : 0, mood = s.up > 8 ? 'dia' : s.up > -4 ? 'alba' : 'noche';
  return <section className="alive" data-mood={mood} data-small={small || undefined} aria-label={`${base.name}, ahora`}><i className="alive-sun" style={{ top: `${Math.max(6, Math.min(48, 40 - s.up * .9))}%`, left: `${8 + Number(s.clock.slice(0, 2)) / 24 * 84}%` }} aria-hidden="true" />
    <p>{base.country}. {spot(base)}</p><h2>{base.name}</h2>{now !== null && <strong>{now ? `${n(now.temp)}°` : '…'}</strong>}
    <p className="alive-say">{s.say}. Hora solar: {s.clock}.{now ? ` Viento de ${n(now.wind)} km/h.` : now === null ? ' El tiempo no está disponible ahora.' : ''}</p>
    <ul>{pass && <li><b>{mins <= 0 ? 'Ahora' : `${mins} min`}</b><span>{pass.name} pasa por encima</span></li>}{birds !== null && birds > 0 && <li><b>{birds}</b><span>colonias de pingüinos a menos de 60 km</span></li>}{cam && <li><b>Cámara</b><span>{cam.name}</span></li>}<li><b>{base.season === 'Todo el año' ? '12 meses' : 'Verano'}</b><span>{base.season === 'Todo el año' ? 'hay gente todo el año' : 'es cuando hay gente'}</span></li></ul>
    {!small && <div className="alive-do"><Link to="/observatory">Verla en el mapa</Link>{cam && <Link to="/observatory?ver=camaras">Abrir la cámara</Link>}</div>}
    <small>Tiempo: modelo de Open-Meteo{now ? `, ${now.at.slice(11, 16)} UTC` : ''}. Satélites: posición calculada con SGP4.</small></section>;
}
