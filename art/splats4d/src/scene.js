// SPDX-License-Identifier: AGPL-3.0-or-later
// De una receta y los datos horneados a la lista de gaussianas. Sin reloj ni azar del navegador:
// la misma receta da exactamente los mismos búferes, byte a byte.
export const PALETTES = {
  noche: { name: 'Noche polar', night: true, bg: '#030308', dark: '#b99bff', mid: '#5a45c8', light: '#6f9cff', flow: '#3f9fb4', current: '#3dffd0', wind: '#c06bff', third: '#ffcf8a' },
  aurora: { name: 'Aurora', night: true, bg: '#020807', dark: '#7dffc4', mid: '#138a6a', light: '#66e0ff', flow: '#2fae9a', current: '#b6ff6a', wind: '#59b8ff', third: '#fff0a8' },
  brasa: { name: 'Brasa', night: true, bg: '#0a0403', dark: '#ffb36b', mid: '#a8381d', light: '#ffd9a0', flow: '#b8643a', current: '#ff5a36', wind: '#ffc23d', third: '#fff1c9' },
  coral: { name: 'Coral', night: true, bg: '#090309', dark: '#ff9fc2', mid: '#a82a6e', light: '#ffc6b0', flow: '#a8558f', current: '#ff5f7e', wind: '#ff9f6b', third: '#ffe3a3' },
  abismo: { name: 'Abismo', night: true, bg: '#01040c', dark: '#79b8ff', mid: '#1f4fd0', light: '#c4e4ff', flow: '#2f6fb8', current: '#35e0ff', wind: '#8f7bff', third: '#ffd38a' },
  charcoal: { name: 'Charcoal Drift', bg: '#f7f6f2', dark: '#26282a', mid: '#8a8781', light: '#d8d1c4', flow: '#5b6368', current: '#1fb5cf', wind: '#e0452b' },
  umber: { name: 'Sonder Umber', bg: '#f7f2e8', dark: '#3a2a20', mid: '#94765c', light: '#e6d6bd', flow: '#75604d', current: '#c9892b', wind: '#e8a23a' },
  slate: { name: 'Crosswalk Slate', bg: '#ffffff', dark: '#2b323a', mid: '#87919b', light: '#d5dbe0', flow: '#5d6872', current: '#1546c8', wind: '#c3172e', third: '#f2c014' },
  tricolor: { name: 'Tricolor Austral', bg: '#f8f7f3', dark: '#24282c', mid: '#85888b', light: '#d9d6cd', flow: '#5c666e', current: '#1d4ea3', wind: '#c8232c', third: '#e9ab00' },
  alabaster: { name: 'Alabaster Bathymetry', bg: '#fbfaf7', dark: '#17243a', mid: '#8b97a8', light: '#e2e5e8', flow: '#6a7789', current: '#6a7789', wind: '#6a7789', gravity: '#b8892b' },
};
export const DEFAULTS = { edition_id: 'olea-0001', seed: 60, week_iso: '2026-W52', region: 'peninsula', palette: 'noche', anisotropy: 14, dissolve_amount: .7, splat_count: 90000, bg_tone: '', expedition: '' };
export const LOOP_SECONDS = 24;

export function recipe(input = {}) {
  const r = { ...DEFAULTS }; if (!input.palette || PALETTES[input.palette]?.night) r.splat_count = 190000; // de noche cada punto es más fino: caben más
  for (const k of Object.keys(r)) if (input[k] !== undefined && input[k] !== null && input[k] !== '') r[k] = typeof r[k] === 'number' ? Number(input[k]) : String(input[k]);
  r.splat_count = Math.round(Math.max(25000, Math.min(250000, r.splat_count || 0))); r.anisotropy = Math.max(1, Math.min(28, r.anisotropy || 1)); r.dissolve_amount = Math.max(0, Math.min(1, r.dissolve_amount || 0));
  r.seed = Math.trunc(r.seed) || 0; if (!PALETTES[r.palette]) r.palette = 'noche'; if (!/^#[0-9a-f]{6}$/i.test(r.bg_tone)) r.bg_tone = PALETTES[r.palette].bg; r.edition_id = r.edition_id.replace(/[^\w-]/g, '').slice(0, 40) || 'olea';
  return r;
}
const rng = seed => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const grid = text => { const s = atob(text), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return new Int16Array(b.buffer); };
const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255);

/** Polar estereográfica EPSG:3031 (WGS84, 71° S). */
export function project(lat, lon) {
  const R = Math.PI / 180, e = .08181919084262149, f = s => Math.pow((1 - e * s) / (1 + e * s), e / 2), s0 = Math.sin(71 * R), m0 = Math.cos(71 * R) / Math.sqrt(1 - e * e * s0 * s0), tc = Math.tan(Math.PI / 4 - 71 * R / 2) / f(s0), p = -lat * R, r = 6378137 * m0 * Math.tan(Math.PI / 4 - p / 2) / f(Math.sin(p)) / tc;
  return [r * Math.sin(lon * R), r * Math.cos(lon * R)];
}
/** Posición en la losa: −1…1 en cada eje, y hacia el sur de la rejilla. */
export const locate = (data, lat, lon) => { const [cx, cy] = project(data.center[1], data.center[0]), [x, y] = project(lat, lon), h = data.half_km * 1000; return [(x - cx) / h, (cy - y) / h]; };

/** Marcas de una expedición. Aparecen en su fecha y se quedan hasta que cierra la vuelta. Nada se ubica sin coordenada:
 *  lo que solo se conoce como cifra va en el anillo exterior. */
function marks(data, r, P, exp, relief, up, random) {
  const small = exp.kind === 'todas' ? .55 : 1, out = [], C = { a: hex(P.third ?? P.gravity ?? P.current), b: hex(P.current), c: hex(P.wind), d: hex(P.dark) }, add = (x, y, z, d, len, wide, c, alpha, t0) => out.push([x, y, z, d, len, wide, c, alpha, t0]);
  const line = (a, b, n, wide, c, alpha, t0) => { const v = b.map((q, i) => q - a[i]), L = Math.hypot(...v); if (L < 1e-5) return; for (let i = 0; i < n; i++) { const f = (i + .5) / n; add(a[0] + v[0] * f, a[1] + v[1] * f, a[2] + v[2] * f, [v[0] / L, v[1] / L, v[2] / L], L / n * .95, wide * (.8 + .5 * random()), c, alpha * (.75 + .25 * random()), t0); } };
  const plumb = (x, y, depth, t0) => { const z = depth === null ? 0 : depth * up; line([x, y, .07 * small], [x, y, Math.min(-.004, z)], 12, .0015 * small, C.a, .8, t0); for (let i = 0; i < 10; i++) { const a = i / 10 * 6.2832, q = .0075 * small; add(x + Math.cos(a) * q, y + Math.sin(a) * q, .004, [-Math.sin(a), Math.cos(a)], .0058 * small, .0012 * small, C.a, .7, t0); } };
  const ring = (n, radius, z, c, len, wide, alpha, t0, t1, across) => { for (let i = 0; i < n; i++) { const a = (i + .5) / n * 6.2832 - 1.5708, d = across ? [Math.cos(a), Math.sin(a)] : [-Math.sin(a), Math.cos(a)]; for (let k = 0; k < 3; k++) add(radius * Math.cos(a), radius * Math.sin(a), z + (random() - .5) * .004, d, len * (.8 + .4 * random()), wide, c, alpha, t0 + (t1 - t0) * i / n); } };
  const stations = (list, from, to) => { if (!list?.length) return; const T = list.map(s => Date.parse(s.time ? s.time + (s.time.length > 10 ? 'Z' : '') : '') || 0), lo = Math.min(...T), span = Math.max(1, Math.max(...T) - lo); let last = null; list.forEach((s, i) => { const [x, y] = locate(data, s.lat, s.lon), t0 = from + (to - from) * (T[i] ? (T[i] - lo) / span : i / list.length); if (Math.hypot(x, y) > 1.05) return; plumb(x, y, s.depth_m ?? (z => z < 0 ? z : null)(relief(x, y)), t0); if (last) { const d = Math.hypot(x - last[0], y - last[1]); if (d > .006) line([last[0], last[1], .014], [x, y, .014], Math.max(2, Math.ceil(d / .022)), .0014, C.d, .55, t0); } last = [x, y]; }); };
  const places = (list, from, to) => list?.forEach((p, i) => { const [x, y] = locate(data, p.lat, p.lon); if (Math.hypot(x, y) > 1.05) return; const z = Math.max(0, relief(x, y) || 0) * up, n = p.projects ?? 1; for (let k = 0; k < n; k++) { const a = k / n * 6.2832 + .6, o = n > 1 ? .012 : 0, lean = n > 1 ? .03 : 0; line([x + o * Math.cos(a), y + o * Math.sin(a), z], [x + (o + lean) * Math.cos(a), y + (o + lean) * Math.sin(a), z + .24], 12, .0026, p.projects ? C.c : C.b, .8, from + (to - from) * (i + k / n) / list.length); } for (let k = 0; k < 14; k++) { const a = k / 14 * 6.2832; add(x + .028 * Math.cos(a), y + .028 * Math.sin(a), z + .004, [-Math.sin(a), Math.cos(a)], .012, .0018, C.b, .6, from + (to - from) * i / list.length); } });
  if (exp.kind === 'todas') exp.list.forEach((e, i) => { const t0 = .03 + i / 12 * .84, z = .1 + i * .052, R = .98 - i * .012; if (e.projects) ring(e.projects, R, z, C.c, .03, .0032, .8, t0, t0 + .06); if (e.researchers) ring(e.researchers, R + .035, z, C.d, .012, .002, .6, t0, t0 + .06, true); ring(90, R, z, hex(P.mid), .034, .0009, .22, t0, t0 + .05); stations(e.stations, t0, t0 + .06); });
  else if (exp.kind === 'publicaciones') { const areas = [...new Set(exp.list.map(p => p.area))].sort(), color = [C.b, C.a, C.c, C.d], years = exp.list.map(p => p.year), y0 = Math.min(...years), y1 = Math.max(...years); exp.list.forEach((p, i) => { const f = (p.year - y0) / (y1 - y0), a = i / exp.list.length * 6.2832 * 3, R = .92 - .5 * f, z = .12 + .5 * f; for (let k = 0; k < 4; k++) add(R * Math.cos(a), R * Math.sin(a), z + (random() - .5) * .008, [-Math.sin(a), Math.cos(a), .12], .055 * (.7 + .6 * random()), .0045, color[areas.indexOf(p.area) % 4], .75, .03 + .84 * i / exp.list.length); line([R * Math.cos(a), R * Math.sin(a), z], [R * Math.cos(a), R * Math.sin(a), z - .09], 4, .0009, C.d, .35, .03 + .84 * i / exp.list.length); }); }
  else { stations(exp.stations, .05, .82); if (!exp.stations?.length) places(exp.places, .06, .7); if (exp.projects) ring(exp.projects, 1.0, .02, C.c, .034, .0036, .85, .04, .8); if (exp.researchers) ring(exp.researchers, 1.045, .02, C.d, .013, .0024, .65, .04, .8, true); if (exp.casts) ring(exp.casts, 1.085, .02, C.a, .008, .0022, .85, .04, .8, true); }
  return out;
}

/** Atributos por gaussiana. kind: 0 relieve · 1 corriente · 2 viento · 3 acento (se pinta encima). */
export function buildScene(data, r, exp = null) {
  const n = data.n, V = data.nodata, half = data.half_km * 1000, up = data.vertical_exaggeration / half, random = rng(r.seed), P = PALETTES[r.palette];
  const f = Object.fromEntries(['relief', 'cu', 'cv', 'wu', 'wv', 'gravity'].map(k => [k, grid(data[k])]));
  const at = (g, x, y) => { const i = Math.min(n - 1, Math.max(0, Math.floor((x + 1) / 2 * n))), j = Math.min(n - 1, Math.max(0, Math.floor((y + 1) / 2 * n))); const v = g[j * n + i]; return v === V ? NaN : v; };
  const smooth = (g, x, y) => { const a = (x + 1) / 2 * n - .5, b = (y + 1) / 2 * n - .5, i = Math.max(0, Math.min(n - 2, Math.floor(a))), j = Math.max(0, Math.min(n - 2, Math.floor(b))), u = Math.max(0, Math.min(1, a - i)), v = Math.max(0, Math.min(1, b - j)), q = [g[j * n + i], g[j * n + i + 1], g[(j + 1) * n + i], g[(j + 1) * n + i + 1]]; return q.includes(V) ? at(g, x, y) : (q[0] * (1 - u) + q[1] * u) * (1 - v) + (q[2] * (1 - u) + q[3] * u) * v; };
  // Percentiles de los propios datos: el color de acento marca solo los valores más altos.
  const top = (a, b, q) => { const v = []; for (let k = 0; k < a.length; k++) if (a[k] !== V) v.push(b ? Math.hypot(a[k], b[k]) : Math.abs(a[k])); v.sort((x, y) => x - y); return v.length ? v[Math.floor(v.length * q)] : Infinity; };
  const highC = top(f.cu, f.cv, .93), midC = top(f.cu, f.cv, .6), highA = top(f.wu, f.wv, .95), highG = top(f.gravity, null, .95);
  const N = r.splat_count, pos = new Float32Array(N * 3), dir = new Float32Array(N * 3), shape = new Float32Array(N * 4), color = new Float32Array(N * 4), life = new Float32Array(N * 4), win = new Float32Array(N).fill(1);
  const dark = hex(P.dark), mid = hex(P.mid), light = hex(P.light), flow = hex(P.flow), mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  // Borde orgánico: ondas de fase fija por semilla, sin caja.
  const w = Array.from({ length: 6 }, () => random() * 6.2832), edge = a => .86 + .05 * Math.sin(3 * a + w[0]) + .04 * Math.sin(5 * a + w[1]) + .03 * Math.sin(9 * a + w[2]) + .015 * Math.sin(17 * a + w[3]);
  // Más trazos no es más tinta: la opacidad baja para que el papel siga respirando.
  const ink = .62 * Math.sqrt(60000 / N);
  const extra = exp ? marks(data, r, P, exp, (x, y) => at(f.relief, x, y), up, rng(r.seed ^ 0x5eed)) : [], slices = exp?.wind?.map(w => [grid(w.wu), grid(w.wv)]), M = slices && Math.round(Math.sqrt(slices[0][0].length));
  // Relieve de 500 m: la tinta se reparte según las pendientes de la propia zona, y el mar se separa de la tierra por tono.
  const slopeRef = data.fine ? (() => { const v = []; for (let j = 2; j < n - 2; j += 2) for (let i = 2; i < n - 2; i += 2) { const q = [f.relief[j * n + i + 2], f.relief[j * n + i - 2], f.relief[(j + 2) * n + i], f.relief[(j - 2) * n + i]]; if (!q.includes(V)) v.push(Math.hypot(q[0] - q[1], q[2] - q[3])); } v.sort((a, b) => a - b); return v[Math.floor(v.length * .97)]; })() : half * .0012, sea = data.fine ? mix(dark, hex(P.current), .3) : dark, dry = data.fine ? .55 : 1;
  const highE = slices && (() => { const v = slices.flatMap(([a, b]) => Array.from(a, (q, i) => Math.hypot(q, b[i]))).sort((x, y) => x - y); return v[Math.floor(v.length * .95)]; })();
  if (extra.length > N * .6) throw new Error('demasiadas marcas para esta cantidad de trazos');
  let k = 0, guard = 0;
  const put = (x, y, z, d, len, wide, c, alpha, kind, phase, travel, fade) => {
    pos.set([x, z, y], k * 3); dir.set([d[0], d[2] ?? 0, d[1]], k * 3); shape.set([len, wide, random(), kind], k * 4); color.set([...c, kind === 3 ? alpha : alpha * ink], k * 4); life.set([phase, travel, fade, random()], k * 4); k++;
  };
  while (k < N - extra.length && guard++ < N * 40) {
    const a = random() * 6.283185307, rad = Math.sqrt(random()), x = rad * Math.cos(a), y = rad * Math.sin(a), limit = edge(a);
    if (rad > limit) continue;
    const near = Math.min(1, (limit - rad) / .16), pick = random(); if (random() > .25 + .75 * near) continue; // la densidad se deshace hacia el borde
    const z = smooth(f.relief, x, y);
    if (pick < .62) {
      if (Number.isNaN(z)) continue;
      const e = 2 / n, gx = smooth(f.relief, x + e, y) - smooth(f.relief, x - e, y), gy = smooth(f.relief, x, y + e) - smooth(f.relief, x, y - e), slope = Math.hypot(gx, gy); if (Number.isNaN(slope)) continue;
      const d = slope > 1 ? [-gy / slope, gx / slope] : [Math.cos(a), Math.sin(a)], steep = Math.min(1, slope / slopeRef) ** (data.fine ? 1.5 : 1), depth = z < 0 ? Math.min(1, -z / (data.fine ? 2200 : 5000)) : 0;
      const gold = P.gravity && Math.abs(at(f.gravity, x, y)) >= highG && random() < .16;
      const c = gold ? hex(P.gravity) : z >= 0 ? mix(light, mid, steep * .9) : mix(mid, sea, .25 + .55 * depth + .35 * steep), long = 1 + (r.anisotropy - 1) * (.25 + .75 * steep) * (.4 + .6 * random());
      const size = (gold ? .0034 : .0052) * (.6 + .9 * random());
      put(x, y, z * up, d, size * Math.sqrt(long) * 1.5, size / Math.sqrt(long) * 1.5, c, (gold ? .5 : z >= 0 ? (.16 + .3 * steep) * dry : (.2 + .34 * steep + .1 * depth) * (data.fine ? .72 : 1)) * near, gold ? 3 : 0, random(), 0, .35);
    } else if (pick < .84) {
      const u = at(f.cu, x, y), v = at(f.cv, x, y), s = Math.hypot(u, v); if (Number.isNaN(s) || s < 5) continue;
      if (random() > .3 + .7 * s / highC) continue;
      const hot = s >= highC && random() < .5, third = P.third && s >= midC && s < highC && random() < .035, long = 2 + (r.anisotropy * 1.5) * Math.min(1, s / highC), size = .0034 * (.7 + .7 * random());
      if (slices) continue; // sin corriente de esas fechas no se dibuja corriente
      put(x, y, .004 + .008 * random(), [u / s, -v / s], size * Math.sqrt(long) * 1.7, size / Math.sqrt(long) * 1.7, hot ? hex(P.current) : third ? hex(P.third) : flow, (hot ? .7 : third ? .8 : .34) * near, hot || third ? 3 : 1, random(), .05 + .13 * Math.min(1, s / highC), 1);
    } else {
      let u, v, slot = 0; if (slices) { slot = Math.floor(random() * slices.length); const i = Math.min(M - 1, Math.floor((x + 1) / 2 * M)), j = Math.min(M - 1, Math.floor((y + 1) / 2 * M)); u = slices[slot][0][j * M + i]; v = slices[slot][1][j * M + i]; } else { u = at(f.wu, x, y); v = at(f.wv, x, y); }
      const s = Math.hypot(u, v), highW = highE ?? highA; if (Number.isNaN(s) || s < 20) continue;
      if (random() > .25 + .75 * s / highW) continue;
      const hot = s >= highW && random() < .55, long = 3 + r.anisotropy * 1.7 * Math.min(1, s / highW), size = .0032 * (.7 + .8 * random()), floor = Math.max(0, Number.isNaN(z) ? 0 : z * up);
      put(x, y, floor + .05 + .11 * random() * random(), [u / s, -v / s], size * Math.sqrt(long) * 1.9, size / Math.sqrt(long) * 1.9, hot ? hex(P.wind) : mix(flow, mid, random()), (hot ? .66 : .2) * near, hot ? 3 : 2, random(), .08 + .18 * Math.min(1, s / highW), 1);
      // Cada hebra pertenece a un día: se ve alrededor de su hora y deja el paso al siguiente.
      if (slices) { life[(k - 1) * 4] = .5 - (slot + .5) / slices.length; win[k - 1] = slices.length / 2; }
    }
  }
  for (const [x, y, z, d, len, wide, c, alpha, t0] of extra) { put(x, y, z, d, len, wide, c, alpha, 3, t0, 0, .12); win[k - 1] = -1; }
  return { count: k, pos, dir, shape, color, life, win, marks: extra.length };
}

/** Dónde está y cuánto se ve la gaussiana i en el instante t. El sombreador hace la misma cuenta. */
export function splatAt(s, i, t, dissolve) {
  const kind = s.shape[i * 4 + 3], [phase, travel, loose, rand] = s.life.subarray(i * 4, i * 4 + 4), q = (1 - Math.cos(t * 6.283185307)) / 2 * dissolve * loose, d = s.dir.subarray(i * 3, i * 3 + 3), p = s.pos.subarray(i * 3, i * 3 + 3);
  const w = s.win[i], move = travel > 0, step = (a, b, x) => { const u = Math.max(0, Math.min(1, (x - a) / (b - a))); return u * u * (3 - 2 * u); }, c = Math.max(0, Math.min(1, ((((t * (move ? 1 : 0) + phase) % 1 + 1) % 1) - .5) * Math.abs(w) + .5)), along = move ? (c - .5) * travel * (1 + q) : 0;
  return { x: p[0] + d[0] * along, y: p[1] + q * (rand * rand) * (kind === 0 ? .1 : .34) * (kind === 0 && rand < .7 ? 0 : 1), z: p[2] + d[2] * along, alpha: s.color[i * 4 + 3] * (w < 0 ? step(phase, phase + .04, t) * (1 - step(.95, 1, t)) : move ? Math.sin(c * Math.PI) ** 2 : 1) * (1 - q * (kind === 0 ? .55 : .35)), stretch: 1 + q * 1.6 };
}

/** Corte 3D del instante t en el formato PLY de Gaussian Splatting (little-endian). */
export function toPly(s, t, dissolve) {
  const names = ['x', 'y', 'z', 'nx', 'ny', 'nz', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
  const head = new TextEncoder().encode(`ply\nformat binary_little_endian 1.0\ncomment OLEA: corte 3D estatico en t=${t}; la obra completa es 4D\nelement vertex ${s.count}\n${names.map(n => `property float ${n}`).join('\n')}\nend_header\n`);
  const out = new Uint8Array(head.length + s.count * names.length * 4), v = new DataView(out.buffer, head.length); out.set(head);
  for (let i = 0; i < s.count; i++) {
    const g = splatAt(s, i, t, dissolve), a = Math.max(.002, Math.min(.998, g.alpha)), yaw = Math.atan2(-s.dir[i * 3 + 2], s.dir[i * 3]), pitch = Math.asin(Math.max(-1, Math.min(1, s.dir[i * 3 + 1]))), cy = Math.cos(yaw / 2), sy = Math.sin(yaw / 2), cp = Math.cos(pitch / 2), sp = Math.sin(pitch / 2);
    [g.x, g.y, g.z, 0, 1, 0, ...[0, 1, 2].map(c => (s.color[i * 4 + c] - .5) / .28209479177), Math.log(a / (1 - a)), Math.log(s.shape[i * 4] * g.stretch / 2), Math.log(s.shape[i * 4 + 1] / 2), Math.log(s.shape[i * 4 + 1] / 2), cy * cp, sy * sp, sy * cp, cy * sp].forEach((x, k) => v.setFloat32((i * names.length + k) * 4, x, true));
  }
  return out;
}

/** Recorrido de exhibición: vuelta al punto de partida en t = 1. Baja casi al perfil y atraviesa los estratos. */
export function cameraAt(t, mode, tall, wide = 1) {
  const w = t * 6.283185307, near = Math.exp(-(((t - .5) / .15) ** 2)), far = (tall ? 5.6 : 3.35) * wide;
  if (mode === 'still') return { az: .7, el: .52, r: far, y: 0 };
  if (mode === 'orbit') return { az: .7 + w, el: .5, r: far, y: 0 };
  return { az: .7 + .85 * Math.sin(w), el: .56 - .47 * near + .06 * Math.sin(2 * w), r: far * (1 - .56 * near), y: .06 * near };
}
