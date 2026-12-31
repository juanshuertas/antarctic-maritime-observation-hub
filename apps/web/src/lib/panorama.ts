// SPDX-License-Identifier: AGPL-3.0-or-later
// Cámaras y fotos de 360°. Sigue el giro de una vista comparando cuadros, sabe cuándo volvió al inicio
// y corta fotos equirectangulares en vistas derechas, que es lo que un modelo sabe leer.
import { joinWindows, type Box, type Window } from './detect';

const W = 240, B = 14, REACH = Math.round(W * .42);
export interface Print { v: Float32Array; busy: number }
/** Huella de un cuadro: 14 franjas de brillo sin el tono general, para que la luz no cuente. Recibe RGBA. */
export function printOf(px: ArrayLike<number>, w: number, h: number): Print {
  const v = new Float32Array(W * B), y0 = h * .08, y1 = h * .9; let busy = 0;
  for (let b = 0; b < B; b++) { const from = Math.floor(y0 + (y1 - y0) * b / B), to = Math.max(from + 1, Math.floor(y0 + (y1 - y0) * (b + 1) / B)), row = new Float32Array(W), sum = new Float32Array(W + 1);
    for (let x = 0; x < W; x++) { const a = Math.floor(x * w / W), z = Math.max(a + 1, Math.floor((x + 1) * w / W)); let s = 0, n = 0; for (let y = from; y < to; y++) for (let i = a; i < z; i++) { const k = (y * w + i) * 4; s += px[k] * .3 + px[k + 1] * .59 + px[k + 2] * .11; n++; } row[x] = s / n; sum[x + 1] = sum[x] + row[x]; }
    for (let x = 0; x < W; x++) { const a = Math.max(0, x - 14), z = Math.min(W, x + 15), q = row[x] - (sum[z] - sum[a]) / (z - a); v[b * W + x] = q; busy += q * q; } }
  return { v, busy: Math.sqrt(busy / v.length) };
}
/** Cuánto giró la vista de `a` a `b`, en fracciones del ancho (positivo hacia la derecha), y qué tan segura es la comparación. */
export function shiftBetween(a: Print, b: Print, reach = REACH, center = 0): { shift: number; sure: number } {
  const at = (s: number) => { let ab = 0, aa = 0, bb = 0; const from = Math.max(W * .24, s), to = Math.min(W * .76, W + s); if (to - from < W * .3) return -1; for (let k = 0; k < B; k++) for (let x = Math.ceil(from); x < to; x++) { const p = a.v[k * W + x], q = b.v[k * W + x - s]; ab += p * q; aa += p * p; bb += q * q; } return ab / Math.sqrt(aa * bb + 1e-6); };
  let best = 0, top = -2; for (let s = center - reach; s <= center + reach; s++) { const v = at(s); if (v > top) { top = v; best = s; } }
  const l = at(best - 1), r = at(best + 1), d = l - 2 * top + r, fine = d < -1e-6 && l > -1 && r > -1 ? Math.max(-.5, Math.min(.5, .5 * (l - r) / d)) : 0; return { shift: (best + fine) / W, sure: top };
}

export type Turn = 'girando' | 'quieta' | 'perdida' | 'vuelta' | 'rebote';
/** Sigue el giro. Las distancias van en anchos de vista: `at` es dónde mira ahora, contando desde el inicio. */
export class SpinTracker {
  at = 0; low = 0; high = 0; full = 0; still = 0; private last: Print | null = null; private base = 0; private round = 0; private marks: { at: number; print: Print }[] = []; private lost = 0; private votes: number[] = []; private closing = 0;
  add(p: Print): { state: Turn; at: number; moved: number } {
    if (this.full) return { state: 'vuelta', at: this.at, moved: 0 };
    if (!this.last) { this.last = p; this.marks.push({ at: 0, print: p }); return { state: 'quieta', at: 0, moved: 0 }; }
    const { shift, sure } = shiftBetween(this.last, p);
    if (sure < .42 || p.busy < .35) { if (++this.lost > 5) this.reset(p); return { state: 'perdida', at: this.at, moved: 0 }; }
    // Se compara contra una huella fija hasta avanzar un poco: así un giro lento no acumula error.
    const now = this.base + shift, moved = now - this.at; this.lost = 0; if (Math.abs(moved) < .0012) { this.still++; return { state: 'quieta', at: this.at, moved: 0 }; }
    this.still = 0; this.at = now; if (Math.abs(shift) > .035) { this.last = p; this.base = now; } const fresh = this.at > this.high || this.at < this.low; this.low = Math.min(this.low, this.at); this.high = Math.max(this.high, this.at);
    if (fresh && this.marks.every(m => Math.abs(m.at - this.at) >= .12)) this.marks.push({ at: this.at, print: p });
    // Volvió cuando tres huellas del comienzo coinciden seguidas y todas dan la misma vuelta.
    if (this.high - this.low > 1.15 && fresh && Math.abs(this.at - this.closing) > .05) { this.closing = this.at; let hit = 0, top = .72; const right = this.at === this.high;
      for (const m of this.marks) { const gap = right ? this.at - m.at : m.at - this.at; if (gap < 1.15) continue; if (right ? m.at > this.low + .9 : m.at < this.high - .9) continue; const q = shiftBetween(m.print, p, Math.round(W * .3)); if (q.sure > top && Math.abs(q.shift) < .3) { top = q.sure; hit = Math.abs(this.at - m.at - q.shift); } }
      if (!hit) this.votes = []; else { this.votes = [...this.votes.filter(v => Math.abs(v - hit) < .04 * hit), hit]; if (this.votes.length >= 4) this.round = [...this.votes].sort((x, y) => x - y)[this.votes.length >> 1]; } }
    // Se sabe cuánto mide la vuelta un poco antes de terminarla: falta ver ese último pedazo.
    if (this.round && this.high - this.low >= this.round) { this.full = this.round; return { state: 'vuelta', at: this.at, moved }; }
    const back = Math.min(this.high - this.at, this.at - this.low), span = this.high - this.low; return { state: span > 1 && back > .5 ? 'rebote' : 'girando', at: this.at, moved };
  }
  reset(p: Print) { this.at = this.base = this.round = this.low = this.high = this.lost = this.still = this.closing = 0; this.votes = []; this.last = p; this.marks = [{ at: 0, print: p }]; this.resets++; }
  resets = 0;
}

/** Une lo leído en cada vista sobre la vuelta entera. `at` y `width` en anchos de vista; sin vuelta completa no se cierra el círculo. */
export function joinLap(views: { at: number; width: number; boxes: Box[] }[], from: number, span: number, closed: boolean): Box[] {
  const parts = views.map(v => { let x = (v.at - v.width / 2 - from) / span; if (closed) x = ((x % 1) + 1) % 1; return { window: { x, width: v.width / span } as Window, boxes: v.boxes }; });
  return joinWindows(parts, 1, closed, .3);
}

/** Vistas derechas de una foto equirectangular: ocho rumbos sobre el horizonte, cada una de 80° de ancho. */
export const EYES = Array.from({ length: 8 }, (_, i) => ({ yaw: i * Math.PI / 4, pitch: -.06 })), FOV = 80 * Math.PI / 180;
/** Cuánto sube y baja desde el horizonte una foto que da la vuelta completa: 90° si es 2:1; menos si es una franja más ancha. */
export const reachOf = (w: number, h: number) => Math.min(Math.PI / 2, Math.PI * h / w);
const STRAIGHT = 50 * Math.PI / 180, LOW = 60 * Math.PI / 180;
export interface Eye { yaw: number; pitch: number; fov: number; ring: number }
/** Vistas para leer una foto que da la vuelta. Sin vistas (lista vacía) si es una franja angosta: ahí casi no se deforma y basta con ventanas.
 * Antes solo había el anillo del horizonte y quedaba sin leer lo que está más abajo de unos 40°: la cubierta, el hielo junto al casco, los animales cerca de la cámara.
 * Ahora un segundo anillo mira 45° hacia abajo. El cielo por encima de unos 40° y el pie de la cámara siguen sin leerse. */
export function eyesFor(w: number, h: number): Eye[] {
  const reach = reachOf(w, h); if (reach < STRAIGHT) return [];
  const full = reach > Math.PI / 2 - .01, eyes: Eye[] = EYES.map(e => ({ yaw: e.yaw, pitch: full ? e.pitch : 0, fov: FOV, ring: 0 }));
  // Doce vistas de 70°, 45° hacia abajo: mirando hacia abajo, lo que no cae al centro de la vista sale inclinado y el modelo lo pierde; con seis se perdía casi todo entre dos vistas.
  if (reach >= LOW) for (let i = 0; i < 12; i++) eyes.push({ yaw: (i + .5) * Math.PI / 6, pitch: -45 * Math.PI / 180, fov: 70 * Math.PI / 180, ring: 1 });
  return eyes;
}
/** Lado de la vista en píxeles: tantos por grado como la foto, entre 320 y 960 (lo que mira el modelo). */
export const sideOf = (w: number, e: Eye) => Math.max(320, Math.min(960, Math.round(w * e.fov / (2 * Math.PI) * 1.15)));
/** Punto de la vista (de 0 a 1) a la foto entera (de 0 a 1). `reach`: cuánto sube y baja la foto desde el horizonte. */
export function toSphere(x: number, y: number, yaw: number, pitch: number, fov = FOV, reach = Math.PI / 2): [number, number] {
  const k = Math.tan(fov / 2), a = (x * 2 - 1) * k, b = (1 - y * 2) * k, c = Math.cos(pitch), s = Math.sin(pitch), up = b * c + s, ahead = c - b * s, lon = yaw + Math.atan2(a, ahead), lat = Math.atan2(up, Math.hypot(a, ahead)); return [(((lon / (2 * Math.PI) + .5) % 1) + 1) % 1, .5 - lat / (2 * reach)];
}
/** Vista derecha cuadrada de `side` píxeles. Lo que queda fuera de una franja se pinta gris, sin estirar el borde. */
export function viewOf(px: ArrayLike<number>, w: number, h: number, yaw: number, pitch: number, side: number, fov = FOV, reach = Math.PI / 2): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(side * side * 4).fill(128); for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) { const [u, v] = toSphere((i + .5) / side, (j + .5) / side, yaw, pitch, fov, reach), o = (j * side + i) * 4; if (v < -.5 / h || v > 1 + .5 / h) continue; const x = u * w - .5, y = Math.max(0, Math.min(h - 1.001, v * h - .5)), x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, a = ((x0 % w) + w) % w, b = (a + 1) % w, y1 = Math.min(h - 1, y0 + 1); for (let c = 0; c < 3; c++) out[o + c] = (px[(y0 * w + a) * 4 + c] * (1 - fx) + px[(y0 * w + b) * 4 + c] * fx) * (1 - fy) + (px[(y1 * w + a) * 4 + c] * (1 - fx) + px[(y1 * w + b) * 4 + c] * fx) * fy; } return out;
}
/** Una caja de la vista, llevada a la foto entera. */
export function boxToSphere(b: Box, yaw: number, pitch: number, fov = FOV, reach = Math.PI / 2): Box {
  const mid = toSphere(b.x + b.w / 2, b.y + b.h / 2, yaw, pitch, fov, reach)[0], us: number[] = [], vs: number[] = []; for (let i = 0; i <= 4; i++) for (const [x, y] of [[b.x + b.w * i / 4, b.y], [b.x + b.w * i / 4, b.y + b.h], [b.x, b.y + b.h * i / 4], [b.x + b.w, b.y + b.h * i / 4]]) { const [u, v] = toSphere(x, y, yaw, pitch, fov, reach); us.push(((u - mid + 1.5) % 1) - .5); vs.push(v); } const l = Math.min(...us), r = Math.max(...us), t = Math.max(0, Math.min(...vs)); return { ...b, x: (mid + l + 1) % 1, w: r - l, y: t, h: Math.min(1, Math.max(...vs)) - t };
}
/** ¿La vista la ve entera? Lo cortado por un borde se deja a la vista vecina, que lo ve completo. */
export const whole = (b: Box, e: Eye, low: boolean) => (b.w >= .3 || b.x > .004 && b.x + b.w < .996) && (!low || b.h >= .3 || (e.ring ? b.y > .004 : b.y + b.h < .996));
/** ¿El borde izquierdo continúa en el derecho? Solo así una foto ancha es una vuelta completa. */
export function wraps(px: ArrayLike<number>, w: number, h: number): boolean {
  let seam = 0, near = 0, n = 0; for (let y = Math.floor(h * .15); y < h * .85; y++) { const o = y * w * 4; for (let c = 0; c < 3; c++) { seam += Math.abs(px[o + c] - px[o + (w - 1) * 4 + c]); near += (Math.abs(px[o + 8 + c] - px[o + c]) + Math.abs(px[o + (w - 1) * 4 + c] - px[o + (w - 3) * 4 + c])) / 2; n++; } } return seam / n < 5 + 2.2 * near / n;
}
/** Una foto 2:1 es una esfera aunque la costura no case (cámaras que cosen con distinta luz a cada lado). */
export const isRound = (px: ArrayLike<number>, w: number, h: number) => Math.abs(w / h - 2) < .02 || wraps(px, w, h);
/** Lo mismo visto desde dos rumbos se cuenta una vez. */
export const joinSphere = (boxes: Box[]) => joinWindows([{ window: { x: 0, width: 1 }, boxes }], 1, true, .3);
/** Lee una foto que da la vuelta por vistas derechas. `read` recibe los píxeles RGBA de una vista cuadrada; devuelve null si la foto es una franja angosta. */
export async function readSphere(px: ArrayLike<number>, w: number, h: number, read: (view: Uint8ClampedArray<ArrayBuffer>, side: number, eye: Eye) => Promise<Box[]>, step?: (done: number, all: number) => void): Promise<Box[] | null> {
  const eyes = eyesFor(w, h); if (!eyes.length) return null; const reach = reachOf(w, h), low = eyes.some(e => e.ring), seen: Box[] = [];
  for (const [i, e] of eyes.entries()) { step?.(i, eyes.length); const side = sideOf(w, e); for (const b of await read(viewOf(px, w, h, e.yaw, e.pitch, side, e.fov, reach), side, e)) if (whole(b, e, low)) seen.push(boxToSphere(b, e.yaw, e.pitch, e.fov, reach)); }
  return joinSphere(seen);
}
