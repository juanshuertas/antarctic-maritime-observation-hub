// SPDX-License-Identifier: AGPL-3.0-or-later
// De una receta y los datos horneados a la lista de gaussianas. Sin reloj ni azar del navegador:
// la misma receta da exactamente los mismos búferes, byte a byte.
export const PALETTES = {
  charcoal: { name: 'Charcoal Drift', bg: '#f7f6f2', dark: '#26282a', mid: '#8a8781', light: '#d8d1c4', flow: '#5b6368', current: '#1fb5cf', wind: '#e0452b' },
  umber: { name: 'Sonder Umber', bg: '#f7f2e8', dark: '#3a2a20', mid: '#94765c', light: '#e6d6bd', flow: '#75604d', current: '#c9892b', wind: '#e8a23a' },
  slate: { name: 'Crosswalk Slate', bg: '#ffffff', dark: '#2b323a', mid: '#87919b', light: '#d5dbe0', flow: '#5d6872', current: '#1546c8', wind: '#c3172e', third: '#f2c014' },
  alabaster: { name: 'Alabaster Bathymetry', bg: '#fbfaf7', dark: '#17243a', mid: '#8b97a8', light: '#e2e5e8', flow: '#6a7789', current: '#6a7789', wind: '#6a7789', gravity: '#b8892b' },
};
export const DEFAULTS = { edition_id: 'olea-0001', seed: 60, week_iso: '2026-W52', region: 'peninsula', palette: 'charcoal', anisotropy: 14, dissolve_amount: .7, splat_count: 90000, bg_tone: '' };
export const LOOP_SECONDS = 24;

export function recipe(input = {}) {
  const r = { ...DEFAULTS }; for (const k of Object.keys(r)) if (input[k] !== undefined && input[k] !== null && input[k] !== '') r[k] = typeof r[k] === 'number' ? Number(input[k]) : String(input[k]);
  r.splat_count = Math.round(Math.max(25000, Math.min(250000, r.splat_count || 0))); r.anisotropy = Math.max(1, Math.min(28, r.anisotropy || 1)); r.dissolve_amount = Math.max(0, Math.min(1, r.dissolve_amount || 0));
  r.seed = Math.trunc(r.seed) || 0; if (!PALETTES[r.palette]) r.palette = 'charcoal'; if (!/^#[0-9a-f]{6}$/i.test(r.bg_tone)) r.bg_tone = PALETTES[r.palette].bg; r.edition_id = r.edition_id.replace(/[^\w-]/g, '').slice(0, 40) || 'olea';
  return r;
}
const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const grid = text => { const s = atob(text), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new Int16Array(b.buffer); };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

/** Atributos por gaussiana. kind: 0 relieve · 1 corriente · 2 viento · 3 acento (se pinta encima). */
export function buildScene(data, r) {
  const n = data.n, V = data.nodata, half = data.half_km * 1000, up = data.vertical_exaggeration / half, random = rng(r.seed), P = PALETTES[r.palette];
  const f = Object.fromEntries(['relief', 'cu', 'cv', 'wu', 'wv', 'gravity'].map(k => [k, grid(data[k])]));
  const at = (g, x, y) => { const i = Math.min(n - 1, Math.max(0, Math.floor((x + 1) / 2 * n))), j = Math.min(n - 1, Math.max(0, Math.floor((y + 1) / 2 * n))); const v = g[j * n + i]; return v === V ? NaN : v; };
  const smooth = (g, x, y) => { const a = (x + 1) / 2 * n - .5, b = (y + 1) / 2 * n - .5, i = Math.max(0, Math.min(n - 2, Math.floor(a))), j = Math.max(0, Math.min(n - 2, Math.floor(b))), u = Math.max(0, Math.min(1, a - i)), v = Math.max(0, Math.min(1, b - j)), q = [g[j * n + i], g[j * n + i + 1], g[(j + 1) * n + i], g[(j + 1) * n + i + 1]]; return q.includes(V) ? at(g, x, y) : (q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[2] * (1 - u) + q[3] * u) * v; };
  // Percentiles de los propios datos: el color de acento marca solo los valores más altos.
  const top = (a, b, q) => { const v = []; for (let k = 0; k < a.length; k++) if (a[k] !== V) v.push(b ? Math.hypot(a[k], b[k]) : Math.abs(a[k])); v.sort((x, y) => x - y); return v.length ? v[Math.floor(v.length * q)] : Infinity; };
  const highC = top(f.cu, f.cv, .93), midC = top(f.cu, f.cv, .6), highW = top(f.wu, f.wv, .95), highG = top(f.gravity, null, .95);
  const N = r.splat_count, pos = new Float32Array(N * 3), dir = new Float32Array(N * 3), shape = new Float32Array(N * 4), color = new Float32Array(N * 4), life = new Float32Array(N * 4);
  const dark = hex(P.dark), mid = hex(P.mid), light = hex(P.light), flow = hex(P.flow), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  // Borde orgánico: ondas de fase fija por semilla, sin caja.
  const w = Array.from({ length: 6 }, () => random() * 6.2832), edge = a => .86 + .05 * Math.sin(3 * a + w[0]) + .04 * Math.sin(5 * a + w[1]) + .03 * Math.sin(9 * a + w[2]) + .015 * Math.sin(17 * a + w[3]);
  // Más trazos no es más tinta: la opacidad baja para que el papel siga respirando.
  const ink = .62 * Math.sqrt(60000 / N);
  let k = 0, guard = 0;
  const put = (x, y, z, d, len, wide, c, alpha, kind, phase, travel, fade) => {
    pos.set([x, z, y], k * 3); dir.set([d[0], d[2] ?? 0, d[1]], k * 3); shape.set([len, wide, random(), kind], k * 4); color.set([...c, kind === 3 ? alpha : alpha * ink], k * 4); life.set([phase, travel, fade, random()], k * 4); k++;
  };
  while (k < N && guard++ < N * 40) {
    const a = random() * 6.283185307, rad = Math.sqrt(random()), x = rad * Math.cos(a), y = rad * Math.sin(a), limit = edge(a);
    if (rad > limit) continue;
    const near = Math.min(1, (limit - rad) / .16), pick = random(); if (random() > .25 + .75 * near) continue; // la densidad se deshace hacia el borde
    const z = smooth(f.relief, x, y);
    if (pick < .62) {
      if (Number.isNaN(z)) continue;
      const e = 2 / n, gx = smooth(f.relief, x + e, y) - smooth(f.relief, x - e, y), gy = smooth(f.relief, x, y + e) - smooth(f.relief, x, y - e), slope = Math.hypot(gx, gy); if (Number.isNaN(slope)) continue;
      const d = slope > 1 ? [-gy / slope, gx / slope] : [Math.cos(a), Math.sin(a)], steep = Math.min(1, slope / (half * .0012)), depth = z < 0 ? Math.min(1, -z / 5000) : 0;
      const gold = P.gravity && Math.abs(at(f.gravity, x, y)) >= highG && random() < .16;
      const c = gold ? hex(P.gravity) : z >= 0 ? mix(light, mid, steep * .9) : mix(mid, dark, .25 + .55 * depth + .35 * steep), long = 1 + (r.anisotropy - 1) * (.25 + .75 * steep) * (.4 + .6 * random());
      const size = (gold ? .0034 : .0052) * (.6 + .9 * random());
      put(x, y, z * up, d, size * Math.sqrt(long) * 1.5, size / Math.sqrt(long) * 1.5, c, (gold ? .5 : z >= 0 ? .16 + .3 * steep : .2 + .34 * steep + .1 * depth) * near, gold ? 3 : 0, random(), 0, .35);
    } else if (pick < .84) {
      const u = at(f.cu, x, y), v = at(f.cv, x, y), s = Math.hypot(u, v); if (Number.isNaN(s) || s < 5) continue;
      if (random() > .3 + .7 * s / highC) continue;
      const hot = s >= highC && random() < .5, third = P.third && s >= midC && s < highC && random() < .035, long = 2 + (r.anisotropy * 1.5) * Math.min(1, s / highC), size = .0034 * (.7 + .7 * random());
      put(x, y, .004 + .008 * random(), [u / s, -v / s], size * Math.sqrt(long) * 1.7, size / Math.sqrt(long) * 1.7, hot ? hex(P.current) : third ? hex(P.third) : flow, (hot ? .7 : third ? .8 : .34) * near, hot || third ? 3 : 1, random(), .05 + .13 * Math.min(1, s / highC), 1);
    } else {
      const u = at(f.wu, x, y), v = at(f.wv, x, y), s = Math.hypot(u, v); if (Number.isNaN(s) || s < 20) continue;
      if (random() > .25 + .75 * s / highW) continue;
      const hot = s >= highW && random() < .55, long = 3 + r.anisotropy * 1.7 * Math.min(1, s / highW), size = .0032 * (.7 + .8 * random()), floor = Math.max(0, Number.isNaN(z) ? 0 : z * up);
      put(x, y, floor + .05 + .11 * random() * random(), [u / s, -v / s], size * Math.sqrt(long) * 1.9, size / Math.sqrt(long) * 1.9, hot ? hex(P.wind) : mix(flow, mid, random()), (hot ? .66 : .2) * near, hot ? 3 : 2, random(), .08 + .18 * Math.min(1, s / highW), 1);
    }
  }
  return { count: k, pos, dir, shape, color, life };
}

/** Dónde está y cuánto se ve la gaussiana i en el instante t. El sombreador hace la misma cuenta. */
export function splatAt(s, i, t, dissolve) {
  const kind = s.shape[i * 4 + 3], [phase, travel, loose, rand] = s.life.subarray(i * 4, i * 4 + 4), q = (1 - Math.cos(t * 6.283185307)) / 2 * dissolve * loose, d = s.dir.subarray(i * 3, i * 3 + 3), p = s.pos.subarray(i * 3, i * 3 + 3);
  const move = travel > 0, c = ((t * (move ? 1 : 0) + phase) % 1 + 1) % 1, along = move ? (c - .5) * travel * (1 + q) : 0;
  return { x: p[0] + d[0] * along, y: p[1] + q * (rand * rand) * (kind === 0 ? .1 : .34) * (kind === 0 && rand < .7 ? 0 : 1), z: p[2] + d[2] * along, alpha: s.color[i * 4 + 3] * (move ? Math.sin(c * Math.PI) ** 2 : 1) * (1 - q * (kind === 0 ? .55 : .35)), stretch: 1 + q * 1.6 };
}

/** Corte 3D del instante t en el formato PLY de Gaussian Splatting (little-endian). */
export function toPly(s, t, dissolve) {
  const names = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
  const head = new TextEncoder().encode(`ply\nformat binary_little_endian 1.0\ncomment OLEA: corte 3D estatico en t=${t}; la obra completa es 4D\nelement vertex ${s.count}\n${names.map(n => `property float ${n}`).join('\n')}\nend_header\n`);
  const out = new Uint8Array(head.length + s.count * names.length * 4), v = new DataView(out.buffer, head.length); out.set(head);
  for (let i = 0; i < s.count; i++) {
    const g = splatAt(s, i, t, dissolve), a = Math.max(.002, Math.min(.998, g.alpha)), yaw = Math.atan2(-s.dir[i * 3 + 2], s.dir[i * 3]);
    [g.x, g.y, g.z, 0, 1, 0, ...[0, 1, 2].map(c => (s.color[i * 4 + c] - .5) / .28209479177), Math.log(a / (1 - a)), Math.log(s.shape[i * 4] * g.stretch / 2), Math.log(s.shape[i * 4 + 1] / 2), Math.log(s.shape[i * 4 + 1] / 2), Math.cos(yaw / 2), 0, Math.sin(yaw / 2), 0].forEach((x, k) => v.setFloat32((i * names.length + k) * 4, x, true));
  }
  return out;
}

/** Recorrido de exhibición: vuelta al punto de partida en t = 1. Baja casi al perfil y atraviesa los estratos. */
export function cameraAt(t, mode, tall) {
  const w = t * 6.283185307, near = Math.exp(-(((t - .5) / .15) ** 2)), far = tall ? 5.6 : 3.35;
  if (mode === 'still') return { az: .7, el: .52, r: far, y: 0 };
  if (mode === 'orbit') return { az: .7 + w, el: .5, r: far, y: 0 };
  return { az: .7 + .85 * Math.sin(w), el: .56 - .47 * near + .06 * Math.sin(2 * w), r: far * (1 - .56 * near), y: .06 * near };
}
