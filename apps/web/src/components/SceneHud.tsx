// SPDX-License-Identifier: AGPL-3.0-or-later
// Los controles de los mapas con volumen: el mismo panel de capas, el mismo calendario, la misma ficha y el mismo «Mirar»
// que el mapa plano. El mapa entrega una escena; aquí se leen las capas prendidas y se le pasan.
import { useCallback, useEffect, useRef, useState } from 'react';
import LivingCard, { type Hit, type Picked } from './LivingCard';
import LivingPanel from './LivingPanel';
import LivingView from './LivingView';
import type { Contact } from './LivingAround';
import type { Catalog } from '../lib/living/catalog';
import { POLAR } from '../lib/living/frame';
import { apart, askLive, LIVE_NORTH, readPlace, toward, writeShare, type Look } from '../lib/living/live-planes';
import { GROUPS_LIVE, goPick, hear, loadCatalog, setLayers, setPick, targetByKey, toggleLayers, useHub } from '../lib/living/hub';
import { flatOnly, type Layers3D } from '../lib/living/layers3d';
import { openFile } from '../lib/living/local';
import { HEAVY, PRESETS, layersOf } from '../lib/living/presets';
import { findStation, loadStations, nearestCam, type Station } from '../lib/living/stations';
import { loadLayer, rowName } from '../lib/living/store';
import type { Target } from '../lib/living/track';
import { earn } from '../lib/achievements';

export interface SceneTools { zoom: (f: number) => void; fly: (lon: number, lat: number) => void; home: () => void; /** centro de lo que se mira; `near` si está tan cerca que vale preguntar por aviones ahí */ center: () => { lon: number; lat: number; near: boolean } }
export interface Tapped { lon: number; lat: number; key?: string; layer?: string; row?: number }
const MONTHS = { es: 'ene feb mar abr may jun jul ago sep oct nov dic'.split(' '), en: 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ') };
export default function SceneHud({ english, view, layers, native, tools, tapped, setTapped, look, setLook, labels, setLabels, playing, setPlaying, seek, extra, go, openNear, version }: {
  english: boolean; /** valor de `ver` en el enlace */ view: string; layers: React.RefObject<Layers3D | null>; /** capas que esta escena dibuja por su cuenta, y qué dice su fila */ native: Record<string, string>; tools: React.RefObject<SceneTools | null>; tapped: Tapped | null; setTapped: (t: Tapped | null) => void;
  look: Look; setLook: (l: Look) => void; labels: boolean; setLabels: (v: boolean) => void; playing: boolean; setPlaying: (v: boolean) => void; seek: (day: number) => void; extra?: React.ReactNode; go: (q: Record<string, string>) => void; openNear: (t: Target) => void; /** cambia cuando la escena ya puede recibir capas */ version: number;
}) {
  const t = (es: string, en: string) => (english ? en : es), on = useHub(s => s.on), pick = useHub(s => s.pick), day = useHub(s => s.day), [catalog, setCatalog] = useState<Catalog | null>(null), [status, setStatus] = useState<Record<string, string>>({}), [times, setTimes] = useState<Record<string, string>>({}), [note, setNote] = useState(''), [mirar, setMirar] = useState(false), [places, setPlaces] = useState<Station[]>([]), [following, setFollowing] = useState<string | null>(null), [sky, setSky] = useState(''), asked = useRef(new Set<string>()), wanted = useRef(on); wanted.current = on;
  const say = useCallback((id: string, text: string) => setStatus(s => s[id] === text ? s : { ...s, [id]: text }), []), number = (n: number) => n.toLocaleString(english ? 'en' : 'es-CO');
  useEffect(() => { let gone = false; void loadCatalog().then(c => { if (!gone) setCatalog(c); }).catch(() => setNote(t('No llegó el catálogo de capas.', 'The layer catalogue did not arrive.'))); void loadStations().then(l => { if (!gone) setPlaces(l); }); return () => { gone = true; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Capas: se traen de a una y solo mientras sigan prendidas.
  useEffect(() => {
    const scene = layers.current; if (!catalog || !scene) return; const abort = new AbortController(); let line = Promise.resolve();
    for (const id of scene.ids()) if (!on.includes(id)) scene.remove(id);
    for (const id of on) { const l = catalog.layers.find(q => q.id === id); if (!l) continue; if (native[id] !== undefined) { say(id, native[id]); continue; } if (flatOnly(l)) { say(id, t('solo en Polar y Un océano', 'only in Polar and One ocean')); continue; } if (scene.has(id) || asked.current.has(id)) continue;
      asked.current.add(id); say(id, t('cargando…', 'loading…')); line = line.then(async () => { try { if (!wanted.current.includes(id)) return say(id, ''); const d = await loadLayer(l, new AbortController().signal, POLAR); if (layers.current !== scene) return; if (wanted.current.includes(id)) scene.add(d); if (d.time) setTimes(q => ({ ...q, [id]: d.time! })); say(id, `${number(d.rows.length)} ${t(d.rows.length === 1 ? 'registro' : 'registros', d.rows.length === 1 ? 'record' : 'records')}`); } catch { say(id, t('no disponible ahora', 'unavailable now')); } finally { asked.current.delete(id); } }); }
    return () => abort.abort();
  }, [on, catalog, version, native]); // eslint-disable-line react-hooks/exhaustive-deps
  const byId = useCallback((id: string) => catalog?.layers.find(l => l.id === id), [catalog]);
  const hitOf = (q: Target): Hit | null => { const layer = byId(q.layer); return layer ? { layer, title: q.title, props: { ...q.props, ...(q.kind === 'site' ? {} : { timestamp_utc: q.kind === 'satellite' ? undefined : q.time }) }, follow: q.key, at: [q.lon, q.lat] } : null; };
  // Lo elegido en la barra o en otro mapa se busca aquí apenas aparece.
  const turn = useHub(s => s.turn), seen = useRef(-1), found = useHub(() => !!targetByKey(pick)); useEffect(() => { if (!pick) { setTapped(null); setFollowing(null); seen.current = turn; return; } if (seen.current === turn || !version) return; const q = targetByKey(pick); if (!q) return; seen.current = turn; tools.current?.fly(q.lon, q.lat); setTapped({ lon: q.lon, lat: q.lat, key: pick }); }, [pick, turn, found, version]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (tapped?.key) setPick(tapped.key); }, [tapped]);
  // Aviones en vivo: por el que se sigue, o por la zona si se mira de cerca.
  useEffect(() => { if (!on.includes('aircraft')) return; const abort = new AbortController(); let busy = false; const ask = async () => { const c = tools.current?.center(), hex = /^p[0-9a-f]{6}$/.test(pick) ? pick.slice(1) : ''; if (busy || document.hidden || !hex && !(c?.near && c.lat <= LIVE_NORTH)) { if (!hex && !c?.near) setSky(t('Acércate, o elige un avión, para verlo en vivo.', 'Zoom in, or pick an aircraft, to see it live.')); return; } busy = true; try { const d = await askLive(hex ? { hex } : { lat: c!.lat, lon: c!.lon }, abort.signal); hear(d); setSky(hex ? t('Siguiendo en vivo, cada 10 segundos.', 'Following live, every 10 seconds.') : `${d.aircraft.length} ${t('aviones en vivo a 460 km del centro.', 'aircraft live within 460 km of the centre.')}`); } catch { if (!abort.signal.aborted) setSky(t('El dato en vivo no responde. Quedan las posiciones de cada 5 minutos.', 'Live data is not responding. The 5-minute positions remain.')); } finally { busy = false; } }; void ask(); const id = setInterval(() => void ask(), 10_000); return () => { abort.abort(); clearInterval(id); }; }, [on, pick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!following) return; const id = setInterval(() => { const q = targetByKey(following); if (q) tools.current?.fly(q.lon, q.lat); }, 2000); return () => clearInterval(id); }, [following]); // eslint-disable-line react-hooks/exhaustive-deps

  const around = (lon: number, lat: number, km: number): Contact[] => { const s = useHub.getState(), out: Contact[] = [], add = (key: string, at: [number, number], hit: Hit) => { const d = apart([lon, lat], at); if (d <= km) out.push({ key, km: d, bearing: toward([lon, lat], at), x: at[0], y: at[1], hit }); }; for (const g of GROUPS_LIVE) if (s.on.includes(g.layer) || g.id === 'site') for (const q of s[g.id]) { const hit = hitOf(q); if (hit) add(q.key, [q.lon, q.lat], hit); } return out.sort((a, b) => a.km - b.km); };
  const card: Picked | null = tapped && catalog ? (() => { const q = tapped.key ? targetByKey(tapped.key) : undefined, hit = q && hitOf(q); if (hit) return { lon: q.lon, lat: q.lat, lines: [], hits: [hit] }; const d = tapped.layer ? layers.current?.loadedOf(tapped.layer) : undefined, row = d?.rows[tapped.row ?? -1]; return row && d ? { lon: row.lon, lat: row.lat, lines: [], hits: [{ layer: d.layer, title: rowName(d.layer, row.props, english), props: row.props, at: [row.lon, row.lat] }] } : null; })() : null;
  const share = (camera = '', key = pick, l: Look = look) => { const u = new URL(location.href), c = tools.current?.center(); u.hash = ''; u.searchParams.set('ver', view); u.searchParams.delete('plano'); writeShare(u.searchParams, { at: c && [c.lon, c.lat, 6], layers: on, look: l, boxes: false, follow: key, camera, day: view === 'fotos4d' ? day : undefined }); return u.toString(); };
  const find = (text: string) => { const at = readPlace(text); if (at) { tools.current?.fly(...at); return ''; } const q = text.trim().toLowerCase(), s = useHub.getState(), hit = GROUPS_LIVE.flatMap(g => s[g.id]).find(x => x.title.toLowerCase() === q) ?? GROUPS_LIVE.flatMap(g => s[g.id]).find(x => x.title.toLowerCase().includes(q)), site = findStation(places, text); if (site && (!hit || hit.kind === 'site')) { const own = targetByKey(site.key); if (own) { goPick(own.key); } else tools.current?.fly(site.lon, site.lat); return site.name; } if (hit) { goPick(hit.key); return hit.title; } return t('No está en este mapa.', 'Not found on this map.'); };
  const bring = async (f?: File) => { if (!f) return; try { const n = await openFile(f); for (const id of ['file_points', 'file_lines']) layers.current?.remove(id); setLayers(s => [...s.filter(q => !q.startsWith('file_')), ...(n.points ? ['file_points'] : []), ...(n.lines ? ['file_lines'] : [])]); setNote(`${f.name}: ${n.points + n.lines} ${t('elementos. Se queda en este equipo.', 'items. It stays on this device.')}`); } catch (e) { setNote(e instanceof Error ? e.message : ''); } };
  const toggle = (ids: string[], value: boolean) => { if (value) for (const id of ids.slice(0, 3)) earn('capas', id); toggleLayers(ids, value); }, when = new Date(Date.UTC(2026, 0, 1 + day)), label = `${when.getUTCDate()} ${MONTHS[english ? 'en' : 'es'][when.getUTCMonth()]}`;
  return <>
    <div className="one-ocean-hud living-hud">
      {catalog && <LivingPanel volume catalog={catalog} on={on} status={status} times={times} english={english} toggle={toggle} options={{ labels, photos: true, measuring: false, distance: '' }} setLabels={setLabels} bring={f => void bring(f)} note={note} preset={kind => setLayers(layersOf(kind, catalog))} extra={extra} heavy={HEAVY}
        openReports={() => go({ ver: 'reportes' })} openData={() => go({ ver: 'datos' })} openStudio={() => go({ ver: 'obras' })} openCameras={() => go({ ver: 'camaras' })} openGoals={() => go({ ver: 'ods' })} satellites={false} openSatellites={() => go({ ver: 'satelital' })} />}
      <div className="ocean-glass ocean-clock"><div className="ocean-row"><button type="button" onClick={() => setPlaying(!playing)} aria-label={playing ? t('Pausar', 'Pause') : t('Reproducir', 'Play')}>{playing ? 'Ⅱ' : '▶'}</button><strong>{label}</strong><span>{t('Día del año · animales', 'Day of the year · animals')}</span></div>
        <input type="range" min="0" max="364" value={day} aria-label={t('Día del año', 'Day of the year')} aria-valuetext={label} onChange={e => seek(Number(e.target.value))} /></div>
    </div>
    <div className="living-zoom ocean-glass"><button type="button" onClick={() => tools.current?.zoom(1.5)} aria-label={t('Acercar', 'Zoom in')}>+</button><button type="button" onClick={() => tools.current?.zoom(1 / 1.5)} aria-label={t('Alejar', 'Zoom out')}>−</button>
      <button type="button" aria-pressed={mirar} onClick={() => setMirar(m => !m)} aria-label={t('Mirar', 'Look')} title={t('Mirar', 'Look')}><svg viewBox="-12 -12 24 24" width="22" height="22" aria-hidden="true"><path d="M-10 0Q0-11 10 0Q0 11-10 0Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle r="3" fill="currentColor" /></svg></button></div>
    {mirar && !card && <LivingView english={english} look={look} setLook={setLook} sky={sky} close={() => setMirar(false)} home={() => { setPick(''); setLook(''); setLayers(PRESETS.balanced!); tools.current?.home(); }} share={() => share()} find={find} />}
    {card && <LivingCard picked={card} english={english} times={times} following={following} follow={id => { setFollowing(id); if (id) setPick(id); }} close={() => { setTapped(null); setFollowing(null); }} canTrack={id => !!id && !!targetByKey(id)} openTrack={id => { const q = targetByKey(id); if (q) openNear(q); }} camera={(lon, lat) => nearestCam(places, lon, lat)} around={around} choose={c => { if (c.hit.follow) { goPick(c.hit.follow); } else tools.current?.fly(c.x, c.y); }}
      openStudio={() => go({ ver: 'obras' })} openCamera={key => go({ ver: 'camaras', canal: key })} openBridge={() => go({ ver: 'puente' })} />}
  </>;
}
