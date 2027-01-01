// SPDX-License-Identifier: AGPL-3.0-or-later
// Instalaciones, pistas y sus cámaras: un solo lector para el mapa, la vista cercana y «Antártida en 4D».
import { apart } from './live-planes';
export interface Station { key: string; name: string; lon: number; lat: number; props: Record<string, unknown>; kind: 'base' | 'pista' | 'sitio'; /** nombres y códigos por los que se puede buscar */ words: string[] }
export const slug = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
type F = { geometry: { coordinates: [number, number] }; properties: Record<string, unknown> };
export function readStations(bases: F[], fields: F[], sites: F[] = []): Station[] {
  const text = (v: unknown) => v ? String(v) : '', make = (kind: Station['kind'], f: F, name: string, words: unknown[]): Station => ({ key: `b-${slug(name)}`, name, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], props: f.properties, kind, words: [name, ...words.map(text)].filter(Boolean) });
  return [...bases.map(f => make('base', f, text(f.properties.base), [f.properties.nombre_oficial, f.properties.lugares_cercanos])), ...fields.map(f => make('pista', f, text(f.properties.nombre), [f.properties.codigo, f.properties.identificador])), ...sites.map(f => make('sitio', f, text(f.properties.nombre), []))].filter(s => s.name && Number.isFinite(s.lon) && Number.isFinite(s.lat));
}
let pending: Promise<Station[]> | null = null;
export const loadStations = () => pending ??= (async () => {
  const D = import.meta.env.BASE_URL + 'data/', get = (p: string) => fetch(D + p).then(r => r.ok ? r.json() : null).then(d => (d?.features ?? []) as F[]).catch(() => [] as F[]), [a, b, c] = await Promise.all([get('bases_antarticas_olea.geojson'), get('science/antarctic_airfields.json'), get('verified_layers/iaato_visited_sites.geojson')]); if (!a.length) pending = null; return readStations(a, b, c);
})();
const flat = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
/** Primero el nombre o código exacto, luego el que empieza igual y al final el que lo contiene. A igual parecido gana la base. */
export function findStation(list: Station[], text: string): Station | null { const q = flat(text); if (q.length < 2) return null; let best: Station | null = null, rank = 9; const own = { base: 0, pista: .1, sitio: .2 }; for (const s of list) for (const w of s.words) { const n = flat(w), r = (n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 9) + own[s.kind]; if (r < Math.min(9, rank)) { rank = r; best = s; } } return best; }
export interface NearCam { station: string; url: string; provider: string; third: boolean; km: number }
/** La cámara oficial más cercana. `third`: la publica un agregador, no la base. */
export function nearestCam(list: Station[], lon: number, lat: number): NearCam | null { let best: NearCam | null = null; for (const s of list) { const url = s.props.webcam_url; if (s.kind !== 'base' || typeof url !== 'string' || !url.startsWith('https://')) continue; const km = apart([lon, lat], [s.lon, s.lat]); if (!best || km < best.km) best = { station: s.name, url, provider: String(s.props.webcam_provider ?? ''), third: /tercero|agregador/i.test(`${s.props.webcam_type} ${s.props.webcam_provider}`), km }; } return best; }
