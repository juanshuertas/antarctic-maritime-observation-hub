// node --experimental-strip-types scripts/test-reels.mjs — la física de los reels se porta como física.
import assert from 'node:assert/strict';
import { darkDays, seaMean } from '../src/lib/reels/stories.ts';
import { rewrite } from '../src/lib/reels/whisper.ts';
import { Cloth, DT, Floe, ICE, Pile, SEA, Swarm, spring } from '../src/lib/reels/physics.ts';

const berg = [[-2, 1], [-1.2, -1.4], [-.3, -.8], [.5, -1.9], [1.7, .2], [2.1, 1.2], [.2, 3.4]], f = new Floe(berg, 0, -1);
for (let i = 0; i < 60 * 40; i++) f.step(DT, () => 0);
assert.ok(Math.abs(f.wet - ICE / SEA) < .004, `flota con el ${(f.wet * 100).toFixed(1)} % bajo el agua`); assert.ok(Math.hypot(f.vx, f.vy) < .02, 'y se queda quieto');

const pile = () => { const p = new Pile(10, 0, 6); for (let i = 0; i < 60 * 14; i++) { if (i % 10 === 0 && i < 400) p.add(1 + i / 10 % 5, 0, 1, 1, (i / 10 % 7 - 3) * .1); p.step(DT / 2); p.step(DT / 2); } return p; }, a = pile(), b = pile();
assert.deepEqual(a.boxes.map(q => [q.x, q.y]), b.boxes.map(q => [q.x, q.y]), 'misma entrada, mismo montón');
const speed = Math.max(...a.boxes.map(q => Math.hypot(q.vx, q.vy))); assert.ok(speed < .25, `el montón se asienta (${speed.toFixed(3)})`);
for (const q of a.boxes) { for (const [x, y] of a.corners(q)) assert.ok(x > -.08 && x < 6.08 && y < 10.08, 'nadie atraviesa el piso'); for (const r of a.boxes) if (r !== q) assert.ok(Math.hypot(q.x - r.x, q.y - r.y) > .88, 'ni a su vecino'); }

const s = new Swarm(200, [10, 16], 3); for (let i = 0; i < 300; i++) s.step(DT, [5, 8], null); let m = [0, 0]; for (let i = 0; i < 200; i++) { m[0] += s.p[i * 3] / 200; m[1] += s.p[i * 3 + 1] / 200; } assert.ok(Math.hypot(m[0] - 5, m[1] - 8) < 3 && s.p.every(Number.isFinite), 'el cardumen no se pierde');
const c = new Cloth(24, 15, 7); for (let i = 0; i < 600; i++) c.step(DT, 9); let far = 0; for (let j = 0; j < 15; j++) for (let i = 1; i < 24; i++) { const o = (j * 24 + i) * 3; far = Math.max(far, Math.hypot(c.p[o] - c.p[o - 3], c.p[o + 1] - c.p[o - 2], c.p[o + 2] - c.p[o - 1]) / (7 / 23)); } assert.ok(far < 1.25, `la tela no se estira (${far.toFixed(2)})`);
assert.ok(spring(0) === 0 && Math.abs(spring(4) - 1) < 1e-3); 
assert.ok(darkDays(-90) > 175 && darkDays(-90) < 187 && darkDays(-60) === 0 && darkDays(-78) > 100, 'noche polar');
assert.ok(Math.abs(seaMean({ 1981: [[1226, 8]], 1982: [[1227, 6], [1228, 8]] }, 1227, 1981, 1982) - 7.5) < 1e-9 && Number.isNaN(seaMean({}, 101, 1981, 2010)), 'media por fecha');
const old = [{ text: 'a', t0: 0, t1: 1 }, { text: 'b', t0: 1, t1: 2 }]; assert.deepEqual(rewrite(old, 'x y').map(w => w.t0), [0, 1]); const more = rewrite(old, 'x y z w'); assert.ok(more.length === 4 && more[3].t1 === 2 && more.every((w, i) => !i || w.t0 >= more[i - 1].t0));
const { boxFor, crop, frameAt } = await import('../src/lib/reels/face.ts'); assert.deepEqual([-.1, 0, .04, .05, 9].map(t => frameAt([0, .033, .05, .1], t)), [0, 0, 1, 2, 3], 'cada instante con su cuadro');
for (const [w, h] of [[1280, 720], [720, 1280], [600, 800]]) { const q = crop(w, h); assert.ok(Math.abs(q.w / q.h - .75) < 1e-9 && q.x >= 0 && q.y >= 0 && q.x + q.w <= w + 1e-9 && q.y + q.h <= h + 1e-9, 'recorte dentro del video'); } for (const [w, h] of [[1080, 1920], [1080, 1080], [1920, 1080]]) for (const k of ['gancho', 'dato', 'remate']) { const q = boxFor(k, w, h); assert.ok(q.x > 0 && q.y > 0 && q.x + q.w < w && q.y + q.h < h, `${k} cabe en ${w}x${h}`); }
console.log('Reels: física y datos en orden');
