// SPDX-License-Identifier: AGPL-3.0-or-later
// Noche polar. Cada punto de luz sale de un dato y deja un rastro.
import * as THREE from 'three';
import { fromPolar, samplePolarSmoc, toPolar } from './polar-smoc-field';
import type { PolarSmoc } from './polar-smoc-field';

export interface Place { at: [number, number]; weight: number }
export interface NightData {
  heights: Int16Array;
  sea: PolarSmoc;
  stations: Place[];
  visits: Place[];
}

// Una unidad son cien kilómetros.
const UNIT = 100_000;
const HALF = 4_524_000;
const TALL = 1 / 1_500;
const WIDE = 4.6;
const LOOP = 95;

const ICE = [0.62, 0.68, 1.0];
const PEAK = [0.78, 0.52, 1.0];
const COAST = [1.0, 0.86, 0.6];
const WATER = [0.5, 0.52, 0.66];
const FAST = [0.35, 0.85, 0.9];
const LAMP = [1.0, 0.9, 0.7];
const ORB = [0.4, 0.95, 1.0];
const GREEN = [0.25, 0.9, 0.55];

// El viaje: de las Shetland del Sur al mar de Ross.
const ROUTE: [number, number][] = [
  [-56.5, -61.6], [-61.5, -63.6], [-66.0, -65.4],
  [-70.5, -67.0], [-76.0, -68.8], [-83.0, -71.2],
  [-93.0, -71.4], [-103.0, -70.9], [-110.0, -73.4],
  [-121.0, -72.9], [-135.0, -74.0], [-150.0, -76.0],
  [-165.0, -77.2], [178.0, -77.0], [170.5, -74.4],
  [172.5, -71.0],
];

const flat = (lon: number, lat: number) => {
  const [x, y] = toPolar(lon, lat);
  return new THREE.Vector3(x / UNIT, 0, -y / UNIT);
};

export function route() {
  const stops = ROUTE.map(([a, b]) => flat(a, b));
  return new THREE.CatmullRomCurve3(stops, false, 'centripetal');
}

/** Altura del terreno, en metros. */
export function ground(h: Int16Array, x: number, z: number) {
  const n = Math.sqrt(h.length / 2);
  const px = (x * UNIT / HALF / 2 + 0.5) * (n - 1);
  const py = (z * UNIT / HALF / 2 + 0.5) * (n - 1);
  const i = Math.max(0, Math.min(n - 2, Math.floor(px)));
  const j = Math.max(0, Math.min(n - 2, Math.floor(py)));
  const a = px - i, b = py - j;
  const v = (k: number, l: number) => h[l * n + k];
  const top = v(i, j) * (1 - a) + v(i + 1, j) * a;
  const low = v(i, j + 1) * (1 - a) + v(i + 1, j + 1) * a;
  return top * (1 - b) + low * b;
}

/** Dos vértices por punto: la cabeza y la cola del rastro. */
class Cloud {
  at: number[] = [];
  flow: number[] = [];
  tint: number[] = [];
  kind: number[] = [];

  add(p: THREE.Vector3, c: number[], light: number,
      kind = 0, u = 0, w = 0) {
    const seed = Math.random();
    for (let end = 0; end < 2; end++) {
      this.at.push(p.x, p.y, p.z);
      this.flow.push(u, w);
      this.tint.push(c[0], c[1], c[2], light);
      this.kind.push(kind, seed, end);
    }
  }

  geometry() {
    const g = new THREE.BufferGeometry();
    const set = (k: string, v: number[], n: number) =>
      g.setAttribute(k, new THREE.Float32BufferAttribute(v, n));
    set('position', this.at, 3);
    set('flow', this.flow, 2);
    set('tint', this.tint, 4);
    set('kind', this.kind, 3);
    return g;
  }
}

export function build(d: NightData, count: number) {
  const c = new Cloud(), r = Math.random;
  const path = route(), p = new THREE.Vector3();
  const track = path.getSpacedPoints(900);
  const side = (k: number) => {
    const a = track[Math.max(0, k - 1)];
    const b = track[Math.min(900, k + 1)];
    const x = b.x - a.x, z = b.z - a.z;
    const l = Math.hypot(x, z) || 1;
    return [-z / l, x / l];
  };

  // Tierra y mar.
  for (let i = 0; i < count; i++) {
    const k = Math.floor(r() * 901), q = track[k];
    const [sx, sz] = side(k);
    const off = Math.sign(r() - 0.5) * r() ** 1.35 * WIDE;
    const x = q.x + sx * off + (r() - 0.5) * 0.08;
    const z = q.z + sz * off + (r() - 0.5) * 0.08;
    const h = ground(d.heights, x, z);
    if (h <= 0 && r() < 0.5) continue;
    if (h > 0) {
      const t = Math.min(1, h / 2400);
      const wave = Math.sin(x * 19 + 2 * Math.sin(z * 11));
      const fine = wave * 0.05 * Math.min(1, h / 500);
      p.set(x, h * TALL + fine + 0.01, z);
      const near = h < 90;
      const base = near ? COAST : ICE.map(
        (v, n) => v + (PEAK[n] - v) * t);
      c.add(p, base, near ? 0.1 + 0.5 * r() ** 4 : 0.2 + 0.8 * r() ** 2);
    } else {
      const [lon, lat] = fromPolar(x * UNIT, -z * UNIT);
      const v = samplePolarSmoc(d.sea, lon, lat);
      const L = lon * Math.PI / 180;
      const e = v ? v.u * Math.cos(L) + v.v * Math.sin(L) : 0;
      const n = v ? -v.u * Math.sin(L) + v.v * Math.cos(L) : 0;
      const s = Math.min(1, Math.hypot(e, n) / 0.35);
      const tone = WATER.map((w, m) => w + (FAST[m] - w) * s);
      p.set(x, 0, z);
      c.add(p, tone, 0.09 + 0.5 * s * r() ** 2, 1, e, -n);
    }
  }

  // Un farol por cada base. Su sitio es real.
  for (const { at } of d.stations) {
    const q = flat(...at);
    if (Math.min(...track.map(t => t.distanceTo(q))) > WIDE) continue;
    const y = Math.max(0, ground(d.heights, q.x, q.z)) * TALL;
    for (let i = 0; i < 160; i++) {
      p.set(q.x + 0.004 * (r() - 0.5), y + r() * 0.2, q.z);
      c.add(p, LAMP, 0.4, 5);
    }
    for (let i = 0; i < 200; i++) {
      const a = r() * 6.283, f = r() ** 0.5 * 0.022;
      p.set(q.x + Math.cos(a) * f, y + 0.2 + r() * 0.045,
        q.z + Math.sin(a) * f);
      c.add(p, LAMP, 0.7, 5);
    }
    for (let i = 0; i < 200; i++) {
      const a = r() * 6.283, f = 0.05 + 0.03 * Math.floor(r() * 4);
      p.set(q.x + Math.cos(a) * f, y + 0.004, q.z + Math.sin(a) * f);
      c.add(p, LAMP, 0.3, 5);
    }
  }

  // Una esfera por cada sitio visitado.
  for (const { at, weight } of d.visits) {
    const q = flat(...at), size = 0.012 + 0.03 * weight;
    if (Math.min(...track.map(t => t.distanceTo(q))) > WIDE) continue;
    const y = Math.max(0, ground(d.heights, q.x, q.z)) * TALL;
    for (let i = 0; i < 24 + 90 * weight; i++) {
      const a = r() * 6.283, b = Math.acos(2 * r() - 1);
      p.set(q.x + size * Math.sin(b) * Math.cos(a),
        y + 0.16 + size * Math.cos(b),
        q.z + size * Math.sin(b) * Math.sin(a));
      c.add(p, ORB, 0.34, 2);
    }
  }

  // La aurora y la nieve las pone la obra, no un dato.
  for (let i = 0; i < count * 0.2; i++) {
    const k = r() * 900, q = track[Math.floor(k)];
    const [sx, sz] = side(Math.floor(k)), u = r() ** 2;
    const off = 1.7 + 0.8 * Math.sin(k * 0.05) + 0.25 * r();
    const s = r() < 0.5 ? 1 : -1;
    p.set(q.x + sx * off * s, 1.5 + u * 1.5, q.z + sz * off * s);
    c.add(p, u < 0.3 ? GREEN : PEAK, 0.5 * (1 - u), 3);
  }
  for (let i = 0; i < count * 0.04; i++) {
    const q = track[Math.floor(r() * 901)];
    p.set(q.x + (r() - 0.5) * 2, r(), q.z + (r() - 0.5) * 2);
    c.add(p, [1, 1, 1], 0.5, 4);
  }
  return c;
}

export const vertex = `
attribute vec2 flow; attribute vec4 tint; attribute vec3 kind;
uniform float t; uniform float reach; uniform float far;
varying vec4 c;

void main() {
  vec3 p = position;
  float k = kind.x, s = kind.y;

  // El agua va hacia donde va la corriente.
  if (k > .5 && k < 1.5) {
    float f = fract(s + t * .06);
    p.xz += flow * (f - .5) * 1.4;
    p.y += .006 * sin(t + p.x * 9. + p.z * 7.);
  }
  // Las esferas respiran, la aurora ondea, la nieve cae.
  if (k > 1.5 && k < 2.5) p.y += .02 * sin(t * .8 + p.x * 30.);
  if (k > 2.5 && k < 3.5) p.x += .16 * sin(t * .25 + p.z * 2.);
  if (k > 3.5 && k < 4.5) p.y = fract(p.y - t * .03 + s);

  // La cola queda más lejos que la cabeza.
  vec4 v = modelViewMatrix * vec4(p, 1.);
  float hz = -v.z;
  // Faroles y esferas casi no dejan rastro.
  bool still = (k > 1.5 && k < 2.5) || k > 4.5;
  v.z -= kind.z * min(hz * .55, reach) * (still ? .12 : 1.);
  gl_Position = projectionMatrix * v;

  float fog = exp(-hz * far) * smoothstep(.03, .3, hz);
  float twinkle = .72 + .28 * sin(t * 2. + s * 90.);
  float tail = 1. - kind.z;
  c = vec4(tint.rgb, tint.a * fog * twinkle * tail);
}`;

export const fragment = `
varying vec4 c; uniform float gain;
void main() { gl_FragColor = vec4(c.rgb * gain, c.a); }`;

/** Un paso del viaje. */
export function walk(camera: THREE.PerspectiveCamera, d: NightData,
                     path: THREE.CatmullRomCurve3, t: number,
                     look: { x: number; y: number }) {
  const u = (t / LOOP) % 1;
  const here = path.getPointAt(u * 0.955);
  const next = path.getPointAt(Math.min(1, u * 0.955 + 0.035));
  const land = ground(d.heights, here.x, here.z);
  const y = 0.24 + Math.max(0, land) * TALL + 0.012 * Math.sin(t);
  camera.position.set(here.x, y, here.z);
  camera.lookAt(next.x, y + 0.06, next.z);
  // La mirada se inclina hacia el lado donde hay tierra.
  const dx = next.x - here.x, dz = next.z - here.z;
  const l = Math.hypot(dx, dz) || 1;
  const rise = (s: number) => [0.8, 1.4, 2.2].reduce((q, m) => q
    + Math.max(0, ground(d.heights, here.x + dx * 1.2 - dz / l * m * s,
      here.z + dz * 1.2 + dx / l * m * s)), 0);
  const lean = Math.max(-1, Math.min(1, (rise(1) - rise(-1)) / 2500));
  camera.rotateY(look.x - lean * 0.62);
  camera.rotateX(look.y);
  camera.rotateZ(0.012 * Math.sin(t * 0.4));
  // Se apaga al llegar y vuelve a empezar.
  return Math.min(1, u * 30, (1 - u) * 30);
}
