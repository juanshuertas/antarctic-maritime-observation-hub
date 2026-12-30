// SPDX-License-Identifier: AGPL-3.0-or-later
// Carga de una capa: conserva cada registro tal como viene en el archivo y precalcula su geometría
// en el plano elegido una sola vez, en arreglos tipados.
import { toPolar } from '../polar-smoc-field';
import { POLAR_EDGE, type Frame } from './frame';
import type { CatalogLayer } from './catalog';
import { localFeatures } from './local';

export type Props = Record<string, unknown>;
export interface Shape { rings: Float64Array[]; box: [number, number, number, number]; row: number }
export interface Loaded { layer: CatalogLayer; rows: { lon: number; lat: number; x: number; y: number; props: Props }[]; shapes: Shape[]; time?: string }
interface RawGeometry { type: string; coordinates: unknown; geometries?: RawGeometry[] }
interface RawFeature { geometry: RawGeometry | null; properties: Props }

export const DATA = import.meta.env.BASE_URL + 'data/';

function readLive(id: string, doc: Record<string, unknown>): { features: RawFeature[]; time?: string } {
  const point = (lon: unknown, lat: unknown, properties: Props): RawFeature => ({ geometry: { type: 'Point', coordinates: [Number(lon), Number(lat)] }, properties });
  const time = String(doc.generated_utc ?? doc.fetched_at ?? (doc.metadata as Props | undefined)?.generated_utc ?? '') || undefined;
  const list = (id === 'cameras' ? doc.cameras : id === 'recent_media' ? doc.items : id === 'weather' ? doc.points : null) as Props[] | null;
  if (!list) return { features: doc.features as RawFeature[], time };
  return { time, features: list.filter(p => Number.isFinite(Number(p.lat ?? p.latitude)) && Number(p.lat ?? p.latitude) < -50).map(p => point(p.lon ?? p.longitude, p.lat ?? p.latitude, p)) };
}

export async function loadLayer(layer: CatalogLayer, signal: AbortSignal, frame: Frame): Promise<Loaded> {
  const response = layer.local ? null : await fetch(DATA + layer.file, { signal, cache: layer.live ? 'no-cache' : 'default' });
  if (response && !response.ok) throw new Error(`HTTP ${response.status}`);
  const doc = response ? await response.json() : { features: localFeatures(layer.id) };
  const { features, time } = layer.live ? readLive(layer.id, doc) : { features: doc.features as RawFeature[], time: undefined };
  const rows: Loaded['rows'] = [], shapes: Shape[] = [];
  const step = layer.how === 'area' ? 1.5 : 4;
  const path = (line: number[][], target: Float64Array[]) => {
    // Un borde largo sobre un paralelo es un arco: se parte para no cortarlo con una cuerda recta.
    const out: number[] = [];
    line.forEach((p, i) => {
      if (i) {
        const q = line[i - 1]; let dx = p[0] - q[0]; if (dx > 180) dx -= 360; if (dx < -180) dx += 360;
        const parts = layer.id === 'orbits' ? 1 : Math.min(240, Math.ceil(Math.abs(dx) / step));
        for (let k = 1; k < parts; k++) out.push(...frame.forward(q[0] + dx * k / parts, q[1] + (p[1] - q[1]) * k / parts));
      }
      out.push(...frame.forward(p[0], Math.max(-90, Math.min(0, p[1]))));
    });
    target.push(Float64Array.from(out));
  };
  features.forEach(f => {
    if (!f.geometry || layer.only && Object.entries(layer.only).some(([k, v]) => f.properties[k] !== v)) return;
    const all = f.geometry.type === 'GeometryCollection' ? f.geometry.geometries! : [f.geometry];
    const row = rows.length, rings: Float64Array[] = [];
    let anchor: number[] | null = null;
    for (const g of all) {
      const c = g.coordinates as never;
      if (g.type === 'Point') anchor = c as number[];
      else if (g.type === 'MultiPoint') anchor = (c as number[][])[0];
      else if (g.type === 'LineString') { path(c, rings); anchor ??= (c as number[][])[0]; }
      else if (g.type === 'MultiLineString' || g.type === 'Polygon') { (c as number[][][]).forEach(line => path(line, rings)); anchor ??= (c as number[][][])[0]?.[0] ?? null; }
      else if (g.type === 'MultiPolygon') { (c as number[][][][]).forEach(poly => poly.forEach(line => path(line, rings))); anchor ??= (c as number[][][][])[0]?.[0]?.[0] ?? null; }
    }
    if (!anchor) return;
    const south = rings.length ? rings.some(r => { for (let i = 0; i < r.length; i += 2) if (frame.inverse(r[i], r[i + 1])[1] < -50) return true; return false; }) : anchor[1] < -50;
    if (!south && !layer.world) return;
    const [x, y] = frame.forward(anchor[0], anchor[1]);
    rows.push({ lon: anchor[0], lat: anchor[1], x, y, props: f.properties ?? {} });
    if (rings.length) {
      const box: Shape['box'] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const r of rings) for (let i = 0; i < r.length; i += 2) {
        if (r[i] < box[0]) box[0] = r[i]; if (r[i] > box[2]) box[2] = r[i];
        if (r[i + 1] < box[1]) box[1] = r[i + 1]; if (r[i + 1] > box[3]) box[3] = r[i + 1];
      }
      shapes.push({ rings, box, row });
    }
  });
  return { layer, rows, shapes, time };
}

export const WORLD = POLAR_EDGE;

/** Celda del dato en el plano polar: el tamaño dibujado es el del producto, no uno decorativo. */
export function cellCorners(layer: CatalogLayer, row: Loaded['rows'][number], frame: Frame): [number, number][] {
  if (layer.cell_deg) {
    const [a, b] = [layer.cell_deg[0] / 2, layer.cell_deg[1] / 2], s = Math.max(-90, row.lat - b), n = row.lat + b;
    return ([[row.lon - a, s], [row.lon + a, s], [row.lon + a, n], [row.lon - a, n]] as const).map(p => frame.forward(p[0], p[1]));
  }
  const h = (layer.cell_km ?? 25) * 500, [x, y] = toPolar(row.lon, row.lat);
  return ([[-h, -h], [h, -h], [h, h], [-h, h]] as const).map(([a, b]) => frame.warp(x + a, y + b));
}

export function insideShape(s: Shape, x: number, y: number): boolean {
  if (x < s.box[0] || x > s.box[2] || y < s.box[1] || y > s.box[3]) return false;
  let inside = false;
  for (const r of s.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2)
    if ((r[i + 1] > y) !== (r[j + 1] > y) && x < (r[j] - r[i]) * (y - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) inside = !inside;
  return inside;
}

export function distanceToShape(s: Shape, x: number, y: number, reach: number): number {
  if (x < s.box[0] - reach || x > s.box[2] + reach || y < s.box[1] - reach || y > s.box[3] + reach) return Infinity;
  let best = Infinity;
  for (const r of s.rings) for (let i = 2; i < r.length; i += 2) {
    const dx = r[i] - r[i - 2], dy = r[i + 1] - r[i - 1], t = Math.max(0, Math.min(1, ((x - r[i - 2]) * dx + (y - r[i - 1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(r[i - 2] + dx * t - x, r[i - 1] + dy * t - y));
  }
  return best;
}

/** Valor para mostrar: número con sus decimales originales, fechas en milisegundos a UTC. */
export function showValue(key: string, value: unknown): string {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'number' && value > 3e11 && /time|updated|date/i.test(key)) return new Date(value).toISOString().slice(0, 19).replace('T', ' ') + ' UTC';
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : String(Number(value.toPrecision(7)));
  if (key === 'vantage') return SEEN[String(value)] ?? String(value);
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}
const SEEN: Record<string, string> = { ground: 'desde tierra', vhr: 'satélite de alta resolución', uav: 'dron', 'offshore vessel': 'desde un barco', landsat: 'satélite Landsat', 'ground photo': 'foto desde tierra' };
const PLAIN: Record<string, string> = { ccamlrregion: 'subárea CCRVMA', ccamlr_region: 'subárea CCRVMA', country: 'país', countryname: 'país', operator: 'operador', status: 'estado', season: 'temporada', species: 'especie', vantage: 'forma de contar', altitud_ft: 'altura, en pies', speed_kt: 'velocidad, en nudos', heading_deg: 'rumbo', timestamp_utc: 'hora UTC', matricula: 'matrícula', aerolinea: 'aerolínea', source: 'fuente', callsign: 'vuelo', name: 'nombre' };
export const showKey = (key: string) => PLAIN[key.toLowerCase()] ?? key.replace(/^_+/, '').replace(/_/g, ' ');
export function rowName(layer: CatalogLayer, p: Props, english: boolean): string {
  const v = (layer.name && p[layer.name]) || p.name || p.title;
  if (layer.id === 'isobaths') return `${v} m`;
  if (layer.id === 'pangaea') return `PANGAEA.${p.i}`;
  return v ? String(v) : english ? layer.en : layer.es;
}
