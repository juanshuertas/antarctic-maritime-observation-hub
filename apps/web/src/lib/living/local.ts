// SPDX-License-Identifier: AGPL-3.0-or-later
// Datos de este equipo en el mapa: tus registros y un archivo tuyo. No se suben a ningún servidor.
import { readRecords } from '../field-records';
import type { CatalogLayer } from './catalog';

type Feature = { geometry: { type: string; coordinates: unknown } | null; properties: Record<string, unknown> };
const layer = (id: string, es: string, en: string, more: Partial<CatalogLayer>): CatalogLayer => ({ id, group: 'live', es, en, file: '', kind: 'observación', how: 'glyph', status: 'disponible', local: true, world: true, color: '#f26a1b', source: 'Este equipo', ...more });
export const LOCAL: CatalogLayer[] = [layer('mine', 'Mis registros', 'My records', { glyph: 'star', name: 'tipo', label: true }), layer('file_points', 'Mi archivo: puntos', 'My file: points', { glyph: 'diamond', color: '#ffc30c' }), layer('file_lines', 'Mi archivo: líneas', 'My file: lines', { how: 'line', color: '#ffc30c' })];
let own: Feature[] = [], title = '';
export const ownTitle = () => title;
const flat = (f: Feature) => /Point/.test(f.geometry?.type ?? '');
export function localFeatures(id: string): Feature[] {
  if (id === 'mine') return readRecords().filter(r => r.latitude !== null && r.longitude !== null).map(r => ({ geometry: { type: 'Point', coordinates: [r.longitude, r.latitude] }, properties: { tipo: r.type, fecha: r.recorded_at, notas: r.notes, posicion: r.location_source === 'browser' ? 'GPS del aparato' : 'escrita a mano' } }));
  return own.filter(f => f.geometry && flat(f) === (id === 'file_points'));
}
const rowsOf = (text: string) => { const sep = [',', ';', '\t'].sort((a, b) => text.split('\n')[0].split(b).length - text.split('\n')[0].split(a).length)[0]; return text.split(/\r?\n/).filter(l => l.trim()).map(l => { const out = ['']; let q = false; for (const c of l) { if (c === '"') q = !q; else if (c === sep && !q) out.push(''); else out[out.length - 1] += c; } return out.map(v => v.trim()); }); };
/** GeoJSON, CSV con latitud y longitud, GPX o KML. */
export async function openFile(file: File): Promise<{ points: number; lines: number }> {
  if (file.size > 30_000_000) throw new Error('El archivo pasa de 30 MB.'); const text = await file.text(), kind = file.name.toLowerCase().split('.').pop()!; let found: Feature[] = [];
  if (kind === 'geojson' || kind === 'json') { const d = JSON.parse(text); found = (d.type === 'FeatureCollection' ? d.features : d.type === 'Feature' ? [d] : d.type ? [{ geometry: d, properties: {} }] : []).map((f: Feature) => ({ geometry: f.geometry, properties: f.properties ?? {} })); }
  else if (kind === 'gpx' || kind === 'kml') {
    const x = new DOMParser().parseFromString(text, 'application/xml'), pair = (n: Element) => [Number(n.getAttribute('lon')), Number(n.getAttribute('lat'))], say = (n: Element) => ({ name: n.querySelector('name')?.textContent ?? undefined });
    if (kind === 'gpx') { x.querySelectorAll('wpt').forEach(n => found.push({ geometry: { type: 'Point', coordinates: pair(n) }, properties: say(n) })); x.querySelectorAll('trkseg,rte').forEach(n => found.push({ geometry: { type: 'LineString', coordinates: [...n.querySelectorAll('trkpt,rtept')].map(pair) }, properties: say(n.parentElement ?? n) })); }
    else x.querySelectorAll('Placemark').forEach(n => { const c = [...n.querySelectorAll('coordinates')].map(q => (q.textContent ?? '').trim().split(/\s+/).map(p => p.split(',').slice(0, 2).map(Number))); for (const l of c) found.push({ geometry: l.length === 1 ? { type: 'Point', coordinates: l[0] } : { type: 'LineString', coordinates: l }, properties: say(n) }); });
  } else {
    const [head, ...rows] = rowsOf(text), low = head.map(h => h.toLowerCase()), at = (re: RegExp) => low.findIndex(h => re.test(h)), la = at(/^(lat|latitud|latitude|latdec|y)/), lo = at(/^(lon|lng|longitud|longitude|londec|x)/); if (la < 0 || lo < 0) throw new Error('El CSV necesita una columna de latitud y otra de longitud.'); const num = (v?: string) => v ? Number(v.replace(',', '.')) : NaN;
    found = rows.map(r => ({ geometry: { type: 'Point', coordinates: [num(r[lo]), num(r[la])] }, properties: Object.fromEntries(head.map((h, i) => [h, r[i]]).filter(([, v]) => v)) }));
  }
  const good = (c: unknown): boolean => Array.isArray(c) && (typeof c[0] === 'number' ? Number.isFinite(c[0]) && Number.isFinite(c[1]) && Math.abs(c[1] as number) <= 90 : c.length > 0 && c.every(good)); found = found.filter(f => f.geometry && good(f.geometry.coordinates)); if (!found.length) throw new Error('No encontré posiciones en ese archivo.');
  own = found; title = file.name; return { points: found.filter(flat).length, lines: found.filter(f => !flat(f)).length };
}
