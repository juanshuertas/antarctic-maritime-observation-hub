// SPDX-License-Identifier: AGPL-3.0-or-later
// El Ojo Polar dibuja el mismo contenido en dos planos: el polar (EPSG:3031) y el Spilhaus
// (ESRI:54099, el océano como una sola masa de agua). Aquí vive todo lo que depende del plano;
// el resto del mapa solo usa metros de ese plano. Los dos son conformes.
import { fromPolar, toPolar } from '../polar-smoc-field';

export type XY = [number, number];
export interface Frame {
  id: 'polar' | 'spilhaus'; crs: string;
  /** Semilado del cuadrado que contiene el plano, y centro inicial. */
  half: number; home: XY;
  forward: (lon: number, lat: number) => XY;
  inverse: (x: number, y: number) => XY;
  has: (x: number, y: number) => boolean;
  /** [lon, lat] del punto, o null fuera del mundo: `has` e `inverse` en una sola cuenta, para recorrer píxeles. */
  inside: (x: number, y: number) => XY | null;
  /** Pasa del plano EPSG:3031 (en el que vienen las celdas cuadradas en km) a este plano. */
  warp: (x: number, y: number) => XY;
  /** Ángulo del norte en el plano, en radianes a la derecha del eje vertical. */
  turn: (lon: number, lat: number) => number;
  /** Metros de plano por metro real junto al punto. */
  stretch: (lon: number, lat: number) => number;
  random: () => XY;
  graticule: { line: Float64Array; label?: string }[];
  names: { es: string; en: string; at: XY }[];
}

const RAD = Math.PI / 180;
export const POLAR_EDGE = toPolar(0, -50)[1];

const line = (points: XY[]) => Float64Array.from(points.flat());

export const POLAR: Frame = {
  id: 'polar', crs: 'EPSG:3031', half: POLAR_EDGE, home: [0, 0], forward: toPolar, inverse: fromPolar, warp: (x, y) => [x, y], names: [],
  has: (x, y) => Math.hypot(x, y) <= POLAR_EDGE,
  inside: (x, y) => Math.hypot(x, y) <= POLAR_EDGE ? fromPolar(x, y) : null,
  turn: lon => lon * RAD, stretch: () => 1,
  random: () => { const r = POLAR_EDGE * Math.sqrt(Math.random()), a = Math.random() * 2 * Math.PI; return [r * Math.sin(a), r * Math.cos(a)]; },
  graticule: [
    ...[-60, -70, -80].map(lat => ({ label: `${-lat}° S`, line: line(Array.from({ length: 121 }, (_, i) => toPolar(i * 3, lat))) })),
    ...Array.from({ length: 12 }, (_, i) => ({ line: line([toPolar(i * 30, -85), toPolar(i * 30, -50)]) })),
  ],
};

const NAMES: [string, string, number, number][] = [['Océano Austral', 'Southern Ocean', 110, -57], ['Océano Pacífico', 'Pacific Ocean', -135, -15], ['Océano Atlántico', 'Atlantic Ocean', -20, -25], ['Océano Índico', 'Indian Ocean', 78, -22], ['Paso Drake', 'Drake Passage', -64, -58.5], ['Océano Ártico', 'Arctic Ocean', 0, 80], ['Colombia', 'Colombia', -73, 4]];
const HALF = 16_690_000, NODES = 269;

/** Interpola la malla de direcciones calculada con PROJ. Error medido contra PROJ: < 0,3 km. */
export function spilhausInverse(nav: Int16Array, x: number, y: number): XY | null {
  const u = (x / HALF + 1) * (NODES - 1) / 2, v = (y / HALF + 1) * (NODES - 1) / 2, i = Math.floor(u), j = Math.floor(v);
  if (!(i >= 0 && j >= 0 && i < NODES - 1 && j < NODES - 1)) return null;
  const a = u - i, b = v - j, k = 3 * (j * NODES + i), r = k + 3 * NODES;
  // Esquina fuera del mundo. Sin arreglos ni cierres: se llama por cada píxel del relieve.
  if (!(nav[k] || nav[k + 1] || nav[k + 2]) || !(nav[k + 3] || nav[k + 4] || nav[k + 5]) || !(nav[r] || nav[r + 1] || nav[r + 2]) || !(nav[r + 3] || nav[r + 4] || nav[r + 5])) return null;
  const a1 = 1 - a, b1 = 1 - b;
  const p = (nav[k] * a1 + nav[k + 3] * a) * b1 + (nav[r] * a1 + nav[r + 3] * a) * b;
  const q = (nav[k + 1] * a1 + nav[k + 4] * a) * b1 + (nav[r + 1] * a1 + nav[r + 4] * a) * b;
  const s = (nav[k + 2] * a1 + nav[k + 5] * a) * b1 + (nav[r + 2] * a1 + nav[r + 5] * a) * b;
  return [Math.atan2(q, p) / RAD, Math.atan2(s, Math.hypot(p, q)) / RAD];
}

/**
 * Índice de los nodos de la malla por dirección: celdas cúbicas sobre la esfera unidad. Encuentra el nodo
 * más cercano a una dirección mirando solo las celdas vecinas, en vez de recorrer los 72.361 nodos.
 * Devuelve el mismo nodo que el recorrido completo (máximo producto escalar).
 */
export function nodeIndex(nav: Int16Array) {
  const G = 40, cell = 2 / G, count = NODES * NODES, unit = new Float32Array(3 * count), slot = new Int32Array(G * G * G + 1), list = new Int32Array(count);
  const voxel = (c: number) => Math.min(G - 1, Math.max(0, Math.floor((c + 1) / cell)));
  const keyOf = new Int32Array(count).fill(-1);
  for (let n = 0; n < count; n++) {
    const x = nav[3 * n], y = nav[3 * n + 1], z = nav[3 * n + 2], m = Math.hypot(x, y, z); if (!m) continue;
    unit[3 * n] = x / m; unit[3 * n + 1] = y / m; unit[3 * n + 2] = z / m;
    keyOf[n] = (voxel(x / m) * G + voxel(y / m)) * G + voxel(z / m); slot[keyOf[n] + 1]++;
  }
  for (let c = 0; c < G * G * G; c++) slot[c + 1] += slot[c];
  const fill = slot.slice(0, -1); for (let n = 0; n < count; n++) if (keyOf[n] >= 0) list[fill[keyOf[n]]++] = n;
  /** Nodo de mayor producto escalar con t (unitario), sin contar los que `skip` descarta. */
  return (t: number[], skip?: (i: number, j: number) => boolean): number => {
    const ci = voxel(t[0]), cj = voxel(t[1]), ck = voxel(t[2]); let best = -1, near = Infinity;
    for (let shell = 0; shell < G; shell++) {
      // Todo nodo en una capa más lejana queda al menos a (capa - 1) celdas: si ya hay uno más cerca, se para.
      if (best >= 0 && near <= ((shell - 1) * cell) ** 2) break;
      for (let a = ci - shell; a <= ci + shell; a++) for (let b = cj - shell; b <= cj + shell; b++) for (let c = ck - shell; c <= ck + shell; c++) {
        if (Math.max(Math.abs(a - ci), Math.abs(b - cj), Math.abs(c - ck)) !== shell || a < 0 || b < 0 || c < 0 || a >= G || b >= G || c >= G) continue;
        const key = (a * G + b) * G + c;
        for (let q = slot[key]; q < slot[key + 1]; q++) {
          const n = list[q], dx = unit[3 * n] - t[0], dy = unit[3 * n + 1] - t[1], dz = unit[3 * n + 2] - t[2], d = dx * dx + dy * dy + dz * dz;
          if (d < near && !(skip && skip(n % NODES, Math.floor(n / NODES)))) { near = d; best = n; }
        }
      }
    }
    return best;
  };
}

/** Corta una línea donde salta de un borde del cuadrado al otro. */
export function splitJumps(points: XY[]): XY[][] {
  const parts: XY[][] = [[]];
  points.forEach((p, i) => { if (i && Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]) > 3_000_000) parts.push([]); parts[parts.length - 1].push(p); });
  return parts.filter(part => part.length > 1);
}

export function buildSpilhaus(nav: Int16Array): Frame {
  if (nav.length !== 3 * NODES * NODES) throw new Error('spilhaus_full_nav: tamaño inesperado');
  const inv = (x: number, y: number) => spilhausInverse(nav, x, y), closest = nodeIndex(nav);
  /** Fuera del mundo devuelve el punto válido más próximo hacia el centro. */
  const near = (x: number, y: number): XY => { let k = 1, p = inv(x, y); while (!p) { k *= .995; p = inv(x * k, y * k); } return p; };
  const step_ = 2 * HALF / (NODES - 1), top = HALF * .99999, clamp = (v: number) => Math.max(-top, Math.min(top, v));
  /** Dirección unitaria (esfera) de un punto del plano. */
  const direction = (x: number, y: number) => { const [lon, lat] = near(x, y), a = lon * RAD, b = lat * RAD; return [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)]; };
  /** Inversa numérica: el nodo más cercano de la malla y luego Gauss-Newton. Sirve igual en los polos. */
  const exact = (lon: number, lat: number, hint?: XY): XY => {
    const a = lon * RAD, b = lat * RAD, t = [Math.cos(b) * Math.cos(a), Math.cos(b) * Math.sin(a), Math.sin(b)];
    // El borde del cuadrado es una costura: el nodo más cercano puede estar al otro lado. Si no
    // converge, se busca otra vez lejos de los intentos anteriores.
    const tried: XY[] = []; let result: XY = [0, 0], gap = Infinity;
    for (let turn = 0; turn < 2 && gap > 3e-4; turn++) {
    let bi = 0, bj = 0;
    if (!hint || turn) { const n = closest(t, tried.length ? (i, j) => tried.some(q => Math.hypot(q[0] - i, q[1] - j) < 14) : undefined); if (n >= 0) { bi = n % NODES; bj = Math.floor(n / NODES); } tried.push([bi, bj]); }
    let x = hint && !turn ? hint[0] : clamp(bi * step_ - HALF), y = hint && !turn ? hint[1] : clamp(bj * step_ - HALF);
    for (let n = 0; n < 6; n++) {
      const d = 4000, sx = x > 0 ? -d : d, sy = y > 0 ? -d : d, p = direction(x, y), u = direction(x + sx, y).map((v, i) => (v - p[i]) / sx), v = direction(x, y + sy).map((q, i) => (q - p[i]) / sy), e = t.map((q, i) => q - p[i]);
      const dot = (m: number[], q: number[]) => m[0] * q[0] + m[1] * q[1] + m[2] * q[2], uu = dot(u, u), vv = dot(v, v), uv = dot(u, v), ue = dot(u, e), ve = dot(v, e), det = uu * vv - uv * uv;
      if (!(det > 0)) break;
      const dx = Math.max(-step_, Math.min(step_, (vv * ue - uv * ve) / det)), dy = Math.max(-step_, Math.min(step_, (uu * ve - uv * ue) / det));
      x = clamp(x + dx); y = clamp(y + dy); if (Math.abs(dx) + Math.abs(dy) < 5) break;
    }
    const e = direction(x, y), miss = Math.hypot(e[0] - t[0], e[1] - t[1], e[2] - t[2]); if (miss < gap) { gap = miss; result = [x, y]; }
    }
    return result;
  };
  // Al sur de 45° S el paso de un plano a otro es suave: se tabula una vez cada 100 km y se interpola.
  const step = 100_000, m = 52, side = 2 * m + 1, table = new Float64Array(side * side * 2);
  for (let j = 0; j < side; j++) for (let i = 0; i < side; i++) { const g = fromPolar((i - m) * step, (j - m) * step), o = 2 * (j * side + i), back = i ? o - 2 : j ? o - 2 * side : -1; table.set(exact(g[0], g[1], back < 0 ? undefined : [table[back], table[back + 1]]), o); }
  const warp = (x: number, y: number): XY => {
    const u = x / step + m, v = y / step + m, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= side - 1 || j >= side - 1) return exact(...fromPolar(x, y));
    const a = u - i, b = v - j, k = 2 * (j * side + i), r = k + 2 * side;
    const at = (d: number) => (table[k + d] * (1 - a) + table[k + 2 + d] * a) * (1 - b) + (table[r + d] * (1 - a) + table[r + 2 + d] * a) * b;
    return [at(0), at(1)];
  };
  const forward = (lon: number, lat: number): XY => lat < -47 ? warp(...toPolar(lon, lat)) : exact(lon, lat);
  const north = (lon: number, lat: number): [number, number] => {
    // En latitud alta la diferencia se toma en el plano polar, donde el polo no es singular.
    if (lat < -47) { const [x, y] = toPolar(lon, lat), a = lon * RAD, p = warp(x, y), q = warp(x + 20_000 * Math.sin(a), y + 20_000 * Math.cos(a)); return [q[0] - p[0], q[1] - p[1]]; }
    const p = exact(lon, lat - .1), q = exact(lon, lat + .1); return [q[0] - p[0], q[1] - p[1]];
  };
  const graticule: Frame['graticule'] = [];
  for (const lat of [-80, -60, -40, -20, 0, 20, 40, 60]) splitJumps(Array.from({ length: 181 }, (_, i) => forward(i * 2 - 180, lat)))
    .forEach((part, i) => graticule.push({ line: line(part), label: i ? undefined : lat ? `${Math.abs(lat)}° ${lat < 0 ? 'S' : 'N'}` : '0°' }));
  for (let lon = -180; lon < 180; lon += 30) splitJumps(Array.from({ length: 83 }, (_, i) => forward(lon, i * 2 - 84))).forEach(part => graticule.push({ line: line(part) }));
  return {
    id: 'spilhaus', crs: 'ESRI:54099', half: HALF, home: forward(0, -90), forward, warp, graticule, names: NAMES.map(([es, en, lon, lat]) => ({ es, en, at: forward(lon, lat) })),
    inverse: near,
    has: (x, y) => inv(x, y) !== null, inside: inv,
    turn: (lon, lat) => Math.atan2(...north(lon, lat)),
    stretch: (lon, lat) => lat < -47 ? Math.hypot(...north(lon, lat)) / 20_000 * (1 + Math.sin(71 * RAD)) / (1 - Math.sin(lat * RAD)) : Math.hypot(...north(lon, lat)) / (.2 * 111_195),
    random: () => [(Math.random() * 2 - 1) * HALF, (Math.random() * 2 - 1) * HALF],
  };
}

let pending: Promise<Frame> | null = null;
let navPending: Promise<Int16Array> | null = null;
/** La malla de direcciones Spilhaus (269 × 269 × 3), la misma que arma el plano. */
export function loadSpilhausNav(): Promise<Int16Array> {
  navPending ??= fetch(`${import.meta.env.BASE_URL}data/science/spilhaus_full_nav.bin`)
    .then(r => { if (!r.ok) throw new Error(`spilhaus_full_nav HTTP ${r.status}`); return r.arrayBuffer(); })
    .then(b => new Int16Array(b)).catch(e => { navPending = null; throw e; });
  return navPending;
}
export function loadSpilhaus(): Promise<Frame> {
  pending ??= loadSpilhausNav().then(buildSpilhaus).catch(e => { pending = null; throw e; });
  return pending;
}

/** ETOPO 2022 (NOAA, dominio público) a 10': metros en longitud y latitud, bilineal. */
let etopoPending: Promise<{ z: Int16Array; w: number; h: number }> | null = null;
/** ETOPO 2022 a 10' en metros (fila 0 = 90° N), leído una sola vez. */
export function loadEtopoGrid() {
  etopoPending ??= (async () => {
    const blob = await fetch(`${import.meta.env.BASE_URL}data/science/etopo2022_10min.png`).then(r => { if (!r.ok) throw new Error(`etopo HTTP ${r.status}`); return r.blob(); });
    const image = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }), { width: w, height: h } = image;
    const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d', { willReadFrequently: true })!; g.drawImage(image, 0, 0);
    const px = g.getImageData(0, 0, w, h).data, z = new Int16Array(w * h);
    for (let i = 0; i < z.length; i++) z[i] = px[4 * i] * 256 + px[4 * i + 1] - 12000;
    return { z, w, h };
  })().catch(e => { etopoPending = null; throw e; });
  return etopoPending;
}
export async function loadEtopo(): Promise<(lon: number, lat: number) => number> {
  const { z, w, h } = await loadEtopoGrid();
  return (lon, lat) => {
    const u = (lon + 180) * w / 360, v = Math.max(0, Math.min(h - 1.001, (90 - lat) * h / 180 - 1)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const at = (x: number, y: number) => z[y * w + (x % w + w) % w];
    return (at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) + (at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b;
  };
}
