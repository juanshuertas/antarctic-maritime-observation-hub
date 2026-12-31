// SPDX-License-Identifier: AGPL-3.0-or-later
// Un solo lugar para lo que comparten los cuatro mapas y los reportes: barcos, aviones, satélites y bases, las capas
// encendidas, el objeto elegido, el día y el sitio que se mira. Aquí se lee una vez; los demás solo miran.
import { create } from 'zustand';
import { fetchOpenVessels } from '../open-vessel-feed';
import { EXTRA_LAYERS, WHY_UNSEEN } from './airfields';
import type { Catalog, CatalogLayer } from './catalog';
import { askLive, readShare, type LiveAnswer } from './live-planes';
import { LOCAL } from './local';
import { QUANTUM_LAYERS } from './quantum';
import { DATA, type Props } from './store';
import { loadStations } from './stations';
import type { Target } from './track';
import type { TrackStatus } from '../../components/LivingFeed';

const TRAFFIC = 'https://raw.githubusercontent.com/juanshuertas/antarctic-maritime-observation-hub/olea-traffic/aircraft.geojson';
export const BALANCED = ['mine', 'cameras', 'social', 'currents', 'migrations', 'satellites', 'vessels', 'aircraft', 'photos', 'bases', 'airfields', 'cables', 'colombia'];
/** Un avión de hace más de una hora ya no es «ahora». Los barcos se oyen por satélite: valen un día en la red abierta y lo que publique el colector. */
export const PLANE_AGE = 3_600_000;
export type Group = 'ship' | 'plane' | 'satellite' | 'site';
export const GROUPS_LIVE: { id: Group; layer: string; es: [string, string]; en: [string, string]; tint: string }[] = [
  { id: 'ship', layer: 'vessels', es: ['barco', 'barcos'], en: ['ship', 'ships'], tint: '#ffffff' }, { id: 'plane', layer: 'aircraft', es: ['avión', 'aviones'], en: ['aircraft', 'aircraft'], tint: '#67e8f9' },
  { id: 'satellite', layer: 'satellites', es: ['satélite', 'satélites'], en: ['satellite', 'satellites'], tint: '#ffd54a' }, { id: 'site', layer: 'bases', es: ['base', 'bases'], en: ['station', 'stations'], tint: '#fb923c' }];

interface Hub {
  ship: Target[]; plane: Target[]; satellite: Target[]; site: Target[]; /** cuándo se leyó por última vez */ at: number; status: TrackStatus | null; down: string[];
  on: string[]; pick: string; /** sube cada vez que alguien pide ir a lo elegido */ turn: number; day: number; spot: [number, number, number] | null;
}
const today = () => Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 1)) / 86_400_000) % 365;
const sent = typeof location === 'undefined' ? null : readShare(new URLSearchParams(location.search));
export const useHub = create<Hub>(() => ({ ship: [], plane: [], satellite: [], site: [], at: 0, status: null, down: [], on: sent?.layers ?? BALANCED, pick: sent?.follow ?? '', turn: 0, day: sent?.day ?? today(), spot: sent?.at ?? null }));
type Change<T> = T | ((v: T) => T);
export const setLayers = (v: Change<string[]>) => useHub.setState(s => ({ on: typeof v === 'function' ? v(s.on) : v }));
export const toggleLayers = (ids: string[], value: boolean) => setLayers(s => value ? [...s.filter(id => !ids.includes(id)), ...ids] : s.filter(id => !ids.includes(id)));
export const setPick = (pick: string) => { if (useHub.getState().pick !== pick) useHub.setState({ pick }); };
/** Elegir desde una lista: además de quedar elegido, el mapa va hasta allá. */
export const goPick = (pick: string) => useHub.setState(s => ({ pick, turn: s.turn + 1 }));
export const setSpot = (spot: Hub['spot']) => useHub.setState({ spot });

let catalog: Promise<Catalog> | null = null;
export const loadCatalog = () => catalog ??= fetch(DATA + 'science/living_catalog.json').then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }).then((c: Catalog) => ({ ...c, layers: [...c.layers.map((l: CatalogLayer) => l.id === 'aircraft' ? { ...l, note: WHY_UNSEEN[0] } : l), ...EXTRA_LAYERS, ...QUANTUM_LAYERS, ...LOCAL] })).catch(e => { catalog = null; throw e; });

/* ---------- lectura ---------- */
export interface Feature { geometry: { coordinates: [number, number] }; properties: Props }
export interface Raw { found: Feature[]; recent: Feature[]; open: Feature[] | null; history: { tracks?: Record<string, [string, number, number][]> } | null; status: TrackStatus | null }
let raw: { until: number; data: Promise<Raw> } | null = null;
/** Los archivos tal como llegan. Quien pida en el mismo minuto recibe la misma lectura. */
export function readRaw(): Promise<Raw> {
  if (raw && Date.now() < raw.until) return raw.data;
  const get = (u: string) => fetch(u, { cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null), live = (n: string) => get(DATA + 'live/' + n);
  const data = Promise.all([live('tracks.geojson'), get(TRAFFIC), live('history.json'), live('status.json'), fetchOpenVessels(86_400).then(q => q.data.features as unknown as Feature[]).catch(() => null)]).then(([found, recent, history, status, open]): Raw => ({ found: found?.features ?? [], recent: recent?.features ?? [], history, status: status?.providers ? status : null, open }));
  raw = { until: Date.now() + 50_000, data }; return data;
}
const num = (v: unknown) => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v), text = (v: unknown) => v === null || v === undefined ? '' : String(v).trim(), course = (v: unknown) => { const h = num(v); return h !== null && h >= 0 && h <= 360 ? h : null; };
const iso = (v: unknown) => { const t = Date.parse(text(v)); return Number.isFinite(t) ? new Date(t).toISOString() : ''; };
export function shipOf(f: Feature): Target | null {
  const p = f.properties, [lon, lat] = f.geometry.coordinates, id = text(p.id ?? p.mmsi); if (!id || ![lon, lat].every(Number.isFinite)) return null; const time = iso(p.timestamp_utc ?? p.timestamp ?? p.observed_at);
  return { key: `v${id}`, kind: 'ship', id, title: text(p.name) || `MMSI ${id}`, lon, lat, km: 0, heading: course(p.heading_deg ?? p.heading ?? p.cog ?? p.course), speedKt: num(p.speed_kt ?? p.sog), time, layer: 'vessels', props: p };
}
export function planeOf(f: Feature): Target | null {
  const p = f.properties, [lon, lat] = f.geometry.coordinates, id = text(p.icao24 ?? p.id); if (!id || ![lon, lat].every(Number.isFinite)) return null;
  return { key: `p${id}`, kind: 'plane', id, title: text(p.callsign ?? p.registration) || id, lon, lat, km: (num(p.altitude_ft) ?? (num(p.alt_m) ?? 0) / .3048) * .0003048, heading: course(p.heading ?? p.heading_deg), speedKt: num(p.speed_kts ?? p.speed_kt), climbFpm: num(p.climb_fpm), time: iso(p.observed_at ?? p.timestamp_utc), layer: 'aircraft', props: p };
}
/** Uno por identificador; gana el dato más nuevo. */
export function newest(list: (Target | null)[], since = 0): Target[] { const m = new Map<string, Target>(); for (const t of list) if (t && (!since || Date.parse(t.time) >= since)) { const old = m.get(t.key); if (!old || t.time > old.time) m.set(t.key, old && !t.props.name && old.props.name ? { ...t, title: old.title } : t); } return [...m.values()]; }

/** Lo que oye adsb.fi mientras alguien mira: entra aquí y lo ven todos. */
export const hear = (d: LiveAnswer) => useHub.setState(s => ({ plane: newest([...s.plane, ...d.aircraft.filter(a => !(a.on_ground && a.lat > -60)).map(a => planeOf({ geometry: { coordinates: [a.lon, a.lat] }, properties: { ...a, source: 'adsb.fi, en vivo' } }))], Date.now() - PLANE_AGE), at: Date.now() }));

let orbits: typeof import('../observatory-orbits') | null = null;
export function placeSatellites(): Target[] {
  return (orbits?.reckonedSatellitePositions()?.features ?? []).map((f): Target => { const p = f.properties as Props, id = text(p.norad_id), [lon, lat] = f.geometry.coordinates; return { key: `s${id}`, kind: 'satellite', id, title: text(p.name), lon, lat, km: Number(p.altitude_km), heading: null, speedKt: null, time: text(p.calculated_at), layer: 'satellites', props: p }; }).filter(t => [t.lon, t.lat, t.km].every(Number.isFinite));
}
async function readOnce() {
  const [r, sky, places] = await Promise.all([readRaw(), import('../observatory-orbits').then(async m => { await m.getActiveSatellitePositions(); orbits = m; return true; }).catch(() => false), loadStations().catch(() => [])]), since = Date.now() - PLANE_AGE;
  useHub.setState(s => ({
    ship: newest([...r.found.filter(f => f.properties.kind === 'vessel').map(shipOf), ...(r.open ?? []).map(shipOf)]), plane: newest([...s.plane, ...r.recent.map(planeOf), ...r.found.filter(f => f.properties.kind === 'aircraft').map(planeOf)], since), satellite: placeSatellites(),
    site: places.filter(p => p.kind === 'base').map((p): Target => ({ key: p.key, kind: 'site', id: p.key.slice(2), title: p.name, lon: p.lon, lat: p.lat, km: 0, heading: null, speedKt: null, time: '', layer: 'bases', props: { ...p.props, source: 'COMNAP' } })),
    status: r.status, at: Date.now(), down: [...(r.open ? [] : ['ship']), ...(r.recent.length || r.found.length ? [] : ['plane']), ...(sky ? [] : ['satellite'])] }));
}
/** Puertas al hielo: Magallanes, Drake, Península, Ross y Ciudad del Cabo. */
const GATES: [number, number][] = [[-53, -71], [-60.5, -62], [-66, -66], [-77, 167], [-34, 18.6]];
/** Si el recolector de cada cinco minutos se atrasa, se le pregunta a adsb.fi por las puertas, de a una. */
async function cover(alone = false) { const last = Math.max(0, ...useHub.getState().plane.map(p => Date.parse(p.time))); if (Date.now() - last < 600_000) return; for (const [lat, lon] of GATES) { if (!users && !alone) return; await askLive({ lat, lon }).then(hear).catch(() => {}); await new Promise(r => setTimeout(r, 1500)); } }
let users = 0, slow = 0, quick = 0;
/** Mientras alguien lo use: barcos y aviones cada minuto, satélites cada cinco segundos. */
export function startHub() {
  if (users++ === 0) { void readOnce().then(() => cover()); slow = window.setInterval(() => { if (!document.hidden) void readOnce().then(() => cover()); }, 60_000); quick = window.setInterval(() => { if (!document.hidden && orbits) useHub.setState({ satellite: placeSatellites() }); }, 5000); }
  return () => { if (--users === 0) { clearInterval(slow); clearInterval(quick); } };
}
export const targetByKey = (key: string) => { const s = useHub.getState(); return key ? s[({ v: 'ship', p: 'plane', s: 'satellite', b: 'site' } as const)[key[0] as 'v'] ?? 'site'].find(t => t.key === key) : undefined; };

/** Foto fija del momento, para los reportes: no se mueve aunque el mapa siga. */
export interface Now { at: string; ship: Target[]; plane: Target[]; satellite: Target[]; pick?: Target }
export async function snapshot(): Promise<Now> { const s = useHub.getState(); if (!s.at || Date.now() - s.at > 120_000) { await readOnce().catch(() => {}); if (!users) await cover(true); } const q = useHub.getState(); return { at: new Date().toISOString(), ship: q.ship, plane: q.plane, satellite: placeSatellites(), pick: targetByKey(q.pick) }; }
