// SPDX-License-Identifier: AGPL-3.0-or-later
// Las escenas del reel. Cada una simula con paso fijo y dibuja en un lienzo 2D de cualquier tamaño.
import { MARK } from '../brand';
import { toPolar } from '../polar-smoc-field';
import { Cloth, Floe, Pile, Swarm, below, ease, random, type V2 } from './physics';
import { declination, type Facts, type Lang, type Pile as PileSpec } from './stories';

export interface Palette { id: string; name: string; deep: string; water: string; skyA: string; skyB: string; ink: string; accent: string; mate: string }
export const PALETTES: Palette[] = [
  { id: 'noche', name: 'Noche', deep: '#07052a', water: '#0b4f9e', skyA: '#10083a', skyB: '#3b56c4', ink: '#ffffff', accent: '#ffc30c', mate: '#cfe8f5' },
  { id: 'hielo', name: 'Hielo', deep: '#00346f', water: '#12a7a7', skyA: '#0071bb', skyB: '#cfe8f5', ink: '#ffffff', accent: '#ffc30c', mate: '#ffffff' },
  { id: 'kril', name: 'Kril', deep: '#1a0630', water: '#8d1c5f', skyA: '#5a1050', skyB: '#ff8a73', ink: '#ffffff', accent: '#ff8a73', mate: '#ffd9cf' },
  { id: 'esmeralda', name: 'Esmeralda', deep: '#00261f', water: '#00845c', skyA: '#00483a', skyB: '#8fd6b4', ink: '#ffffff', accent: '#ffc30c', mate: '#dff5e8' },
  { id: 'mora', name: 'Mora', deep: '#1c0524', water: '#6a2ba0', skyA: '#4a0f5c', skyB: '#ef7fae', ink: '#ffffff', accent: '#ef7fae', mate: '#f7dbe8' },
];
/** Encuadre: acercamiento, a dónde mira (0 a 1) y giro. Cambiar de uno a otro es un corte. */
export type Cam = [number, number, number, number?];
export interface Env { w: number; h: number; u: number; pal: Palette; facts: Facts; /** segundos de reel antes de esta escena */ before: number; seed: number; lang: Lang; pile?: PileSpec; img: (name: string) => HTMLImageElement | null }
export interface Scene { cams: Cam[]; step: (dt: number) => void; draw: (g: CanvasRenderingContext2D, t: number, cut: number) => void; note?: string; hits?: () => { t: number; v: number; kind: 'hielo' | 'agua' | 'pin' }[]; over?: (g: CanvasRenderingContext2D, t: number) => void }
type G = CanvasRenderingContext2D;
export const picturesFor = (scene: string): string[] => { const [k, v] = scene.split(':'); return k === 'mapa' || k === 'corriente' ? ['data/science/antartida_hielo.webp'] : k === 'foto' ? [`pasaporte/${v}.webp`] : k === 'obra' ? v === 'exp' ? Array.from({ length: 12 }, (_, i) => `studio/galeria/exp-${i + 1}.webp`) : [`studio/galeria/${v}.webp`] : []; };

const rgb = (c: string) => c[0] === '#' ? [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)) : c.match(/[\d.]+/g)!.slice(0, 3).map(Number);
export const mix = (a: string, b: string, t: number) => { const p = rgb(a), q = rgb(b); return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * Math.min(1, Math.max(0, t)))).join(',')})`; };
export const fade = (hex: string, a: number) => `rgba(${rgb(hex).join(',')},${a})`;
const path = (g: G, p: V2[]) => { g.beginPath(); p.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.closePath(); };
const vertical = (g: G, h: number, stops: [number, string][], y0 = 0) => { const q = g.createLinearGradient(0, y0, 0, y0 + h); for (const [p, c] of stops) q.addColorStop(p, c); return q; };
const cover = (g: G, im: HTMLImageElement, w: number, h: number, z = 1, fx = .5, fy = .5) => { const s = Math.max(w / im.naturalWidth, h / im.naturalHeight) * z, iw = im.naturalWidth * s, ih = im.naturalHeight * s; g.drawImage(im, (w - iw) * fx, (h - ih) * fy, iw, ih); };

/** Copos con masa: caen a su velocidad terminal y el viento los lleva. */
function snowfall(e: Env, n: number, wind: number, seed: number) {
  const f = random(seed), s = Array.from({ length: n }, () => ({ x: f() * 1.4 - .2, y: f(), z: .3 + f() ** 3, p: f() * 6.28, vx: 0, vy: 0 })); let time = 0;
  return { step(dt: number) { time += dt; for (const q of s) { const gust = wind * (1 + .5 * Math.sin(time * .9 + q.p)); q.vx += (gust - q.vx) * dt * 1.4 / q.z; q.vy += (.085 * q.z - q.vy) * dt * 4 / q.z; q.x += (q.vx * q.z + .012 * Math.sin(time * 2 + q.p * 3)) * dt; q.y += q.vy * dt * 2.2; if (q.y > 1.03) { q.y = -.03; q.x = (q.x * 7.13 % 1.4 + 1.4) % 1.4 - .2; } if (q.x > 1.2) q.x -= 1.4; if (q.x < -.2) q.x += 1.4; } },
    draw(g: G) { g.fillStyle = '#fff'; for (const q of s) { g.globalAlpha = .25 + .6 * q.z; g.beginPath(); g.arc(q.x * e.w, q.y * e.h, 4.6 * q.z * e.u, 0, 7); g.fill(); } g.globalAlpha = 1; } };
}

function bergShape(f: () => number, rx: number, up: number, down: number): V2[] { const n = 24, spikes = [f() * .5 + .3, f() * .5 + 1]; return Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2 + (f() - .5) * .12, top = Math.sin(a) < 0, peak = top ? Math.max(...spikes.map((s, k) => Math.exp(-(((-Math.PI + s * Math.PI * .65 + .25) - (a > Math.PI ? a - 2 * Math.PI : a)) ** 2) * (9 + k * 8)))) : 0, r = .82 + f() * .24; return [Math.cos(a) * rx * r, Math.sin(a) * (top ? up * (.72 + peak * .62) : down) * r]; }); }
/** Facetas del témpano: puntos por dentro unidos con Delaunay (Bowyer-Watson) y luz desde arriba a la izquierda. */
function facets(p: V2[], f: () => number) {
  const inside = (x: number, y: number) => { let on = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) on = !on; return on; };
  const R = Math.max(...p.map(q => Math.hypot(...q))), pts: V2[] = [...p]; for (let n = 0; n < 900 && pts.length < p.length + 46; n++) { const q: V2 = [(f() * 2 - 1) * R, (f() * 2 - 1) * R]; if (inside(...q) && pts.every(o => Math.hypot(o[0] - q[0], o[1] - q[1]) > R * .15)) pts.push(q); }
  const v: V2[] = [...pts, [-R * 9, -R * 9], [R * 9, -R * 9], [0, R * 12]], m = pts.length; let tri: number[][] = [[m, m + 1, m + 2]];
  const ring = ([a, b, c]: number[]) => { const [ax, ay] = v[a], [bx, by] = v[b], [cx, cy] = v[c], d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)) || 1e-9, A = ax * ax + ay * ay, B = bx * bx + by * by, C = cx * cx + cy * cy, x = (A * (by - cy) + B * (cy - ay) + C * (ay - by)) / d, y = (A * (cx - bx) + B * (ax - cx) + C * (bx - ax)) / d; return [x, y, (ax - x) ** 2 + (ay - y) ** 2]; };
  for (let i = 0; i < m; i++) { const bad = tri.filter(t => { const [x, y, r] = ring(t); return (v[i][0] - x) ** 2 + (v[i][1] - y) ** 2 < r; }), edges = new Map<string, number[]>(); for (const t of bad) for (let k = 0; k < 3; k++) { const e = [t[k], t[(k + 1) % 3]], id = [...e].sort((a, b) => a - b).join(); if (edges.has(id)) edges.delete(id); else edges.set(id, e); } tri = tri.filter(t => !bad.includes(t)); for (const [a, b] of edges.values()) tri.push([a, b, i]); }
  // Cada punto tiene una altura hacia la cámara: la cara sale de verdad inclinada y la luz la decide su normal.
  const z = v.map(([x, y], i) => i < p.length ? 0 : R * (.75 * Math.sqrt(Math.max(0, 1 - (x * x + y * y) / R / R)) + (f() - .5) * .34));
  return tri.filter(t => t.every(i => i < m) && inside(t.reduce((s, i) => s + v[i][0], 0) / 3, t.reduce((s, i) => s + v[i][1], 0) / 3)).map(([a, b, c]) => { const ux = v[b][0] - v[a][0], uy = v[b][1] - v[a][1], uz = z[b] - z[a], wx = v[c][0] - v[a][0], wy = v[c][1] - v[a][1], wz = z[c] - z[a]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) * (nz < 0 ? -1 : 1) || 1; nx /= l; ny /= l; nz /= l; return { p: [v[a], v[b], v[c]], s: Math.min(1, Math.max(0, .34 + .62 * (-nx * .55 - ny * .72 + nz * .42))) }; });
}

function tempano(e: Env): Scene {
  const tall = e.h > e.w, k = tall ? e.w / 7.4 : e.h / 8.6, W = e.w / k, H = e.h / k, L = tall ? H * .47 : H * .5, f = random(e.seed + 5), gy = 9.81;
  const waves = [[.075, .75, 0], [.04, 1.7, 1.3], [.018, 3.6, 4]].map(([a, q, p]) => ({ a, q, p, w: Math.sqrt(gy * q) })); let time = 0;
  const level = (x: number) => L + waves.reduce((s, o) => s + o.a * Math.sin(o.q * x - o.w * time + o.p), 0);
  const make = (rx: number, up: number, down: number, x: number) => { const shape = bergShape(f, rx, up, down), b = new Floe(shape, x, L + down * .2); for (let i = 0; i < 3600; i++) b.step(1 / 60, () => L); b.x = x; b.vx = 0; const tris = facets(b.local, f); return { b, tris }; };
  const big = make(2.55, 3.2, 3.7, W * .5), small = [make(.62, .7, .8, W * .06), make(.42, .5, .5, W * .93), make(.3, .3, .3, W * .8)]; big.b.y -= .75; big.b.spin = .1; for (const s of small) s.b.y -= .1 + f() * .4;
  const ridge = Array.from({ length: 40 }, (_, i) => [i / 39 * (W + 2) - 1, L - .15 - (.3 + .55 * Math.abs(Math.sin(i * 1.7) * Math.sin(i * .61 + 1))) * (.6 + .5 * f())] as V2), snow = snowfall(e, 90, .06, e.seed + 9), dust = Array.from({ length: 130 }, () => [f() * W, f(), .3 + f() * .7, f() * 6] as const), tip = Math.min(...big.b.world().map(q => q[1])), foot = Math.max(...big.b.world().map(q => q[1]));
  const hits: { t: number; v: number; kind: 'agua' }[] = [{ t: .12, v: 5, kind: 'agua' }], drops: { x: number; y: number; vx: number; vy: number; r: number }[] = []; let last = 0;
  const splash = (x: number, v: number) => { for (let i = 0; i < 46; i++) drops.push({ x: x + (f() - .5) * .5, y: level(x), vx: (f() - .5) * v * 1.4, vy: -f() * v * 1.7, r: .02 + f() * .05 }); };
  const berg = (g: G, q: ReturnType<typeof make>) => { const c = Math.cos(q.b.angle), s = Math.sin(q.b.angle), at = ([x, y]: V2): V2 => [q.b.x + x * c - y * s, q.b.y + x * s + y * c]; g.lineJoin = 'round'; path(g, q.b.world()); g.fillStyle = '#8fc0e2'; g.fill(); for (const t of q.tris) { path(g, t.p.map(at)); g.fillStyle = g.strokeStyle = t.s > .5 ? mix('#a9d3ee', '#ffffff', (t.s - .5) * 2.4) : mix('#4a86bd', '#a9d3ee', t.s * 2); g.lineWidth = .015; g.fill(); g.stroke(); } };
  const surface = (g: G, bottom: boolean) => { g.beginPath(); for (let i = 0; i <= 90; i++) { const x = i / 90 * (W + 1) - .5; if (i) g.lineTo(x, level(x)); else g.moveTo(x, level(x)); } if (bottom) { g.lineTo(W + 1, H + 1); g.lineTo(-1, H + 1); g.closePath(); } };
  const fy = (y: number) => Math.min(1, Math.max(0, y / H));
  return { cams: [[1, .5, .5], [1.9, .5, fy(tip) * .9], [1.35, .5, fy(foot)], [1.12, .4, .45, -.02], [2.2, .42, fy(L + .4)], [1.2, .55, .7]], note: undefined, hits: () => hits,
    step(dt) { time += dt; const v0 = big.b.vy; big.b.step(dt, level, .06 * Math.sin(time * .3)); for (const s of small) s.b.step(dt, level, .05); if (v0 > .8 && big.b.vy < v0 && time - last > 1.4) { last = time; for (const x of below(big.b.world(), (_, y) => .12 - Math.abs(y - level(0))).map(q => q[0]).slice(0, 6)) splash(x, 2.6); } for (const d of drops) { d.vy += gy * dt; d.x += d.vx * dt; d.y += d.vy * dt; } for (let i = drops.length - 1; i >= 0; i--) if (drops[i].y > level(drops[i].x) + .05) drops.splice(i, 1); snow.step(dt); },
    draw(g, t) {
      g.save(); g.scale(k, k); g.fillStyle = vertical(g, L * 1.05, [[0, e.pal.skyA], [1, e.pal.skyB]]); g.fillRect(-1, -1, W + 2, H + 2);
      const sun = g.createRadialGradient(W * .76, L * .72, 0, W * .76, L * .72, 3.4); sun.addColorStop(0, '#fffbe8'); sun.addColorStop(.09, '#fff3cf'); sun.addColorStop(.12, fade(e.pal.accent, .42)); sun.addColorStop(1, fade(e.pal.accent, 0)); g.fillStyle = sun; g.fillRect(-1, -1, W + 2, L + 2);
      path(g, [[-1, L + .4], ...ridge, [W + 1, L + .4]]); g.fillStyle = mix(e.pal.skyB, e.pal.skyA, .42); g.fill();
      surface(g, true); g.fillStyle = vertical(g, H - L, [[0, e.pal.water], [1, e.pal.deep]], L); g.fill();
      for (const s of small) berg(g, s); berg(g, big);
      surface(g, true); g.fillStyle = vertical(g, H - L, [[0, fade(e.pal.water, .5)], [.45, fade(e.pal.water, .72)], [1, fade(e.pal.deep, .96)]], L); g.fill();
      g.save(); surface(g, true); g.clip(); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 7; i++) { const x = W * (.05 + i * .16) + .3 * Math.sin(t * .4 + i * 2), a = .05 + .045 * Math.sin(t * .7 + i * 1.9), q = g.createLinearGradient(0, L, 0, H * .95); q.addColorStop(0, fade(e.pal.mate, Math.max(0, a * 2))); q.addColorStop(1, fade(e.pal.mate, 0)); g.fillStyle = q; path(g, [[x, L - .2], [x + .35, L - .2], [x - 1.1, H], [x - 2.3, H]]); g.fill(); }
      g.fillStyle = '#fff'; for (const [x, y, z, p] of dust) { g.globalAlpha = .3 * z; const yy = L + .3 + (y * (H - L) + t * .12 * z) % (H - L); g.beginPath(); g.arc((x + t * .1 * z + .1 * Math.sin(t + p)) % W, yy, .018 * z, 0, 7); g.fill(); } g.restore();
      surface(g, false); g.strokeStyle = '#ffffffd9'; g.lineWidth = .035; g.stroke(); g.fillStyle = '#fff'; for (const d of drops) { g.beginPath(); g.arc(d.x, d.y, d.r, 0, 7); g.fill(); }
      g.restore(); g.save(); g.beginPath(); g.rect(-e.w, -e.h, e.w * 3, e.h + L * k - 4); g.clip(); snow.draw(g); g.restore();
    } };
}

function bloques(e: Env): Scene {
  const spec = e.pile ?? { mode: 'lluvia', rate: 8, count: 80, gone: 0, note: ['', ''] }, tall = e.h > e.w * 1.2, missing = spec.mode === 'faltan', f = random(e.seed + 11), k = e.u * 100, W = e.w / k, H = e.h / k, margin = W * .06, inner = W - margin * 2;
  const side = missing ? (tall ? inner / 10 : H * .056) : Math.min(1.75, Math.sqrt(inner * H * (tall ? .3 : .42) / Math.min(spec.count, 90, Math.max(18, spec.rate * 7)))), floor = missing ? H * (tall ? .58 : .66) : H * (tall ? .995 : .99), mid = W / 2, pile = missing ? new Pile(floor, mid - side * 5.02, mid + side * 5.02) : new Pile(floor, margin * .4, W - margin * .4), falls: { t: number; v: number; kind: 'hielo' }[] = []; let time = 0, made = 0, dropped = false;
  if (missing) for (let j = 0; j < 10; j++) for (let i = 0; i < 10; i++) pile.add(mid + (i - 4.5) * side, floor - (j + .5) * side, side * .985, side * .985, 0, f());
  const rain = (y: number) => { const s = side * (.9 + f() * .16); pile.add(W * (.14 + f() * .72), y, s, s, (f() - .5) * 1.4, f(), 3); made++; };
  // Lo que ya cayó antes de este plano, para que los bloques y la cifra cuenten lo mismo.
  if (!missing) { const old = Math.min(spec.count, 60, Math.floor(e.before * spec.rate)); for (let i = 0; i < old; i++) { rain(-side); for (let j = 0; j < 14; j++) { pile.step(1 / 120); pile.step(1 / 120); } } for (let j = 0; old && j < 260; j++) pile.step(1 / 120); pile.hits.length = 0; pile.time = 0; }
  const first = made;
  const block = (g: G, x: number, y: number, a: number, w: number, h: number, tone: number, dim: number) => {
    const c = Math.cos(a) / 2, s = Math.sin(a) / 2, p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [x + i * w * c - j * h * s, y + i * w * s + j * h * c] as V2), dx = w * .11, dy = -w * .11;
    g.globalAlpha = dim; for (let i = 0; i < 4; i++) { const q = p[i], r = p[(i + 1) % 4]; if ((r[1] - q[1]) * dx - (r[0] - q[0]) * dy <= 0) continue; path(g, [q, r, [r[0] + dx, r[1] + dy], [q[0] + dx, q[1] + dy]]); g.fillStyle = g.strokeStyle = Math.abs(r[0] - q[0]) > Math.abs(r[1] - q[1]) ? mix(e.pal.mate, '#ffffff', .75) : mix(e.pal.water, e.pal.mate, .3); g.lineWidth = .012; g.fill(); g.stroke(); }
    path(g, p); const q = g.createLinearGradient(p[0][0], p[0][1], p[2][0], p[2][1]), base = mix(e.pal.water, e.pal.mate, .55 + tone * .4); q.addColorStop(0, mix(e.pal.mate, '#ffffff', .5)); q.addColorStop(.5, base); q.addColorStop(1, mix(e.pal.water, e.pal.mate, .38 + tone * .3)); g.fillStyle = q; g.fill();
    g.save(); g.translate(x, y); g.rotate(a); g.strokeStyle = '#ffffff8c'; g.lineWidth = w * .022; g.beginPath(); g.moveTo(-w * .3, -h * .5); g.lineTo(-w * (.05 + tone * .1), -h * .08); g.lineTo(w * (.1 + tone * .2), h * .1); g.moveTo(-w * (.05 + tone * .1), -h * .08); g.lineTo(-w * .26, h * .3); g.stroke(); g.restore(); g.globalAlpha = 1;
  };
  return { cams: missing ? [[1, .5, .5], [1.12, .5, .42], [1.2, .3, .5], [1.05, .5, .5, .015]] : [[1, .5, 1], [1.14, .3, 1, .015], [1.05, .5, 1], [1.18, .7, 1, -.015]], note: spec.note[e.lang === 'es' ? 0 : 1], hits: () => falls,
    step(dt) {
      time += dt;
      if (missing) { if (!dropped && time > .75) { dropped = true; const pool = pile.boxes.map(b => ({ b, k: f() })).sort((a, b) => a.k - b.k).slice(0, spec.gone); for (const { b } of pool) { b.ghost = true; b.vx = (f() - .5) * 5; b.vy = -2 - f() * 5; b.spin = (f() - .5) * 8; } falls.push({ t: time, v: 9, kind: 'hielo' }); } }
      else while (made < spec.count && made - first < time * spec.rate && pile.boxes.length < 150) rain(-side * 1.2);
      pile.step(dt / 2); pile.step(dt / 2); for (; pile.hits.length;) { const h = pile.hits.shift()!; if (!falls.length || h.t - falls[falls.length - 1].t > .05) falls.push({ ...h, kind: 'hielo' }); }
      for (let i = pile.boxes.length - 1; i >= 0; i--) if (pile.boxes[i].ghost && pile.boxes[i].y > H + 3) pile.boxes.splice(i, 1);
    },
    draw(g) {
      g.save(); g.scale(k, k); g.fillStyle = vertical(g, H, [[0, e.pal.deep], [.5, mix(e.pal.deep, e.pal.water, .55)], [1, e.pal.water]]); g.fillRect(-2, -2, W + 4, H + 4);
      const q = g.createRadialGradient(W * .5, H * .3, 0, W * .5, H * .3, H * .6); q.addColorStop(0, fade(e.pal.skyB, .5)); q.addColorStop(1, fade(e.pal.skyB, 0)); g.fillStyle = q; g.fillRect(-2, -2, W + 4, H + 4);
      if (missing) { g.fillStyle = e.pal.mate; g.fillRect(mid - side * 5.3, floor, side * 10.6, .07); }
      for (const b of [...pile.boxes].sort((a, c) => Number(!!a.ghost) - Number(!!c.ghost) || c.y - a.y)) block(g, b.x, b.y, b.angle, b.w, b.h, b.tone, b.ghost ? .75 : 1); g.restore();
    } };
}

const krillSprite = (e: Env, near: number, size = 1) => { const c = document.createElement('canvas'); c.width = 260 * size; c.height = 110 * size; const g = c.getContext('2d')!; g.scale(size, size); g.translate(130, 52); const body = mix(e.pal.id === 'kril' ? '#ff8a73' : '#ff9d86', '#ffe3da', near * .3), line = e.pal.id === 'kril' ? '#5a1050' : '#a3243b'; g.lineCap = 'round';
  g.strokeStyle = fade('#ffd9cf', .8); g.lineWidth = 2; for (const s of [-1, .2, 1]) { g.beginPath(); g.moveTo(78, -8); g.quadraticCurveTo(108, -14 + s * 12, 126, -10 + s * 26); g.stroke(); }
  g.strokeStyle = body; g.lineWidth = 3; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(52 - i * 11, 10); g.quadraticCurveTo(50 - i * 12, 26, 38 - i * 12, 34); g.stroke(); } for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-18 - i * 14, 12 + i); g.lineTo(-28 - i * 14, 25 + i); g.stroke(); }
  g.beginPath(); g.moveTo(84, -4); g.quadraticCurveTo(60, -24, 18, -18); g.quadraticCurveTo(-48, -16, -96, 6); g.lineTo(-124, -4); g.lineTo(-114, 10); g.lineTo(-124, 24); g.lineTo(-94, 16); g.quadraticCurveTo(-40, 18, 14, 14); g.quadraticCurveTo(62, 14, 84, -4); g.fillStyle = body; g.fill();
  g.strokeStyle = fade('#ffffff', .55); g.lineWidth = 2; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(10 - i * 17, -17 + i * 2.6); g.quadraticCurveTo(2 - i * 17, 0, 9 - i * 17, 14); g.stroke(); } g.fillStyle = fade(line, .55); g.beginPath(); g.ellipse(34, -4, 15, 8, .1, 0, 7); g.fill(); g.fillStyle = '#170416'; g.beginPath(); g.arc(70, -8, 6.5, 0, 7); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(72, -10, 2, 0, 7); g.fill(); return c; };
function kril(e: Env): Scene {
  const k = e.u * 100, W = e.w / k, H = e.h / k, s = new Swarm(230, [W, H], e.seed + 3), sprites = [krillSprite(e, 0), krillSprite(e, 1)], hero = e.before === 0 ? krillSprite(e, 1, 4) : null, f = random(e.seed + 4), dust = Array.from({ length: 140 }, () => [f(), f(), f()] as const); let time = 0; for (let i = 0; i < 90; i++) s.step(1 / 60, [W / 2, H / 2], null);
  const whale = () => { const t = (time + 3.2) % 5.6 - 1.4, x = W * (1.35 - t * .62), y = H * (.62 - .16 * Math.sin(t * 1.3)); return { x, y, r: 3.4, on: t > -.6 && t < 3.4, t }; };
  return { cams: [[1, .5, .5], [1.35, .5, .6], [1.12, .5, .4, .06], [1.7, .5, .5], [1.25, .6, .6, -.05]],
    step(dt) { time += dt; const w = whale(); s.step(dt, [W * (.5 + .1 * Math.sin(time * .8)), H * (.5 + .1 * Math.cos(time * .63))], w.on ? w : null); },
    draw(g, t) {
      g.fillStyle = vertical(g, e.h, [[0, e.pal.skyB], [.22, e.pal.water], [1, e.pal.deep]]); g.fillRect(-9, -9, e.w + 18, e.h + 18); g.save(); g.globalCompositeOperation = 'lighter'; for (let i = 0; i < 6; i++) { const x = e.w * (i * .2 + .04 * Math.sin(t * .5 + i)), q = vertical(g, e.h * .8, [[0, fade(e.pal.mate, .2 + .07 * Math.sin(t + i * 2))], [1, fade(e.pal.mate, 0)]]); g.fillStyle = q; path(g, [[x, 0], [x + e.w * .08, 0], [x - e.w * .16, e.h * .8], [x - e.w * .36, e.h * .8]]); g.fill(); } g.restore();
      g.fillStyle = '#fff'; for (const [x, y, z] of dust) { g.globalAlpha = .28 * z; g.beginPath(); g.arc(x * e.w, (y + t * .015 * z) % 1 * e.h, 2.6 * z * e.u, 0, 7); g.fill(); } g.globalAlpha = 1;
      const w = whale(); if (w.on) { g.save(); g.translate(w.x * k, w.y * k); const u = k * 1.5, tail = .13 * Math.sin(t * 3); g.scale(u, u); g.rotate(.14 * Math.cos(w.t * 1.3)); g.fillStyle = mix(e.pal.deep, e.pal.water, .3); g.beginPath(); g.moveTo(-2.1, .1); g.bezierCurveTo(-1.9, -.42, -.7, -.6, .3, -.5); g.bezierCurveTo(.75, -.5, .82, -.66, 1, -.6); g.bezierCurveTo(1, -.42, 1.4, -.3, 2.3, -.08 + tail * .5); g.lineTo(3.1, -.42 + tail); g.lineTo(2.85, .02 + tail); g.lineTo(3.15, .4 + tail); g.lineTo(2.3, .12 + tail * .5); g.bezierCurveTo(1.2, .42, .2, .62, -.7, .56); g.bezierCurveTo(-1.5, .56, -2, .4, -2.1, .1); g.fill(); g.beginPath(); g.moveTo(-.7, .3); g.quadraticCurveTo(-.3, 1.15, .5, 1.3); g.quadraticCurveTo(.2, .8, -.05, .3); g.fill(); g.strokeStyle = fade(e.pal.mate, .25); g.lineWidth = .02; for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(-1.95 + i * .04, .2 + i * .06); g.quadraticCurveTo(-1.2, .3 + i * .08, -.55, .22 + i * .07); g.stroke(); } g.fillStyle = e.pal.mate; g.beginPath(); g.arc(-1.15, .02, .035, 0, 7); g.fill(); g.restore(); }
      const o = Array.from({ length: s.n }, (_, i) => i).sort((a, b) => s.p[a * 3 + 2] - s.p[b * 3 + 2]); for (const i of o) { const x = s.p[i * 3] * k, y = s.p[i * 3 + 1] * k, z = Math.min(1, Math.max(0, s.p[i * 3 + 2] / 3)), vx = s.v[i * 3], vy = s.v[i * 3 + 1], l = (.3 + z * .6) * k * .5; g.save(); g.translate(x, y); g.rotate(Math.atan2(vy, vx) + .1 * Math.sin(t * 9 + i)); if (vx < 0) g.scale(1, -1); g.globalAlpha = .35 + z * .65; g.drawImage(sprites[z > .55 ? 1 : 0], -l, -l * .42, l * 2, l * .84); g.restore(); } g.globalAlpha = 1;
      // El primero que se ve es uno solo, enorme: se presenta y se va nadando.
      if (hero && t < 4) { const go = Math.max(0, t - 1.9), size = Math.min(e.w * .94, e.h * .9); g.save(); g.translate(e.w * (.5 + .03 * Math.sin(t * 2.2)) + go * go * e.w * .7, e.h * (e.h > e.w ? .62 : .68) + Math.sin(t * 3.4) * 16 * e.u - go * go * e.h * .12); g.rotate(-.16 + .05 * Math.sin(t * 5)); g.drawImage(hero, -size / 2, -size * .2, size, size * 110 / 260); g.restore(); }
    } };
}

/** El mapa: EPSG:3031, con la Península mirando arriba a la izquierda, como en el visor. */
const HALF = 4.524e6;
function ground(e: Env, dark: number) { const im = e.img('data/science/antartida_hielo.webp'), s = Math.max(e.w / 6.3e6, Math.min(e.w, e.h) / 6.6e6), cx = e.w / 2, cy = e.h * (e.h > e.w ? .43 : .5), at = (x: number, y: number): V2 => [cx + x * s, cy - y * s];
  return { s, at, draw(g: G) { g.fillStyle = e.pal.deep; g.fillRect(-9, -9, e.w + 18, e.h + 18); if (im) g.drawImage(im, cx - HALF * s, cy - HALF * s, HALF * 2 * s, HALF * 2 * s); g.save(); g.globalCompositeOperation = 'multiply'; g.fillStyle = mix('#ffffff', e.pal.skyB, .3); g.fillRect(-9, -9, e.w + 18, e.h + 18); g.restore(); if (dark) { g.fillStyle = fade(e.pal.deep, dark); g.fillRect(-9, -9, e.w + 18, e.h + 18); } const q = g.createRadialGradient(cx, cy, 3.1e6 * s, cx, cy, HALF * .985 * s); q.addColorStop(0, fade(e.pal.deep, 0)); q.addColorStop(1, e.pal.deep); g.fillStyle = q; g.fillRect(-9, -9, e.w + 18, e.h + 18); } }; }
const PENINSULA: V2 = [-2.45e6, 1.35e6];
const focus = (e: Env, p: V2, z: number, spin = 0): Cam => { const m = ground(e, 0).at(...p), f = (v: number, size: number) => { const free = 1 - 1 / z; return free <= 0 ? .5 : Math.min(1, Math.max(0, (v / size - .5 / z) / free)); }; return [z, f(m[0], e.w), f(m[1], e.h), spin]; };
function mapa(e: Env, kind: string): Scene {
  const night = kind === 'noche', m = ground(e, night ? .62 : .12), f = random(e.seed + 21), raw: [number, number, number, boolean][] = kind === 'visitas' ? (e.facts.sites?.at ?? []).map(([a, b, v]) => [a, b, Math.sqrt(v), true]) : (e.facts.bases?.at ?? []).filter(q => !night || q[2]).map(([a, b, open]) => [a, b, 1, open]), top = Math.max(1, ...raw.map(r => r[2])), hits: { t: number; v: number; kind: 'pin' }[] = []; let time = 0;
  const pins = raw.map(([lon, lat, w, open]) => ({ at: m.at(...toPolar(lon, lat)), r: kind === 'visitas' ? 5 + 24 * w / top : night ? 13 : 12, open, t0: f() * 1.5, z: 5 + f() * 3, v: 0, hit: -1 })).sort((a, b) => a.at[1] - b.at[1]);
  return { cams: [[1, .5, .5], focus(e, PENINSULA, night ? 1.7 : 2.3, .04), [1.25, .5, .45, -.05], focus(e, [1.2e6, -1.4e6], 1.7), focus(e, PENINSULA, night ? 2 : 2.6, -.04)], hits: () => hits,
    step(dt) { time += dt; for (const p of pins) if (time > p.t0) { p.v -= 26 * dt; p.z += p.v * dt; if (p.z < 0) { if (p.hit < 0) { p.hit = time; if (!hits.length || time - hits[hits.length - 1].t > .07) hits.push({ t: time, v: 3, kind: 'pin' }); } p.z = 0; p.v = p.v < -1.5 ? -p.v * .42 : 0; } } },
    draw(g, t) { m.draw(g); for (const p of pins) { if (time < p.t0) continue; const [x, y] = p.at, r = p.r * e.u, up = p.z * 46 * e.u, on = p.hit < 0 ? 0 : time - p.hit, c = p.open ? e.pal.accent : '#ffffff';
      if (night) { g.save(); g.globalCompositeOperation = 'lighter'; const R = r * (3 + .5 * Math.sin(t * 3 + x)), q = g.createRadialGradient(x, y - up, 0, x, y - up, R); q.addColorStop(0, '#fff6d8'); q.addColorStop(.14, fade(e.pal.accent, .8)); q.addColorStop(1, fade(e.pal.accent, 0)); g.fillStyle = q; g.fillRect(x - R, y - up - R, R * 2, R * 2); g.restore(); continue; }
      if (on > 0 && on < .7) { g.strokeStyle = fade(e.pal.accent, 1 - on / .7); g.lineWidth = 3 * e.u; g.beginPath(); g.ellipse(x, y, r + on * 60 * e.u, (r + on * 60 * e.u) * .8, 0, 0, 7); g.stroke(); }
      g.fillStyle = 'rgba(0,0,40,.35)'; g.beginPath(); g.ellipse(x, y + r * .3, r * .9, r * .5, 0, 0, 7); g.fill(); g.fillStyle = c; g.strokeStyle = e.pal.deep; g.lineWidth = 3.4 * e.u; g.beginPath(); g.arc(x, y - up - r * .3, r, 0, 7); g.fill(); g.stroke(); } } };
}

function corriente(e: Env): Scene {
  const c = e.facts.currents, m = ground(e, .5), f = random(e.seed + 31), N = 3200, TAIL = 16, SPEED = 864000, x = new Float32Array(N * TAIL), y = new Float32Array(N * TAIL), life = new Float32Array(N), speed = new Float32Array(N), reach = Math.min(HALF, 4.4e6); let head = 0, tick = 0;
  const sample = (px: number, py: number): [number, number] | null => { if (!c) return null; const i = Math.round((px + c.half) / c.step), j = Math.round((py + c.half) / c.step); if (i < 0 || j < 0 || i >= c.n || j >= c.n) return null; const k = j * c.n + i, size = c.n * c.n; return c.values[k] === c.nodata ? null : [c.values[k] / 1000, c.values[size + k] / 1000]; };
  const birth = (i: number) => { let px = 0, py = 0; for (let n = 0; n < 12; n++) { const a = f() * 6.283, r = Math.sqrt(f()) * reach; px = Math.cos(a) * r; py = Math.sin(a) * r; if (sample(px, py)) break; } for (let k = 0; k < TAIL; k++) { x[i * TAIL + k] = px; y[i * TAIL + k] = py; } life[i] = 1.2 + f() * 3.4; }; for (let i = 0; i < N; i++) birth(i);
  const step = (dt: number) => { const mark = tick++ % 3 === 0, was = head; if (mark) head = (head + 1) % TAIL; for (let i = 0; i < N; i++) { const o = i * TAIL; let px = x[o + was], py = y[o + was]; const s = sample(px, py); if (s) { const r = Math.hypot(px, py) || 1, nx = px / r, ny = py / r; px += (s[0] * ny + s[1] * nx) * SPEED * dt; py += (-s[0] * nx + s[1] * ny) * SPEED * dt; speed[i] = Math.hypot(...s); } x[o + head] = px; y[o + head] = py; if ((life[i] -= dt) < 0 || !s) birth(i); } }; for (let i = 0; i < 80; i++) step(1 / 60);
  const BINS = [0, .1, .2, .35, .55, 9], TONES = [mix(e.pal.water, '#7fc4ff', .5), '#4fc7e8', '#8ff0d0', '#ffe27a', '#ffffff'];
  return { cams: [[1, .5, .5], focus(e, [-3.1e6, 2.2e6], 2.1, .05), [1.3, .5, .42, -.08], focus(e, [2.6e6, -2.2e6], 1.8, -.05), focus(e, [2e6, 2.9e6], 1.7)], note: e.lang === 'es' ? '1 segundo = 10 días de corriente' : '1 second = 10 days of current', step,
    draw(g) { m.draw(g); g.lineCap = 'round'; g.lineJoin = 'round'; for (let b = 0; b < 5; b++) { g.strokeStyle = TONES[b]; g.lineWidth = (3 + b * 1.25) * e.u; g.globalAlpha = .5 + b * .11; g.beginPath(); for (let i = 0; i < N; i++) { if (speed[i] < BINS[b] || speed[i] >= BINS[b + 1]) continue; const o = i * TAIL; for (let k = 0; k < TAIL; k++) { const q = o + (head + 1 + k) % TAIL, [px, py] = m.at(x[q], y[q]); if (k) g.lineTo(px, py); else g.moveTo(px, py); } } g.stroke(); } g.globalAlpha = 1; } };
}

function bandera(e: Env): Scene {
  const cols = 22, rows = 14, w = 7, c = new Cloth(cols, rows, w), wide = e.w > e.h, k = Math.min(e.w * (wide ? .5 : .83) / w, e.h * .5 / 4.4), ox = e.w * (wide ? .27 : .1), oy = e.h * (e.h > e.w ? .37 : .2), art = document.createElement('canvas'), W = art.width = 1040, H = art.height = 640, a = art.getContext('2d')!, snow = snowfall(e, 160, .5, e.seed + 41), t = e.facts.treaty ?? { parties: 58, vote: 29 };
  // Bandera propia: la O de OLEA y un punto por país. Los que votan van llenos.
  a.fillStyle = '#000078'; a.fillRect(0, 0, W, H); a.fillStyle = '#0071bb'; a.fillRect(0, H * .84, W, H * .16); a.save(); a.translate(W / 2, H * .5); a.scale(3.3, 3.3); a.fillStyle = '#fff'; a.fill(new Path2D(MARK), 'evenodd'); a.restore(); for (let i = 0; i < t.parties; i++) { const q = i / t.parties * Math.PI * 2 - Math.PI / 2; a.beginPath(); a.arc(W / 2 + Math.cos(q) * 238, H * .5 + Math.sin(q) * 238, 9.5, 0, 7); a.lineWidth = 4; a.strokeStyle = a.fillStyle = '#ffc30c'; if (i % 2 === 0 && i / 2 < t.vote) a.fill(); a.stroke(); }
  for (let i = 0; i < 150; i++) c.step(1 / 60, 10); const f = random(e.seed + 42), hills = Array.from({ length: 30 }, (_, i) => [i / 29, .5 + .5 * Math.abs(Math.sin(i * 1.3) * Math.sin(i * .47 + 2)) * (.7 + .3 * f())] as V2), P = (i: number, j: number): V2 & { z?: number } => { const o = (j * cols + i) * 3, z = c.p[o + 2], q = 1 + z * .045; return [ox + c.p[o] * k * q, oy + c.p[o + 1] * k * q]; };
  return { cams: [[1, .5, .5], [1.4, .55, .5, .03], [1.1, .4, .4, -.03], [1.75, .6, .5], [1.05, .5, .6]], step(dt) { c.step(dt, 10); snow.step(dt); },
    draw(g) {
      const base = e.h * .8; g.fillStyle = vertical(g, base, [[0, e.pal.skyA], [1, e.pal.skyB]]); g.fillRect(-9, -9, e.w + 18, e.h + 18); for (const [q, h, tone] of [[1.25, .2, .35], [.8, .12, .1]] as const) { path(g, [[-9, e.h + 9], ...hills.map(([x, y], i) => [x * e.w * 1.1 * q - (q - 1) * e.w * .3, base - (i % 2 ? y : y * .75) * e.h * h] as V2), [e.w + 9, base], [e.w + 9, e.h + 9]]); g.fillStyle = mix('#ffffff', e.pal.skyA, tone + .25); g.fill(); } g.fillStyle = vertical(g, e.h - base, [[0, '#ffffff'], [1, mix('#ffffff', e.pal.skyB, .75)]], base); g.beginPath(); g.ellipse(e.w * .35, e.h * 1.02, e.w * 1.1, e.h - base + e.h * .03, 0, 0, 7); g.fill();
      g.fillStyle = mix(e.pal.deep, '#ffffff', .25); g.fillRect(ox - 15 * e.u, oy - 34 * e.u, 15 * e.u, e.h * .84 - oy); g.fillStyle = e.pal.accent; g.beginPath(); g.arc(ox - 7 * e.u, oy - 40 * e.u, 17 * e.u, 0, 7); g.fill();
      const sx = W / (cols - 1), sy = H / (rows - 1); for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) {
        const p = [P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], o = (j * cols + i) * 3, dz = c.p[o + 5] - c.p[o + 2], dx = c.p[o + 3] - c.p[o], light = Math.max(-1, Math.min(1, dz / Math.hypot(dx, dz)));
        for (const [n0, n1, n2, u0, v0, u1, v1, u2, v2] of [[0, 1, 2, 0, 0, 1, 0, 1, 1], [0, 2, 3, 0, 0, 1, 1, 0, 1]]) { const A = p[n0], B = p[n1], C = p[n2], mx = (A[0] + B[0] + C[0]) / 3, my = (A[1] + B[1] + C[1]) / 3, grow = ([x, y]: V2): V2 => { const l = Math.hypot(x - mx, y - my) || 1; return [x + (x - mx) / l * 1.3, y + (y - my) / l * 1.3]; }; g.save(); path(g, [grow(A), grow(B), grow(C)]); g.clip();
          const a1 = (u1 - u0) * sx, b1 = (v1 - v0) * sy, a2 = (u2 - u0) * sx, b2 = (v2 - v0) * sy, det = a1 * b2 - a2 * b1, m11 = ((B[0] - A[0]) * b2 - (C[0] - A[0]) * b1) / det, m12 = ((B[1] - A[1]) * b2 - (C[1] - A[1]) * b1) / det, m21 = ((C[0] - A[0]) * a1 - (B[0] - A[0]) * a2) / det, m22 = ((C[1] - A[1]) * a1 - (B[1] - A[1]) * a2) / det, U = (i + u0) * sx, V = (j + v0) * sy; g.transform(m11, m12, m21, m22, A[0] - m11 * U - m21 * V, A[1] - m12 * U - m22 * V); g.drawImage(art, i * sx - 1, j * sy - 1, sx + 2, sy + 2, i * sx - 1, j * sy - 1, sx + 2, sy + 2); g.restore(); }
        path(g, p); g.fillStyle = light > 0 ? `rgba(255,255,255,${light * .34})` : `rgba(0,0,30,${-light * .5})`; g.fill(); }
      snow.draw(g);
    } };
}

const DATE = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], NAMES = [['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'], ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']];
function sol(e: Env): Scene {
  const f = random(e.seed + 51), stars = Array.from({ length: 420 }, () => [f(), f() ** 1.3, f()] as const), dunes = Array.from({ length: 50 }, (_, i) => [i / 49, Math.sin(i * .7) * .3 + Math.sin(i * .23 + 1) * .7] as V2), line = e.h * (e.h > e.w ? .56 : .62); let time = 0;
  const now = () => { const doy = (e.before > 5 ? 150 : 66) + time * (e.before > 5 ? 12 : 26), d = (doy - 1) % 365 + 1, elev = -declination(d); let m = 0, r = Math.floor(d); while (r > DATE[m]) r -= DATE[m++]; return { doy, elev, label: `${r} ${NAMES[e.lang === 'es' ? 0 : 1][m]}` }; };
  return { cams: [[1, .5, .5], [1.35, .5, .55], [1.1, .4, .35, .03], [1.6, .6, .4]], step(dt) { time += dt; },
    draw(g, t) {
      const { elev } = now(), dark = Math.min(1, Math.max(0, (1 - elev) / 15)), glow = Math.exp(-((elev + 2) ** 2) / 42); g.fillStyle = vertical(g, line, [[0, mix(e.pal.skyA, '#04031a', dark)], [.62, mix(e.pal.skyB, '#0c0b3f', dark)], [1, mix(mix('#ffe2a8', '#ff8a4a', dark * 2), '#1b1a5e', Math.max(0, dark * 1.5 - .5))]]); g.fillRect(-9, -9, e.w + 18, e.h + 18);
      g.fillStyle = '#fff'; for (const [x, y, z] of stars) { g.globalAlpha = Math.max(0, dark - .35) * 1.5 * (.4 + .6 * z) * (.75 + .25 * Math.sin(t * 4 * z + x * 90)); if (g.globalAlpha <= .01) continue; g.beginPath(); g.arc(x * e.w, y * line, (1 + z * z * 3) * e.u, 0, 7); g.fill(); } g.globalAlpha = 1;
      if (dark > .55) { g.save(); g.globalCompositeOperation = 'lighter'; const n = 150; for (const [band, tone] of [[0, '#2fe59a'], [1, '#b9a5ee']] as const) for (let i = 0; i < n; i++) { const q = i / n, x = q * e.w * 1.1 - e.w * .05, y = line * (.5 - band * .12) + line * .15 * Math.sin(q * 5 + t * .35 + band * 2) + line * .05 * Math.sin(q * 13 - t * .8), h = line * (.26 + .14 * Math.sin(q * 21 + t * 1.3 + band)), a = (dark - .55) * 1.1 * (.35 + .65 * Math.abs(Math.sin(q * 9 + t * .6 + band * 3))) * (.6 + .4 * Math.sin(q * 60 + t * 2)), s = g.createLinearGradient(0, y - h, 0, y + h * .16); s.addColorStop(0, fade(tone, 0)); s.addColorStop(.8, fade(tone, Math.max(0, a * .6))); s.addColorStop(1, fade(tone, 0)); g.fillStyle = s; g.fillRect(x, y - h, e.w / n * 1.15, h * 1.16); } g.restore(); }
      // En el Polo el sol da la vuelta sin subir ni bajar: su altura es la declinación.
      const az = time * 1.1, x = e.w * (.5 + .34 * Math.sin(az)), y = line - elev * e.h * .022, s = g.createRadialGradient(x, y, 0, x, y, e.w * .7); s.addColorStop(0, `rgba(255,214,130,${.75 * Math.max(glow, elev > 0 ? .7 : 0)})`); s.addColorStop(1, 'rgba(255,150,80,0)'); g.fillStyle = s; g.fillRect(-9, -9, e.w + 18, e.h + 18); if (elev > -3) { g.fillStyle = '#fff4d2'; g.beginPath(); g.arc(x, y, 58 * e.u, 0, 7); g.fill(); }
      for (const [k, tone] of [[0, .2], [1, 0]] as const) { path(g, [[-9, e.h + 9], ...dunes.map(([a, b]) => [a * e.w * 1.04 - 9, line + (k * 130 + b * 26) * e.u] as V2), [e.w + 9, e.h + 9]]); g.fillStyle = vertical(g, e.h - line, [[0, mix(mix('#fff3dc', '#cfe0ff', tone * 3), '#1c1f66', dark)], [1, mix('#8fb2e6', '#07062a', dark)]], line); g.fill(); }
      const hx = e.w * .74, hy = line + 26 * e.u, u = e.u * 1.25; g.fillStyle = mix('#c2401f', '#2a1030', dark * .7); g.fillRect(hx, hy - 86 * u, 190 * u, 62 * u); g.fillStyle = mix('#5a2a2a', '#0a0620', dark); for (let i = 0; i < 4; i++) g.fillRect(hx + (14 + i * 50) * u, hy - 26 * u, 8 * u, 40 * u); g.fillStyle = dark > .3 ? '#ffd97a' : '#5f7fae'; for (let i = 0; i < 4; i++) g.fillRect(hx + (18 + i * 43) * u, hy - 68 * u, 22 * u, 20 * u); if (dark > .4) { g.save(); g.globalCompositeOperation = 'lighter'; const q = g.createRadialGradient(hx + 95 * u, hy - 50 * u, 0, hx + 95 * u, hy - 50 * u, 260 * u); q.addColorStop(0, 'rgba(255,200,100,.4)'); q.addColorStop(1, 'rgba(255,200,100,0)'); g.fillStyle = q; g.fillRect(hx - 200 * u, hy - 330 * u, 600 * u, 560 * u); g.restore(); }
    }, over(g) { g.fillStyle = e.pal.ink; g.font = `600 ${44 * e.u}px Jost, sans-serif`; g.textAlign = 'left'; g.fillText(now().label, e.w * .07, e.h * (e.h > e.w ? .52 : .56)); } };
}

function curva(e: Env): Scene {
  const s = e.facts.sea, x0 = e.w * .08, x1 = e.w * .92, tall = e.h > e.w, y0 = e.h * (tall ? .57 : .65), y1 = e.h * (tall ? .3 : .34), X = (md: number) => x0 + (x1 - x0) * ((Date.UTC(2001, Math.floor(md / 100) - 1, md % 100) - Date.UTC(2001, 0, 1)) / 864e5) / 364, Y = (v: number) => y0 - (y0 - y1) * v / 20.5, years = Object.keys(s?.years ?? {}).filter(y => y !== '1978'), last = years.at(-1) ?? ''; let time = 0;
  const mean = new Map<number, [number, number]>(); for (let y = 1981; y <= 2010; y++) for (const [md, v] of s?.years[y] ?? []) { const q = mean.get(md) ?? [0, 0]; mean.set(md, [q[0] + v, q[1] + 1]); } const norm = [...mean].filter(q => q[1][1] > 9).sort((a, b) => a[0] - b[0]).map(([md, [a, n]]) => [md, a / n] as [number, number]);
  const trace = (g: G, p: [number, number][], upto = 1) => { g.beginPath(); const n = Math.max(2, Math.floor(p.length * upto)); let gap = true; for (let i = 0; i < n && i < p.length; i++) { const x = X(p[i][0]), y = Y(p[i][1]); if (i && p[i][0] - p[i - 1][0] > 160) gap = true; if (gap) g.moveTo(x, y); else g.lineTo(x, y); gap = false; } g.stroke(); };
  const label = (g: G, text: string, x: number, y: number, tone: string, size = 34, align: CanvasTextAlign = 'left') => { g.font = `600 ${size * e.u}px Jost, sans-serif`; g.textAlign = align; g.lineWidth = 10 * e.u; g.strokeStyle = e.pal.deep; g.lineJoin = 'round'; g.strokeText(text, x, y); g.fillStyle = tone; g.fillText(text, x, y); };
  return { cams: [[1, .5, .5], [1, .5, .5], [1.04, .9, .5]], step(dt) { time += dt; },
    draw(g) {
      g.fillStyle = vertical(g, e.h, [[0, mix(e.pal.deep, e.pal.skyA, .5)], [1, e.pal.deep]]); g.fillRect(-9, -9, e.w + 18, e.h + 18); if (!s) return; const es = e.lang === 'es', M = NAMES[es ? 0 : 1];
      g.lineWidth = 2 * e.u; for (const v of [0, 5, 10, 15, 20]) { g.strokeStyle = fade(e.pal.mate, .18); g.beginPath(); g.moveTo(x0, Y(v)); g.lineTo(x1, Y(v)); g.stroke(); label(g, v === 20 ? (es ? '20 millones de km²' : '20 million km²') : String(v), x0, Y(v) - 9 * e.u, fade(e.pal.mate, .8), 28); } for (const i of [0, 3, 6, 9]) label(g, M[i], X((i + 1) * 100 + 1), y0 + 40 * e.u, fade(e.pal.mate, .85), 28);
      g.lineJoin = 'round'; g.lineWidth = 2.2 * e.u; const shown = Math.floor(ease(time / 1.3) * years.length); g.strokeStyle = fade(e.pal.mate, .26); for (const y of years.slice(0, shown)) if (y !== last) trace(g, s.years[y]);
      g.strokeStyle = e.pal.mate; g.lineWidth = 6 * e.u; g.setLineDash([16 * e.u, 13 * e.u]); trace(g, norm, ease((time - .5) / 1.2)); g.setLineDash([]); if (time > 1.2) label(g, es ? 'normal, 1981-2010' : 'normal, 1981-2010', X(715), Y(17.6), e.pal.mate, 32, 'right');
      const p = s.years[last], q = Math.min(1, Math.max(.01, (time - .35) / 1.9)), eased = q * q * (3 - 2 * q), n = Math.max(2, Math.floor(p.length * eased)), [md, v] = p[Math.min(p.length - 1, n - 1)]; g.strokeStyle = e.pal.accent; g.lineWidth = 11 * e.u; trace(g, p, eased); g.fillStyle = e.pal.accent; g.beginPath(); g.arc(X(md), Y(v), (17 + (q >= 1 ? 4 * Math.sin(time * 6) : 0)) * e.u, 0, 7); g.fill(); label(g, last, Math.min(X(md), x1 - 20 * e.u), Y(v) + (q >= 1 ? 66 : -34) * e.u, e.pal.accent, 46, q > .5 ? 'right' : 'left');
    } };
}

function foto(e: Env, name: string): Scene {
  const snow = snowfall(e, 170, .22, e.seed + 61), im = e.img(`pasaporte/${name}.webp`); return { cams: [[1.02, .5, .4], [1.5, .4, .5], [1.2, .6, .6, .02], [1.85, .55, .42], [1.3, .45, .55]], step: dt => snow.step(dt),
    draw(g) { g.fillStyle = e.pal.deep; g.fillRect(-9, -9, e.w + 18, e.h + 18); if (im) cover(g, im, e.w, e.h, 1, .5, name.includes('ballena') || name.includes('tempano') ? .35 : .55); snow.draw(g); g.fillStyle = vertical(g, e.h, [[0, fade(e.pal.deep, .5)], [.35, fade(e.pal.deep, 0)], [.6, fade(e.pal.deep, .15)], [1, fade(e.pal.deep, .8)]]); g.fillRect(-9, -9, e.w + 18, e.h + 18); } };
}
function obra(e: Env, name: string): Scene {
  const files = picturesFor(`obra:${name}`); return { cams: [[1.05, .5, .5], [1.4, .5, .55], [1.15, .4, .6], [1.6, .6, .5]], step() { /* imagen fija */ },
    draw(g, t, cut) { g.fillStyle = '#04031a'; g.fillRect(-9, -9, e.w + 18, e.h + 18); const im = e.img(files.length > 1 ? files[(cut + Math.floor(t * 3.4)) % files.length] : files[0]); if (im) { g.save(); g.globalCompositeOperation = 'lighter'; cover(g, im, e.w, e.h); g.restore(); } } };
}
export function buildScene(id: string, e: Env): Scene {
  const [k, v = ''] = id.split(':'); switch (k) { case 'tempano': return tempano(e); case 'bloques': return bloques(e); case 'kril': return kril(e); case 'corriente': return corriente(e); case 'mapa': return mapa(e, v); case 'bandera': return bandera(e); case 'sol': return sol(e); case 'curva': return curva(e); case 'obra': return obra(e, v); default: return foto(e, v); }
}
