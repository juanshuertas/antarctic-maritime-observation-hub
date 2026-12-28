// SPDX-License-Identifier: AGPL-3.0-or-later
// Física de los reels: cuerpos rígidos, flotación, cardumen, tela y resortes. Escrita aquí, sin dependencias.
// Todo es determinista: misma semilla y mismo paso dan el mismo cuadro, en la vista previa y al exportar.
// Por qué no Godot: su .wasm web ronda los 40 MB (5 MB con Brotli); esto pesa unos pocos kB y se puede exportar cuadro a cuadro.
export type V2 = [number, number];
export const DT = 1 / 60;
export const random = (seed: number) => { let a = seed >>> 0; return () => { a = a + 0x6d2b79f5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
/** Resorte amortiguado resuelto en forma cerrada: va de 0 a 1 y se pasa un poco. */
export const spring = (t: number, freq = 2.6, damp = .42) => { if (t <= 0) return 0; const w = freq * Math.PI * 2, d = w * Math.sqrt(1 - damp * damp); return 1 - Math.exp(-damp * w * t) * (Math.cos(d * t) + damp * w / d * Math.sin(d * t)); };
export const ease = (t: number) => { const x = Math.min(1, Math.max(0, t)); return 1 - (1 - x) ** 3; };

/** Área, centro e inercia (por unidad de densidad) de un polígono, convexo o no. */
export function massOf(p: V2[]) {
  let a = 0, x = 0, y = 0, i2 = 0;
  for (let i = 0; i < p.length; i++) { const [x0, y0] = p[i], [x1, y1] = p[(i + 1) % p.length], c = x0 * y1 - x1 * y0; a += c; x += (x0 + x1) * c; y += (y0 + y1) * c; i2 += c * (x0 * x0 + x0 * x1 + x1 * x1 + y0 * y0 + y0 * y1 + y1 * y1); }
  a /= 2; if (Math.abs(a) < 1e-12) return { area: 0, x: 0, y: 0, inertia: 0 };
  x /= 6 * a; y /= 6 * a; const area = Math.abs(a); return { area, x, y, inertia: Math.abs(i2 / 12) - area * (x * x + y * y) };
}
/** Recorta un polígono y se queda con lo que está bajo la línea de agua (y hacia abajo). */
export function below(p: V2[], depth: (x: number, y: number) => number): V2[] {
  const out: V2[] = [];
  for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length], da = depth(...a), db = depth(...b); if (da >= 0) out.push(a); if (da >= 0 !== db >= 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }
  return out;
}

export const ICE = 917, SEA = 1027, G = 9.81;
/** Hielo que flota: empuje de Arquímedes en el centro de lo sumergido, y arrastre del agua. */
export class Floe {
  x: number; y: number; angle = 0; vx = 0; vy = 0; spin = 0; local: V2[]; area: number; inertia: number; wet = 0;
  constructor(shape: V2[], x: number, y: number) { const m = massOf(shape); this.local = shape.map(([a, b]) => [a - m.x, b - m.y]); this.area = m.area; this.inertia = m.inertia; this.x = x; this.y = y; }
  world(): V2[] { const c = Math.cos(this.angle), s = Math.sin(this.angle); return this.local.map(([a, b]) => [this.x + a * c - b * s, this.y + a * s + b * c]); }
  /** `level(x)` es la altura del agua (y hacia abajo) y `flow` la corriente. */
  step(dt: number, level: (x: number) => number, flow = 0) {
    const under = massOf(below(this.world(), (x, y) => y - level(x))), mass = this.area * ICE, spinMass = this.inertia * ICE; this.wet = under.area / this.area;
    let fx = 0, fy = mass * G, torque = 0;
    if (under.area > 0) {
      const lift = -under.area * SEA * G, size = Math.sqrt(this.area), rx = under.x - this.x, ry = under.y - this.y, ux = this.vx - this.spin * ry - flow, uy = this.vy + this.spin * rx, speed = Math.hypot(ux, uy);
      const drag = SEA * this.wet * size * (.9 * speed + .55 * Math.sqrt(size)); fx -= drag * ux; fy += lift - drag * uy; torque += rx * (lift - drag * uy) - ry * (-drag * ux);
      torque -= this.spin * SEA * this.wet * size ** 3 * (.12 * Math.sqrt(size) + .1 * Math.abs(this.spin) * size);
    }
    this.vx += fx / mass * dt; this.vy += fy / mass * dt; this.spin += torque / spinMass * dt; this.x += this.vx * dt; this.y += this.vy * dt; this.angle += this.spin * dt;
  }
}

export interface Box { x: number; y: number; angle: number; vx: number; vy: number; spin: number; w: number; h: number; im: number; ii: number; tone: number; ghost?: boolean; born: number; rest: number }
interface Touch { a: Box; b: Box | null; x: number; y: number; nx: number; ny: number; deep: number; pn: number; pt: number; key: string; mass: number; tmass: number; bounce: number }
const corners = (b: Box): V2[] => { const c = Math.cos(b.angle) / 2, s = Math.sin(b.angle) / 2; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [b.x + i * b.w * c - j * b.h * s, b.y + i * b.w * s + j * b.h * c]); };
/** Cajas que caen, chocan y se apilan: impulsos secuenciales con memoria entre pasos. */
export class Pile {
  boxes: Box[] = []; hits: { t: number; v: number }[] = []; time = 0; private memory = new Map<string, [number, number]>(); private ids = new WeakMap<Box, number>(); private next = 1;
  gravity = 22; friction = .5; private floor: number; private left: number; private right: number;
  constructor(floor: number, left: number, right: number) { this.floor = floor; this.left = left; this.right = right; }
  add(x: number, y: number, w: number, h: number, angle = 0, tone = 0, vy = 0) { const m = w * h, b: Box = { x, y, angle, vx: 0, vy, spin: 0, w, h, im: 1 / m, ii: 12 / (m * (w * w + h * h)), tone, born: this.time, rest: 0 }; this.boxes.push(b); this.ids.set(b, this.next++); return b; }
  private pair(a: Box, b: Box, out: Touch[]) {
    const dx = b.x - a.x, dy = b.y - a.y, ra = Math.hypot(a.w, a.h) / 2, rb = Math.hypot(b.w, b.h) / 2; if (dx * dx + dy * dy > (ra + rb) ** 2) return;
    // Eje de menor penetración entre los cuatro posibles.
    let best = -Infinity, ref = a, inc = b, nx = 0, ny = 0;
    for (const [r, o] of [[a, b], [b, a]] as const) for (let k = 0; k < 2; k++) {
      const c = Math.cos(r.angle), s = Math.sin(r.angle); let ax = k ? -s : c, ay = k ? c : s; if ((o.x - r.x) * ax + (o.y - r.y) * ay < 0) { ax = -ax; ay = -ay; }
      const oc = Math.cos(o.angle), os = Math.sin(o.angle), reach = Math.abs(ax * oc + ay * os) * o.w / 2 + Math.abs(-ax * os + ay * oc) * o.h / 2, gap = (o.x - r.x) * ax + (o.y - r.y) * ay - (k ? r.h : r.w) / 2 - reach;
      if (gap > 0) return; if (gap > best + (r === b ? .002 : 0) + .0005) { best = gap; ref = r; inc = o; nx = ax; ny = ay; }
    }
    // Cara incidente: el lado de la otra caja que más mira hacia la de referencia, recortado a su ancho.
    const q = corners(inc); let side = 0, low = Infinity; for (let i = 0; i < 4; i++) { const [x0, y0] = q[i], [x1, y1] = q[(i + 1) % 4], l = Math.hypot(x1 - x0, y1 - y0), d = ((y1 - y0) * nx - (x1 - x0) * ny) / l; if (d < low) { low = d; side = i; } }
    let p: V2[] = [q[side], q[(side + 1) % 4]]; const c = Math.cos(ref.angle), s = Math.sin(ref.angle), flat = Math.abs(nx * c + ny * s) > .7, half = (flat ? ref.h : ref.w) / 2, tx = -ny, ty = nx, thick = (flat ? ref.w : ref.h) / 2;
    for (const sign of [1, -1]) { const d = p.map(([x, y]) => half - sign * ((x - ref.x) * tx + (y - ref.y) * ty)), r: V2[] = []; if (p.length < 2) return; if (d[0] >= 0) r.push(p[0]); if (d[1] >= 0) r.push(p[1]); if (d[0] * d[1] < 0) { const t = d[0] / (d[0] - d[1]), m: V2 = [p[0][0] + (p[1][0] - p[0][0]) * t, p[0][1] + (p[1][1] - p[0][1]) * t]; if (d[0] < 0) r.unshift(m); else r.push(m); } p = r; }
    const flip = ref === b ? -1 : 1, ia = this.ids.get(a)!, ib = this.ids.get(b)!;
    p.forEach(([x, y], i) => { const deep = thick - ((x - ref.x) * nx + (y - ref.y) * ny); if (deep >= 0) out.push({ a, b, x, y, nx: nx * flip, ny: ny * flip, deep, pn: 0, pt: 0, key: `${ia}|${ib}|${i}`, mass: 0, tmass: 0, bounce: 0 }); });
  }
  step(dt: number) {
    this.time += dt; const live = this.boxes.filter(b => !b.ghost), touches: Touch[] = [];
    for (const b of this.boxes) { b.vy += this.gravity * dt; if (b.ghost) { b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.spin * dt; } }
    for (const a of live) { const id = this.ids.get(a)!; corners(a).forEach(([x, y], i) => { const base = { a, b: null, x, y, pn: 0, pt: 0, mass: 0, tmass: 0, bounce: 0 }; if (y > this.floor) touches.push({ ...base, nx: 0, ny: 1, deep: y - this.floor, key: `${id}|p${i}` }); if (x < this.left) touches.push({ ...base, nx: -1, ny: 0, deep: this.left - x, key: `${id}|i${i}` }); if (x > this.right) touches.push({ ...base, nx: 1, ny: 0, deep: x - this.right, key: `${id}|d${i}` }); }); }
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) this.pair(live[i], live[j], touches);
    const push = (t: Touch, px: number, py: number) => { const { a, b } = t; a.vx -= px * a.im; a.vy -= py * a.im; a.spin -= ((t.x - a.x) * py - (t.y - a.y) * px) * a.ii; if (b) { b.vx += px * b.im; b.vy += py * b.im; b.spin += ((t.x - b.x) * py - (t.y - b.y) * px) * b.ii; } };
    const slip = (t: Touch): V2 => { const { a, b } = t; let x = -(a.vx - a.spin * (t.y - a.y)), y = -(a.vy + a.spin * (t.x - a.x)); if (b) { x += b.vx - b.spin * (t.y - b.y); y += b.vy + b.spin * (t.x - b.x); } return [x, y]; };
    for (const t of touches) {
      const inv = (nx: number, ny: number) => { let k = t.a.im + ((t.x - t.a.x) * ny - (t.y - t.a.y) * nx) ** 2 * t.a.ii; if (t.b) k += t.b.im + ((t.x - t.b.x) * ny - (t.y - t.b.y) * nx) ** 2 * t.b.ii; return 1 / k; };
      t.mass = inv(t.nx, t.ny); t.tmass = inv(-t.ny, t.nx); const [x, y] = slip(t), v = x * t.nx + y * t.ny; t.bounce = v < -2.2 ? -.18 * v : 0; if (v < -1.6 && this.hits[this.hits.length - 1]?.t !== this.time) this.hits.push({ t: this.time, v: -v });
    }
    for (const t of touches) {
      const old = this.memory.get(t.key); if (old) { [t.pn, t.pt] = old; push(t, t.nx * t.pn - t.ny * t.pt, t.ny * t.pn + t.nx * t.pt); }
    }
    for (let n = 0; n < 14; n++) for (const t of touches) {
      let [x, y] = slip(t); const bias = Math.min(4, .16 / dt * Math.max(0, t.deep - .004)), pn = Math.max(0, t.pn + t.mass * (Math.max(bias, t.bounce) - (x * t.nx + y * t.ny))), d = pn - t.pn; t.pn = pn; push(t, t.nx * d, t.ny * d);
      [x, y] = slip(t); const lim = this.friction * t.pn, pt = Math.max(-lim, Math.min(lim, t.pt - t.tmass * (-x * t.ny + y * t.nx))), e = pt - t.pt; t.pt = pt; push(t, -t.ny * e, t.nx * e);
    }
    this.memory = new Map(touches.map(t => [t.key, [t.pn, t.pt]]));
    for (const b of live) { b.vx *= .999; b.spin *= .996; b.x += b.vx * dt; b.y += b.vy * dt; b.angle += b.spin * dt; b.rest = Math.hypot(b.vx, b.vy) < .4 ? b.rest + dt : 0; }
  }
  corners = corners;
}

/** Cardumen (Reynolds, 1987): separarse, alinearse, juntarse y huir. En tres dimensiones. */
export class Swarm {
  n: number; p: Float32Array; v: Float32Array; size: V2; private r: number;
  constructor(n: number, size: V2, seed: number) { this.n = n; this.size = size; this.r = 1; this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); const f = random(seed); for (let i = 0; i < n; i++) { const a = f() * 6.283, d = Math.sqrt(f()) * .42; this.p.set([size[0] * (.5 + Math.cos(a) * d), size[1] * (.5 + Math.sin(a) * d), f() * 3], i * 3); this.v.set([1 + f(), f() - .5, (f() - .5) * .4], i * 3); } }
  step(dt: number, goal: V2, threat: { x: number; y: number; r: number } | null) {
    const { n, p, v, r, size } = this, cols = Math.ceil(size[0] / r) + 8, grid = new Map<number, number[]>(), cell = (x: number, y: number) => Math.floor(x / r) + 4 + (Math.floor(y / r) + 4) * cols;
    for (let i = 0; i < n; i++) { const k = cell(p[i * 3], p[i * 3 + 1]), g = grid.get(k); if (g) g.push(i); else grid.set(k, [i]); }
    const acc = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const o = i * 3, x = p[o], y = p[o + 1], z = p[o + 2]; let c = 0, ax = 0, ay = 0, az = 0, cx = 0, cy = 0, cz = 0, vx = 0, vy = 0, vz = 0; const k = cell(x, y);
      for (let gy = -1; gy <= 1; gy++) for (let gx = -1; gx <= 1; gx++) for (const j of grid.get(k + gx + gy * cols) ?? []) {
        if (j === i || c > 14) continue; const q = j * 3, dx = p[q] - x, dy = p[q + 1] - y, dz = p[q + 2] - z, d2 = dx * dx + dy * dy + dz * dz; if (d2 > r * r) continue;
        c++; cx += dx; cy += dy; cz += dz; vx += v[q]; vy += v[q + 1]; vz += v[q + 2]; if (d2 < .42) { const w = .05 / (d2 + .02); ax -= dx * w; ay -= dy * w; az -= dz * w; }
      }
      if (c) { ax = ax * 34 + cx / c * .7 + (vx / c - v[o]) * 1.6; ay = ay * 34 + cy / c * .7 + (vy / c - v[o + 1]) * 1.6; az = az * 6 + cz / c + (vz / c - v[o + 2]); }
      const gx = goal[0] - x, gy = goal[1] - y, far = Math.max(0, Math.hypot(gx, gy * .7) - 2.2) / (Math.hypot(gx, gy) || 1); ax += gx * far * 1.6 - v[o] * .35; ay += gy * far * 1.6 - v[o + 1] * .35; az += (1.5 - z) * .6;
      if (threat) { const dx = x - threat.x, dy = y - threat.y, d = Math.hypot(dx, dy) || 1; if (d < threat.r) { const f = 34 * (1 - d / threat.r); ax += dx / d * f; ay += dy / d * f; } }
      acc[o] = ax; acc[o + 1] = ay; acc[o + 2] = az;
    }
    for (let i = 0; i < n; i++) { const o = i * 3; for (let k = 0; k < 3; k++) v[o + k] += acc[o + k] * dt; const s = Math.hypot(v[o], v[o + 1], v[o + 2]), scared = threat && Math.hypot(p[o] - threat.x, p[o + 1] - threat.y) < threat.r, m = Math.min(scared ? 6 : 2.8, Math.max(1.1, s)) / (s || 1); for (let k = 0; k < 3; k++) { v[o + k] *= m; p[o + k] += v[o + k] * dt; } }
  }
}

/** Tela de puntos y varillas (Verlet), con gravedad y un viento que empuja según la cara que ve. */
export class Cloth {
  cols: number; rows: number; p: Float32Array; private q: Float32Array; private gap: number; time = 0;
  constructor(cols: number, rows: number, w: number) { this.cols = cols; this.rows = rows; this.gap = w / (cols - 1); this.p = new Float32Array(cols * rows * 3); for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) this.p.set([i * this.gap, j * this.gap, Math.sin(i * .5) * .05], (j * cols + i) * 3); this.q = this.p.slice(); }
  step(dt: number, wind: number) {
    this.time += dt; const { cols, rows, p, q, gap, time } = this;
    for (let j = 0; j < rows; j++) for (let i = 1; i < cols; i++) {
      const o = (j * cols + i) * 3, a = (j * cols + i - 1) * 3, b = (Math.min(rows - 1, j + 1) * cols + i) * 3, c = (Math.max(0, j - 1) * cols + i) * 3;
      const ux = p[o] - p[a], uy = p[o + 1] - p[a + 1], uz = p[o + 2] - p[a + 2], wx = p[b] - p[c], wy = p[b + 1] - p[c + 1], wz = p[b + 2] - p[c + 2]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      const gust = 1 + .35 * Math.sin(time * 1.7 + j * .05), vx = wind * gust, vz = wind * .42 * Math.sin(time * 2.9 - i * .23 + j * .07) + wind * .2 * Math.sin(time * 5.3 + j * .3), f = (nx * vx + nz * vz) * 1.5;
      const ax = f * nx + wind * .55, ay = f * ny + 3.4, az = f * nz;
      for (const [k, acc] of [[0, ax], [1, ay], [2, az]]) { const now = p[o + k]; p[o + k] = now + (now - q[o + k]) * .985 + acc * dt * dt; q[o + k] = now; }
    }
    const tie = (a: number, b: number, rest: number, pa: boolean, pb: boolean) => { const dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], dz = p[b + 2] - p[a + 2], d = Math.hypot(dx, dy, dz) || 1, f = (d - rest) / d, wa = pa ? 0 : pb ? 1 : .5, wb = pb ? 0 : pa ? 1 : .5; p[a] += dx * f * wa; p[a + 1] += dy * f * wa; p[a + 2] += dz * f * wa; p[b] -= dx * f * wb; p[b + 1] -= dy * f * wb; p[b + 2] -= dz * f * wb; };
    for (let n = 0; n < 14; n++) for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { const o = (j * cols + i) * 3; if (i + 1 < cols) tie(o, o + 3, gap, i === 0, false); if (j + 1 < rows) tie(o, o + cols * 3, gap, i === 0, i === 0); if (i + 1 < cols && j + 1 < rows) { tie(o, o + cols * 3 + 3, gap * Math.SQRT2, i === 0, false); } }
  }
}
