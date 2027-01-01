// SPDX-License-Identifier: AGPL-3.0-or-later
// Núcleo del relieve sombreado del Ojo Polar sobre arreglos planos, sin cierres ni objetos: la misma cuenta
// existe en Blood (blood/olea-relieve) y en Rust (crates/olea-relieve), compiladas a WebAssembly, y esta
// versión en TypeScript es la de respaldo y la vara con que se comparan. Cambiar una obliga a cambiar las tres
// (scripts/test-relieve.mjs lo comprueba píxel a píxel).
//
// Entradas:
// - grid: IBCSO v2 (metros, int16, filas desde 50° S hacia el sur), ya sin la codificación por diferencias.
// - etopo: ETOPO 2022 a 10' (metros, int16, filas desde 90° N), solo en el plano Spilhaus; vacío en el polar.
// - nav: malla de direcciones Spilhaus (269 × 269 × 3, int16), solo en el plano Spilhaus.
// - p: parámetros, en el orden de P (abajo).
// - out: RGBA de w × h; z y land, memoria de trabajo de w × h.

/** Posiciones dentro del arreglo de parámetros `p`. */
export const P = {
  w: 0, h: 1, x0: 2, y0: 3, step: 4, frame: 5,
  ibLon: 6, ibLat: 7, ibStepLon: 8, ibStepLat: 9, ibRows: 10, ibCols: 11, ibNodata: 12, ibNorth: 13, ibSeam: 14,
  etW: 15, etH: 16,
  polarEdge: 17, polarScale: 18, c2: 19, c4: 20, c6: 21, c8: 22,
  half: 23, nodes: 24,
  /** 13 tramos de rampa de color (mar 5, tierra 4, hielo 4), cada uno [z, r, g, b]. */
  ramps: 25,
  length: 25 + 13 * 4,
} as const;

export const FRAME_POLAR = 0, FRAME_SPILHAUS = 1;

const RAD = Math.PI / 180;

function ramp(p: Float64Array, first: number, count: number, z: number, rgb: Float64Array) {
  let i = 1;
  while (i < count - 1 && z > p[first + i * 4]) i++;
  const a = first + (i - 1) * 4, b = first + i * 4, t = Math.max(0, Math.min(1, (z - p[a]) / (p[b] - p[a])));
  for (let k = 0; k < 3; k++) rgb[k] = p[a + k + 1] + (p[b + k + 1] - p[a + k + 1]) * t;
}

function ibcso(grid: Int16Array, p: Float64Array, lon: number, lat: number) {
  if (lat > p[P.ibNorth]) return 0;
  const rows = p[P.ibRows], cols = p[P.ibCols], nodata = p[P.ibNodata];
  const fx = (lon - p[P.ibLon]) / p[P.ibStepLon] - .5, fy = Math.min(rows - 1, Math.max(0, (lat - p[P.ibLat]) / p[P.ibStepLat] - .5));
  const c0 = Math.floor(fx), r0 = Math.floor(fy), r1 = Math.min(rows - 1, r0 + 1), tx = fx - c0, ty = fy - r0;
  const ca = ((c0 % cols) + cols) % cols, cb = (((c0 + 1) % cols) + cols) % cols;
  const at = (r: number, c: number) => { const v = grid[r * cols + c]; return v === nodata ? 0 : v; };
  const top = at(r0, ca) * (1 - tx) + at(r0, cb) * tx, bottom = at(r1, ca) * (1 - tx) + at(r1, cb) * tx;
  return (top * (1 - ty) + bottom * ty) * Math.min(1, (p[P.ibNorth] - lat) / p[P.ibSeam]);
}

function etopoAt(etopo: Int16Array, p: Float64Array, lon: number, lat: number) {
  const w = p[P.etW], h = p[P.etH];
  const u = (lon + 180) * w / 360, v = Math.max(0, Math.min(h - 1.001, (90 - lat) * h / 180 - 1)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
  const ia = ((i % w) + w) % w, ib = (((i + 1) % w) + w) % w;
  return (etopo[j * w + ia] * (1 - a) + etopo[j * w + ib] * a) * (1 - b) + (etopo[(j + 1) * w + ia] * (1 - a) + etopo[(j + 1) * w + ib] * a) * b;
}

/** [lon, lat] del punto del plano, en `at`; false fuera del mundo. */
function inside(nav: Int16Array, p: Float64Array, x: number, y: number, at: Float64Array) {
  if (p[P.frame] === FRAME_POLAR) {
    const r = Math.hypot(x, y); if (r > p[P.polarEdge]) return false;
    const chi = Math.PI / 2 - 2 * Math.atan(r / p[P.polarScale]), s2 = Math.sin(2 * chi), c2 = Math.cos(2 * chi);
    const s4 = 2 * s2 * c2, c4 = 1 - 2 * s2 * s2, s6 = s4 * c2 + c4 * s2, s8 = 2 * s4 * c4;
    at[0] = Math.atan2(x, y) / RAD; at[1] = -(chi + p[P.c2] * s2 + p[P.c4] * s4 + p[P.c6] * s6 + p[P.c8] * s8) / RAD;
    return true;
  }
  const half = p[P.half], nodes = p[P.nodes];
  const u = (x / half + 1) * (nodes - 1) / 2, v = (y / half + 1) * (nodes - 1) / 2, i = Math.floor(u), j = Math.floor(v);
  if (!(i >= 0 && j >= 0 && i < nodes - 1 && j < nodes - 1)) return false;
  const a = u - i, b = v - j, k = 3 * (j * nodes + i), r = k + 3 * nodes;
  if (!(nav[k] || nav[k + 1] || nav[k + 2]) || !(nav[k + 3] || nav[k + 4] || nav[k + 5]) || !(nav[r] || nav[r + 1] || nav[r + 2]) || !(nav[r + 3] || nav[r + 4] || nav[r + 5])) return false;
  const a1 = 1 - a, b1 = 1 - b;
  const px = (nav[k] * a1 + nav[k + 3] * a) * b1 + (nav[r] * a1 + nav[r + 3] * a) * b;
  const qy = (nav[k + 1] * a1 + nav[k + 4] * a) * b1 + (nav[r + 1] * a1 + nav[r + 4] * a) * b;
  const sz = (nav[k + 2] * a1 + nav[k + 5] * a) * b1 + (nav[r + 2] * a1 + nav[r + 5] * a) * b;
  at[0] = Math.atan2(qy, px) / RAD; at[1] = Math.atan2(sz, Math.hypot(px, qy)) / RAD;
  return true;
}

/** Redondeo al par más cercano, como Uint8ClampedArray. */
const byte = (v: number) => { if (!(v > 0)) return 0; if (v >= 255) return 255; const f = Math.floor(v), d = v - f; return d > .5 || (d === .5 && f % 2 === 1) ? f + 1 : f; };

export function reliefKernel(grid: Int16Array, etopo: Int16Array, nav: Int16Array, p: Float64Array, out: Uint8Array, z: Float32Array, land: Uint8Array) {
  const w = p[P.w], h = p[P.h], x0 = p[P.x0], y0 = p[P.y0], step = p[P.step], spil = p[P.frame] !== FRAME_POLAR;
  const at = new Float64Array(2), rgb = new Float64Array(3);
  out.fill(0);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i; z[k] = NaN; land[k] = 0;
    if (!inside(nav, p, x0 + i * step, y0 - j * step, at)) continue;
    const lon = at[0], lat = at[1];
    let e: number;
    if (!spil) e = ibcso(grid, p, lon, lat);
    else { const t = Math.max(0, Math.min(1, (lat + 52) / 2)); e = t >= 1 ? etopoAt(etopo, p, lon, lat) : t > 0 ? ibcso(grid, p, lon, lat) * (1 - t) + etopoAt(etopo, p, lon, lat) * t : ibcso(grid, p, lon, lat); }
    z[k] = e; if (lat > -60) land[k] = 1;
  }
  // La pendiente se mide a lo largo de una celda de IBCSO (~5 km): más fino solo se ven escalones.
  const reach = Math.max(1, Math.ceil(5000 / step)), gain = 9 * Math.max(1, Math.min(4, step / 6000));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, here = z[k];
    if (Number.isNaN(here)) continue;
    const east = z[j * w + Math.min(w - 1, i + reach)], south = z[Math.min(h - 1, j + reach) * w + i];
    const slope = ((Number.isNaN(east) ? 0 : here - east) + (Number.isNaN(south) ? 0 : here - south)) / (step * reach);
    const light = Math.max(.6, Math.min(1.4, 1 - slope * gain));
    if (here < 0) ramp(p, P.ramps, 5, here, rgb); else if (land[k]) ramp(p, P.ramps + 20, 4, here, rgb); else ramp(p, P.ramps + 36, 4, here, rgb);
    out[k * 4] = byte(rgb[0] * light); out[k * 4 + 1] = byte(rgb[1] * light); out[k * 4 + 2] = byte(rgb[2] * light); out[k * 4 + 3] = 255;
  }
}
