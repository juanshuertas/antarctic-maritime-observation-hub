// SPDX-License-Identifier: AGPL-3.0-or-later
// Catálogo, escalas de color y glifos del Ojo Polar. El mapa y la leyenda usan exactamente estas
// mismas definiciones: si algo cambia aquí, cambia en los dos.

export type Kind = 'observación' | 'análisis fijo' | 'modelo' | 'censo' | 'referencia' | 'cálculo' | 'trazador modelado';
export type How = 'field' | 'heat' | 'glyph' | 'dots' | 'line' | 'area' | 'arrow' | 'tracer' | 'animals' | 'satellites' | 'vessels';
export interface CatalogLayer {
  id: string; group: string; es: string; en: string; file: string; kind: Kind; how: How; status: string;
  color?: string; glyph?: GlyphName; value?: string; unit?: string; ramp?: RampName; log?: boolean; lo?: number; hi?: number;
  min?: number; max?: number; skip0?: boolean; bearing?: string; size?: string; name?: string; label?: boolean; photo?: string;
  link?: string; month?: string; only?: Record<string, unknown>; resolution?: string; live?: boolean; local?: boolean; world?: boolean; scale?: string; feed?: string; cell_deg?: [number, number]; cell_km?: number;
  time?: string; source?: string; license?: string; reference?: string; note?: string; method?: string;
  records?: number; south?: number; bytes?: number; sha256?: string; fields?: string[];
}
export interface NotDrawn { id: string; file: string; status: string; why: string; records: number; bytes?: number; sha256?: string }
export interface Catalog { south_of: number; layers: CatalogLayer[]; not_drawn: NotDrawn[] }

export const GROUPS: [string, string, string][] = [
  ['live', 'En movimiento', 'Moving'], ['heat', 'Mapas de calor', 'Heat maps'], ['ice', 'Hielo', 'Ice'], ['ocean', 'Océano', 'Ocean'],
  ['air', 'Atmósfera', 'Atmosphere'], ['life', 'Vida', 'Life'], ['geology', 'Minerales y geología', 'Minerals and geology'],
  ['human', 'Cables, bases y presencia', 'Cables, stations, presence'], ['earth', 'Relieve y geofísica', 'Relief and geophysics'],
  ['geo', 'Geopolítica y zonas grises', 'Geopolitics and grey zones'], ['law', 'Tratado y protección', 'Treaty and protection'], ['science', 'Ciencia publicada', 'Published science'],
  ['hidden', 'Lo que el ojo no ve', 'What the eye cannot see'],
];
export const KIND_EN: Record<Kind, string> = {
  'observación': 'observation', 'análisis fijo': 'fixed analysis', modelo: 'model', censo: 'census', referencia: 'reference',
  'cálculo': 'computed', 'trazador modelado': 'modelled tracer',
};

// Escalas perceptualmente uniformes o de luminancia monótona (familias cmocean y matplotlib). Sin arcoíris.
const RAMPS = {
  ice: ['#0b1b3a', '#1f4f8f', '#4f94c4', '#9ccbe0', '#f2fbff'],
  thermal: ['#042333', '#2c3395', '#744992', '#b15f82', '#eb7958', '#fbb43d', '#e8fa5b'],
  haline: ['#2a186c', '#14439c', '#206e8b', '#3c9387', '#5ab978', '#aad85c', '#fdef9a'],
  speed: ['#17233b', '#1f4f6b', '#1f7f83', '#46ad82', '#a0d381', '#fffdcd'],
  algae: ['#122414', '#15603f', '#2c9150', '#74bd6b', '#c3e6a8', '#f3fbe4'],
  diverging: ['#0c5ebe', '#75aabe', '#f1eceb', '#d08b73', '#a52125'],
  heat: ['#1b0c41', '#6a176e', '#bc3754', '#ed6925', '#fbb61a', '#fcffa4'],
} as const;
export type RampName = keyof typeof RAMPS;
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));

export function rampColor(name: RampName, t: number): [number, number, number] {
  const stops = RAMPS[name], x = Math.max(0, Math.min(1, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(x));
  const a = rgb(stops[i]), b = rgb(stops[i + 1]);
  return [0, 1, 2].map(k => Math.round(a[k] + (b[k] - a[k]) * (x - i))) as [number, number, number];
}
export const rampCss = (name: RampName) => `linear-gradient(90deg,${RAMPS[name].join(',')})`;

/** Posición 0–1 de un valor en la escala de su capa. Lo que sale de lo–hi se satura, no se oculta. */
export function scaleOf(layer: Pick<CatalogLayer, 'lo' | 'hi' | 'log'>, value: number): number {
  const lo = layer.lo ?? 0, hi = layer.hi ?? 1;
  if (layer.log) {
    const a = Math.log(Math.max(lo, 1e-9)), b = Math.log(Math.max(hi, 1e-9));
    return b > a ? Math.max(0, Math.min(1, (Math.log(Math.max(value, 1e-9)) - a) / (b - a))) : 1;
  }
  return hi > lo ? Math.max(0, Math.min(1, (value - lo) / (hi - lo))) : 1;
}

// Corrientes y viento: un solo matiz que se aclara con la magnitud. Cada clase, su límite inferior.
export const FLOW = { colors: ['#2f8fb0', '#4fbfd4', '#8fe3e6', '#d6f8f2', '#ffffff'], step: 0.18, unit: 'm/s' };
export const GUST = { colors: ['#6d5bb0', '#9482dc', '#b9abf5', '#ddd6fe', '#ffffff'], step: 5, unit: 'm/s' };

// Glifos en una caja de -1 a 1. La forma distingue el tipo de objeto; el color, la capa.
export const GLYPHS = {
  circle: 'M1 0A1 1 0 1 1-1 0A1 1 0 1 1 1 0Z',
  ring: 'M1 0A1 1 0 1 1-1 0A1 1 0 1 1 1 0ZM.5 0A.5.5 0 1 0-.5 0A.5.5 0 1 0 .5 0Z',
  square: 'M-.85-.85H.85V.85H-.85Z',
  diamond: 'M0-1.1L1 0L0 1.1L-1 0Z',
  triangle: 'M0-1.05L1 .8H-1Z',
  star: 'M0-1.2L.34-.34L1.2 0L.34 .34L0 1.2L-.34 .34L-1.2 0L-.34-.34Z',
  cross: 'M-.95-.5L-.5-.95L0-.45L.5-.95L.95-.5L.45 0L.95 .5L.5 .95L0 .45L-.5 .95L-.95 .5L-.45 0Z',
  drop: 'M0-1.2C.9-.2 .95 .2 .95 .35A.95.85 0 0 1-.95 .35C-.95 .2-.9-.2 0-1.2Z',
  drill: 'M-.75-1H.75V-.45H.32V.55L0 1.2L-.32 .55V-.45H-.75Z',
  rig: 'M-1-.1H-.45L-.2-1.1H.2L.45-.1H1V.35H.75V1.05H.4V.35H-.4V1.05H-.75V.35H-1Z',
  camera: 'M-1-.55H-.45L-.25-.9H.25L.45-.55H1V.75H-1ZM.4 .1A.4.4 0 1 0-.4 .1A.4.4 0 1 0 .4 .1Z',
  ship: 'M0-1.4L.75 1.1L0 .65L-.75 1.1Z',
  plane: 'M0-1.5C.13-1.5 .2-1.25 .2-1V-.42L1.4 .38V.66L.2 .28L.15 .95L.52 1.24V1.46L0 1.3L-.52 1.46V1.24L-.15 .95L-.2 .28L-1.4 .66V.38L-.2-.42V-1C-.2-1.25-.13-1.5 0-1.5Z',
  summer: 'M-.9-.9H.9V.9H-.9ZM-.45-.45V.45H.45V-.45Z',
  closed: 'M-.9-.9H.9V.9H-.9ZM-.5-.25L-.25 0L-.5 .25L-.25 .5L0 .25L.25 .5L.5 .25L.25 0L.5-.25L.25-.5L0-.25L-.25-.5Z',
  runway: 'M-.5-1.3H.5V1.3H-.5ZM-.12-.95V-.45H.12V-.95ZM-.12-.25V.25H.12V-.25ZM-.12 .45V.95H.12V.45Z',
  satellite: 'M-.4-.4H.4V.4H-.4ZM-1.4-.3H-.6V.3H-1.4ZM.6-.3H1.4V.3H.6Z',
} as const;
export type GlyphName = keyof typeof GLYPHS;

const sprites = new Map<string, HTMLCanvasElement>();
/** Glifo rasterizado una sola vez al píxel exacto de la pantalla: nítido y barato de repetir. */
export function glyphSprite(name: GlyphName, color: string, radius: number, dpr: number): HTMLCanvasElement {
  const r = Math.round(radius * 2) / 2, key = `${name}|${color}|${r}|${dpr}`;
  let sprite = sprites.get(key);
  if (sprite) return sprite;
  const half = r * 1.5 + 3;
  sprite = document.createElement('canvas');
  sprite.width = sprite.height = Math.ceil(half * 2 * dpr);
  const c = sprite.getContext('2d')!, path = new Path2D(GLYPHS[name]);
  c.setTransform(dpr * r, 0, 0, dpr * r, sprite.width / 2, sprite.height / 2);
  c.lineJoin = 'round';
  // Halo oscuro (se lee sobre hielo) y filo claro (se lee sobre mar oscuro).
  c.lineWidth = 3.4 / r; c.strokeStyle = 'rgba(2,10,20,.85)'; c.stroke(path);
  if (name !== 'plane') { c.lineWidth = 1.3 / r; c.strokeStyle = 'rgba(255,255,255,.9)'; c.stroke(path); } // en el avión, el filo claro tapaba las alas
  c.fillStyle = color; c.fill(path, 'evenodd');
  sprites.set(key, sprite);
  return sprite;
}

export const formatNumber = (v: number, english: boolean) => {
  const size = Math.abs(v);
  return v.toLocaleString(english ? 'en' : 'es-CO', { maximumFractionDigits: size >= 1000 ? 0 : size >= 10 ? 1 : 3 });
};
export const formatTime = (time?: string) => !time ? '' : /T\d\d:\d\d/.test(time) ? time.slice(0, 16).replace('T', ' ') + ' UTC' : time;
