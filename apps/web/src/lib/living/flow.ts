// SPDX-License-Identifier: AGPL-3.0-or-later
// Trazadores de corriente y viento. Se integran en el plano EPSG:3031, donde el polo es un punto
// cualquiera: no hay división por cos(latitud), así que ni se aceleran ni se apilan cerca de 90° S.
// Punto medio (RK2); memoria fija en arreglos tipados, sin crear objetos por fotograma.
import { POLAR, type Frame } from './frame';

export interface PlaneField { half: number; step: number; n: number; u: Float32Array; v: Float32Array }
type Sample = { u: number; v: number } | null;

/** Pasa un campo este/norte a componentes del plano polar, en m/s. Sin dato queda NaN. */
export function planeField(sample: (lon: number, lat: number) => Sample, half: number, step: number, frame: Frame = POLAR): PlaneField {
  const n = Math.round(2 * half / step) + 1, u = new Float32Array(n * n).fill(NaN), v = new Float32Array(n * n).fill(NaN);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const x = -half + i * step, y = -half + j * step;
    if (!x && !y) continue;
    const [lon, lat] = frame.inverse(x, y), s = sample(lon, lat);
    if (!s) continue;
    const a = frame.turn(lon, lat), c = Math.cos(a), k = Math.sin(a);
    u[j * n + i] = s.u * c + s.v * k; v[j * n + i] = -s.u * k + s.v * c;
  }
  return { half, step, n, u, v };
}

/** Bilineal. Exige los cuatro nodos: no se inventa flujo junto a la costa ni más allá del dato. */
export function samplePlane(f: PlaneField, x: number, y: number, out: Float64Array): boolean {
  const gx = (x + f.half) / f.step, gy = (y + f.half) / f.step, i = Math.floor(gx), j = Math.floor(gy);
  if (i < 0 || j < 0 || i >= f.n - 1 || j >= f.n - 1) return false;
  const k = j * f.n + i, a = gx - i, b = gy - j, w0 = (1 - a) * (1 - b), w1 = a * (1 - b), w2 = (1 - a) * b, w3 = a * b;
  out[0] = f.u[k] * w0 + f.u[k + 1] * w1 + f.u[k + f.n] * w2 + f.u[k + f.n + 1] * w3;
  out[1] = f.v[k] * w0 + f.v[k + 1] * w1 + f.v[k + f.n] * w2 + f.v[k + f.n + 1] * w3;
  return !Number.isNaN(out[0]) && !Number.isNaN(out[1]);
}

/** Un paso de punto medio; false si toca tierra, hielo sin dato o el borde del dato. */
export function advect(f: PlaneField, p: Float64Array, seconds: number, scratch: Float64Array): boolean {
  if (!samplePlane(f, p[0], p[1], scratch)) return false;
  const mx = p[0] + scratch[0] * seconds / 2, my = p[1] + scratch[1] * seconds / 2;
  if (!samplePlane(f, mx, my, scratch)) return false;
  p[0] += scratch[0] * seconds; p[1] += scratch[1] * seconds;
  return true;
}

/** Aparición y desaparición suaves según edad/vida, y desvanecido al acercarse al límite del dato. */
export function tracerAlpha(age: number, life: number, radius: number, edge: number, fade: number): number {
  return Math.max(0, Math.min(1, age / 14) * Math.min(1, (life - age) / 24) * Math.min(1, (edge - radius) / fade));
}

/**
 * Puntos con densidad de área uniforme al sur de `south` (espiral de Fibonacci sobre la esfera):
 * [lon, lat]. Una rejilla lat/lon regular amontonaría flechas en el polo.
 */
export function fibonacciCap(count: number, south: number): [number, number][] {
  const top = Math.sin(south * Math.PI / 180), golden = 180 * (3 - Math.sqrt(5));
  return Array.from({ length: count }, (_, i) => {
    const z = -1 + (top + 1) * (i + 0.5) / count;
    return [((i * golden) % 360 + 540) % 360 - 180, Math.asin(z) * 180 / Math.PI];
  });
}

export class Tracers {
  readonly x: Float64Array; readonly y: Float64Array; readonly age: Float32Array; readonly life: Float32Array; readonly wind: Uint8Array;
  count = 0;
  constructor(max: number) {
    this.x = new Float64Array(max); this.y = new Float64Array(max); this.age = new Float32Array(max);
    this.life = new Float32Array(max); this.wind = new Uint8Array(max);
  }
  spawn(i: number, x: number, y: number) { this.x[i] = x; this.y[i] = y; this.age[i] = 0; this.life[i] = 70 + Math.random() * 90; }
}
