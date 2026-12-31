// SPDX-License-Identifier: AGPL-3.0-or-later
// Lo que los canales propios leen en vivo: tiempo por base, estado de las cámaras, barcos, sismos y hielo.
import { useEffect, useState } from 'react';
import { DATA } from '../living/store';
import { seaMean } from '../reels/stories';
import type { Show } from './channels';

const kept = new Map<string, { at: number; job: Promise<unknown> }>();
/** Una petición por fuente y se comparte. `keep` en minutos. */
export function get<T>(url: string, keep = 10, wait = 15): Promise<T> {
  const old = kept.get(url); if (old && Date.now() - old.at < keep * 60_000) return old.job as Promise<T>;
  const job = fetch(url, { signal: AbortSignal.timeout(wait * 1000), ...(url.includes('/live/') ? { cache: 'no-cache' as const } : {}) }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
  kept.set(url, { at: Date.now(), job }); job.catch(() => kept.delete(url)); return job as Promise<T>;
}

export interface Weather { name: string; lat: number; lon: number; tz: string; temp: number; feels?: number; wind: number; from?: number; code?: number; night?: boolean; at: string }
const PLACES: [string, number, number, string][] = [['McMurdo', -77.85, 166.67, 'Antarctica/McMurdo'], ['Polo Sur', -90, 0, 'Antarctica/South_Pole'], ['Vostok', -78.46, 106.84, 'Antarctica/Vostok'], ['Palmer', -64.77, -64.05, 'Antarctica/Palmer'], ['Rothera', -67.57, -68.13, 'Antarctica/Rothera'], ['Carlini', -62.24, -58.67, 'America/Argentina/Buenos_Aires'], ['Marambio', -64.24, -56.63, 'America/Argentina/Buenos_Aires'], ['Casey', -66.28, 110.53, 'Antarctica/Casey'], ['Davis', -68.58, 77.97, 'Antarctica/Davis'], ['Mawson', -67.6, 62.87, 'Antarctica/Mawson'], ['Syowa', -69, 39.58, 'Antarctica/Syowa'], ['Dumont d’Urville', -66.66, 140, 'Antarctica/DumontDUrville']];
const METEO = `https://api.open-meteo.com/v1/forecast?latitude=${PLACES.map(p => p[1])}&longitude=${PLACES.map(p => p[2])}&current=temperature_2m,apparent_temperature,wind_speed_10m,wind_direction_10m,weather_code,is_day&timezone=UTC`;
interface Meteo { current: { time: string; temperature_2m: number; apparent_temperature: number; wind_speed_10m: number; wind_direction_10m: number; weather_code: number; is_day: number } }
interface Copy { points: { station: string; latitude: number; longitude: number; temperatureC: number; windKts: number; validAt: string }[] }
/** Modelo de Open-Meteo ahora mismo. Si no responde, la última copia guardada, con su hora. */
export async function weather(): Promise<{ rows: Weather[]; saved: boolean }> {
  try {
    const d = await get<Meteo[]>(METEO, 15, 8);
    return { saved: false, rows: d.map(({ current: c }, i) => ({ name: PLACES[i][0], lat: PLACES[i][1], lon: PLACES[i][2], tz: PLACES[i][3], temp: c.temperature_2m, feels: c.apparent_temperature, wind: c.wind_speed_10m, from: c.wind_direction_10m, code: c.weather_code, night: !c.is_day, at: `${c.time}Z` })).filter(r => Number.isFinite(r.temp) && Number.isFinite(r.wind)) };
  } catch { const d = await get<Copy>(`${DATA}live/weather.json`); return { saved: true, rows: d.points.map(p => ({ name: p.station, lat: p.latitude, lon: p.longitude, tz: PLACES.find(q => q[0] === p.station)?.[3] ?? 'UTC', temp: p.temperatureC, wind: p.windKts * 1.852, at: p.validAt })) }; }
}
/** Códigos de la OMM que usa el modelo. */
export const sky = (code?: number, night?: boolean) => code === undefined ? '' : code === 0 ? night ? 'Noche despejada' : 'Despejado' : code < 3 ? 'Algunas nubes' : code === 3 ? 'Nublado' : code < 50 ? 'Niebla' : code < 58 ? 'Llovizna' : code < 68 ? 'Lluvia. Sí, también pasa' : code < 78 ? 'Nieve' : code < 80 ? 'Hielo en el aire' : code < 83 ? 'Chubascos' : code < 87 ? 'Ráfagas de nieve' : 'Tormenta';

export interface Cam { key: string; name: string; status: string; page: string; lat: number | null; lon: number | null; scene_4d?: string; unchanged_since?: string | null; checked_utc?: string; reason?: string }
export const cameras = () => get<{ generated_utc: string; cameras: Cam[] }>(`${DATA}live/ocean/cameras.json`, 5);
export interface Photos { t: string; image: string }
export const photosOf = async (c: Cam): Promise<Photos[]> => { if (!c.scene_4d) return []; const base = `${DATA}live/ocean/4d/${encodeURIComponent(c.key)}/`, d = await get<{ frames: Photos[] }>(`${base}scene.json`, 5); return d.frames.map(f => ({ t: f.t, image: base + f.image })); };

/** Con más de seis horas una foto ya no es «en vivo». */
export const OLD = 6 * 3_600_000;
const DAYS = 86_400_000, date = (iso: string) => new Date(iso).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' });
/** Aviso honesto de una cámara: apagada, o con la misma foto desde hace más de un día. */
export function camNote(show: Show, cams: Cam[] | null): { off: boolean; say: string } | null {
  const c = cams?.find(q => q.key === (show.cam ?? show.key)); if (!c) return null;
  if (c.status !== 'live') return { off: true, say: 'No está en vivo ahora' };
  if (c.unchanged_since && Date.now() - Date.parse(c.unchanged_since) > DAYS) return { off: true, say: `Misma foto desde el ${date(c.unchanged_since)}` };
  // Las de fotos dependen de nuestro monitor; las demás se ven en la página de su dueño.
  if (!show.cam) return null;
  return c.checked_utc && Date.now() - Date.parse(c.checked_utc) > OLD ? { off: true, say: 'No está en vivo ahora' } : { off: false, say: 'Al día' };
}
export function useCameras() { const [cams, set] = useState<Cam[] | null>(null); useEffect(() => { let on = true; const go = () => cameras().then(d => { if (on) set(d.cameras); }).catch(() => { if (on) set(c => c ?? []); }); void go(); const id = setInterval(go, 5 * 60_000); return () => { on = false; clearInterval(id); }; }, []); return cams; }

export interface Quake { mag: number; place: string; time: number; url: string; lon: number; lat: number }
interface Usgs { features: { geometry: { coordinates: number[] }; properties: { mag: number; place: string; time: number; url: string } }[] }
/** Los últimos treinta días al sur de 45° S, del USGS. Si no responde, el archivo guardado. */
export async function quakes(): Promise<Quake[]> {
  const from = new Date(Math.floor(Date.now() / DAYS - 30) * DAYS).toISOString().slice(0, 10), read = (d: Usgs) => d.features.map(f => ({ ...f.properties, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] })).filter(q => Number.isFinite(q.mag) && Number.isFinite(q.time)).sort((a, b) => b.time - a.time);
  try { const q = read(await get<Usgs>(`https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&maxlatitude=-45&minmagnitude=4&starttime=${from}&orderby=time&limit=120`, 15, 8)); if (q.length) return q; } catch { /* sigue con el archivo */ }
  return read(await get<Usgs>(`${DATA}web/geojson/seismic_events.geojson`, 600));
}
export interface Vessel { name: string; lat: number; lon: number; speed: number | null; at: string }
export const vessels = async (): Promise<Vessel[]> => { const d = await get<{ features: { properties: { kind: string; name: string; lat: number; lon: number; speed_kt: number | null; timestamp_utc: string } }[] }>(`${DATA}live/tracks.geojson`, 5); return d.features.filter(f => f.properties.kind === 'vessel').map(({ properties: p }) => ({ name: p.name, lat: p.lat, lon: p.lon, speed: p.speed_kt, at: p.timestamp_utc })); };
export const bases = async () => (await get<{ features: { geometry: { coordinates: [number, number] } }[] }>(`${DATA}bases_antarticas_olea.geojson`, 600)).features.map(f => f.geometry.coordinates);

export interface News { head: string; tail: string; when: string; source: string; url: string }
const num = (v: number, d = 0) => v.toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d }), long = (t: number | string) => new Date(t).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** Titulares armados con datos, a medida que llegan. Si una fuente falla, su noticia no sale. */
export async function news(add: (n: News[]) => void): Promise<void> {
  const make: (() => Promise<News[]>)[] = [
    async () => { const d = await get<{ years: Record<string, [number, number][]>; last: number; doi: string }>(`${DATA}science/sea_ice_daily.json`, 600), y = String(d.last).slice(0, 4), v = d.years[y].at(-1)![1], m = seaMean(d.years, d.last % 10_000, 1981, 2010), gap = v - m; return [{ head: `${num(v, 2)} millones de km² de mar congelado`, tail: Number.isFinite(m) ? `${num(Math.abs(gap), 2)} millones ${gap < 0 ? 'menos' : 'más'} que lo normal para la fecha.` : 'Medido por satélite.', when: long(String(d.last).replace(/(....)(..)(..)/, '$1-$2-$3')), source: 'NSIDC, media 1981-2010', url: `https://doi.org/${d.doi}` }]; },
    async () => { const q = await quakes(), top = [...q].sort((a, b) => b.mag - a.mag)[0], one = (s: Quake, tail: string): News => ({ head: `Tembló ${num(s.mag, 1)} al sur`, tail: `${s.place}. ${tail}`, when: long(s.time), source: 'USGS', url: s.url }); return top === q[0] ? [one(top, 'El más reciente y el más fuerte de la lista.')] : [one(q[0], 'Es el más reciente.'), one(top, `El más fuerte de ${q.length}.`)]; },
    async () => { const v = await vessels(), fast = v.filter(q => q.speed !== null).sort((a, b) => b.speed! - a.speed!)[0]; return v.length ? [{ head: `${v.length} barcos con señal al sur de 50° S`, tail: fast ? `El más apurado: ${fast.name}, a ${num(fast.speed! * 1.852)} km/h.` : 'Ninguno tiene afán.', when: long(v.map(q => q.at).sort().at(-1)!), source: 'BarentsWatch, AIS por satélite', url: 'https://www.barentswatch.no/' }] : []; },
    async () => { const { rows, saved } = await weather(), cold = [...rows].sort((a, b) => a.temp - b.temp)[0], warm = [...rows].sort((a, b) => b.temp - a.temp)[0]; return [{ head: `${num(cold.temp)} °C en ${cold.name}`, tail: `En ${warm.name}, ${num(warm.temp)} °C. Casi playa.`, when: `${long(cold.at)}, ${cold.at.slice(11, 16)} UTC${saved ? ', última copia' : ''}`, source: 'Modelo Open-Meteo', url: 'https://open-meteo.com/' }]; },
    async () => { const d = await get<{ items: { source: string; scientific_name?: string; page: string; taken: string; lat: number }[] }>(`${DATA}live/ocean/open_media.json`), s = d.items.filter(i => i.source === 'iNaturalist' && i.scientific_name), n = new Set(s.map(i => i.scientific_name)).size, last = [...s].sort((a, b) => b.taken.localeCompare(a.taken))[0]; return last ? [{ head: `Alguien vio ${last.scientific_name}`, tail: `${n} especies en las últimas ${s.length} fotos abiertas.`, when: long(last.taken), source: 'iNaturalist', url: last.page }] : []; },
    async () => { const d = await cameras(), up = d.cameras.filter(c => c.status === 'live').length; return [{ head: `${up} de ${d.cameras.length} cámaras responden`, tail: up < d.cameras.length ? 'Las demás, apagadas.' : 'Todas. Qué raro.', when: `${long(d.generated_utc)}, ${d.generated_utc.slice(11, 16)} UTC`, source: 'Monitor OLEA', url: `${import.meta.env.BASE_URL}observatory?ver=camaras` }]; },
  ];
  await Promise.all(make.map(f => f().then(add).catch(() => {})));
}
