// Prueba del giro de 360°. El panorama de aquí es sintético y solo sirve para probar el código.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(s + '.ts', c); throw e; } } });
const { SpinTracker, printOf, shiftBetween, joinLap, viewOf, toSphere, boxToSphere, wraps, joinSphere, eyesFor, readSphere, isRound } = await import('../src/lib/panorama.ts');
const { windowsOf, joinWindows } = await import('../src/lib/detect.ts');
let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const C = 1440, H = 100, V = 300, world = new Float32Array(C * H).map((_, i) => 200 - Math.floor(i / C) * 1.2);
for (let n = 0; n < 260; n++) { const x = Math.floor(rnd() * C), y = Math.floor(rnd() * H), w = 4 + rnd() * 34, h = 4 + rnd() * 22, d = rnd() * 130 - 65; for (let j = y; j < Math.min(H, y + h); j++) for (let i = 0; i < w; i++) world[j * C + (x + i) % C] += d; }
// Vista en perspectiva de 75°, con ruido, luz que cambia y un letrero fijo, como en una cámara real.
const F = V / 2 / Math.tan(37.5 * Math.PI / 180), LAP = 2 * Math.PI * F / V;
const frame = (deg, noise = 6) => { const px = new Uint8ClampedArray(V * H * 4), light = 1 + .08 * Math.sin(deg / 40); for (let y = 0; y < H; y++) for (let x = 0; x < V; x++) { const a = Math.atan2(x + .5 - V / 2, F), u = ((deg / 360 + a / 2 / Math.PI) % 1 + 1) % 1 * C, v = Math.max(0, Math.min(H - 1, Math.round(H / 2 + (y - H / 2) * Math.cos(a)))), i = Math.floor(u), f = u - i, q = x < 40 && y < 14 ? 255 : (world[v * C + i % C] * (1 - f) + world[v * C + (i + 1) % C] * f) * light + (rnd() - .5) * noise, k = (y * V + x) * 4; px[k] = px[k + 1] = px[k + 2] = q; px[k + 3] = 255; } return printOf(px, V, H); };
const run = degrees => { const t = new SpinTracker(); let r, i = 0; for (const d of degrees) { r = t.add(frame(d)); i++; if (r.state === 'vuelta' || r.state === 'rebote') break; } return { t, r, i }; }, spin = (to, step) => { const out = []; for (let d = 0, i = 0; Math.abs(d) < Math.abs(to); d += step * (1 + .4 * Math.sin(i++ / 9))) out.push(d); return out; };
// 1. Una vuelta completa hacia cada lado. La medida en pantalla debe coincidir con la geometría.
for (const [to, step] of [[560, 3], [-560, -3], [560, 7], [560, .45]]) { const { t, r, i } = run(spin(to, step)); assert.equal(r.state, 'vuelta', `giro ${step}: ${t.at}`); assert.ok(Math.abs(t.full / LAP - 1) < .08, `vuelta ${t.full}, esperada ${LAP}`); const seen = Math.abs(spin(to, step)[i - 1]); assert.ok(seen > 355 && seen < 500, `cerró a los ${seen}°`); }
// 2. A mitad de camino todavía no hay vuelta, aunque el mar se parezca.
{ const { t, r } = run(spin(330, 3)); assert.equal(r.state, 'girando'); assert.equal(t.full, 0); }
// 3. Una cámara de 180° va y vuelve: se reconoce el rebote. Una quieta no gira.
{ const go = Array.from({ length: 110 }, (_, i) => i * 1.6), { r } = run([...go, ...go.toReversed()]); assert.equal(r.state, 'rebote'); }
{ const { t, r } = run(Array(20).fill(40)); assert.equal(r.state, 'quieta'); assert.ok(t.still > 10 && t.high === 0); }
// 4. Una imagen negra no se toma por un giro, y un cambio de escena empieza de nuevo.
{ const t = new SpinTracker(), black = printOf(new Uint8ClampedArray(V * H * 4), V, H); t.add(black); for (let i = 0; i < 8; i++) assert.notEqual(t.add(black).state, 'girando'); for (let d = 0; d < 90; d += 3) t.add(frame(d)); assert.ok(t.at > .5 && t.resets >= 1); }
assert.ok(Math.abs(shiftBetween(frame(0, 0), frame(6, 0)).shift * V / F * 180 / Math.PI - 6) < .8);
// 5. El mismo barco visto en tres ventanas, y otra vez al cerrar la vuelta, es un solo barco.
const boat = (at, x) => ({ at, width: .5, boxes: [{ label: 'barco', score: .8, x, y: .5, w: .2, h: .1 }] });
const lap = joinLap([boat(0, .4), boat(.05, .3), boat(4, .4), boat(2, .4)], 0, 4, true); assert.equal(lap.length, 2); assert.ok(lap.some(b => Math.abs(b.x + b.w / 2) < .01 || Math.abs(b.x + b.w / 2 - 1) < .01));
assert.equal(joinLap([boat(0, 0)], -.25, 2, false).length, 1);
// 6. Una vista ancha de pantalla no junta sus bordes; una foto 360 sí.
const open = windowsOf(1600, 660, false); assert.equal(open[0].x, 0); assert.equal(open.at(-1).x + open.at(-1).width, 1600);
assert.equal(joinWindows([{ window: open[0], boxes: [{ label: 'barco', score: .9, x: 0, y: .4, w: .2, h: .1 }] }, { window: open.at(-1), boxes: [{ label: 'barco', score: .9, x: .8, y: .4, w: .2, h: .1 }] }], 1600, false).length, 2);
// 7. Equirectangular: el centro de cada vista cae en su rumbo, y la caja vuelve a su sitio aun sobre el borde.
assert.ok(Math.abs(toSphere(.5, .5, 0, 0)[0] - .5) < 1e-9 && Math.abs(toSphere(.5, .5, 0, 0)[1] - .5) < 1e-9 && Math.abs(toSphere(1, .5, 0, 0)[0] - (.5 + 40 / 360)) < 1e-9);
const edge = boxToSphere({ label: 'barco', score: .9, x: .45, y: .45, w: .1, h: .1 }, Math.PI, 0); assert.ok(edge.x > .97 && edge.w < .05 && Math.abs(edge.x + edge.w / 2 - 1) < .002);
assert.equal(joinSphere([edge, { ...edge, x: edge.x + .003 }]).length, 1);
{ const w = 720, h = 360, px = new Uint8ClampedArray(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = (y * w + x) * 4, q = 90 + 60 * Math.sin(x / w * 6 * Math.PI) + (x >= 536 && x < 544 && Math.abs(y - 180) < 4 ? 90 : 0); px[k] = px[k + 1] = px[k + 2] = q; } assert.ok(wraps(px, w, h)); const cut = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) cut[i * 4] = cut[i * 4 + 1] = cut[i * 4 + 2] = i % w / w * 255; assert.ok(!wraps(cut, w, h));
  const v = viewOf(px, w, h, Math.PI / 2, 0, 101), mid = (50 * 101 + 50) * 4, off = (50 * 101 + 40) * 4; assert.ok(v[mid] > v[off] + 40, 'la marca a 90° sale al centro'); }
// 8. Una foto 360 se lee en el horizonte y también 45° hacia abajo; una franja angosta va por ventanas.
assert.equal(eyesFor(4096, 2048).length, 20); assert.equal(eyesFor(6000, 1000).length, 0); assert.equal(eyesFor(4096, 1300).length, 8);
{ // Manchas claras en la costura, en el horizonte y 62° abajo: cada una se encuentra una vez y en su sitio.
  const w = 2048, h = 1024, px = new Uint8ClampedArray(w * h * 4).fill(90), marks = [[180, 0, 8], [40, -3, 6], [-100, -62, 8]];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const lon = (x + .5) / w * 360 - 180, lat = 90 - (y + .5) / h * 180, k = (y * w + x) * 4; px[k + 3] = 255; for (const [a, b, s] of marks) if (Math.abs(((lon - a + 540) % 360) - 180) * Math.cos(b * Math.PI / 180) < s / 2 && Math.abs(lat - b) < s / 2) px[k] = px[k + 1] = px[k + 2] = 250; }
  assert.ok(isRound(px, w, h));
  // Un «modelo» de prueba: una caja alrededor de cada mancha clara de la vista.
  const bright = async (v, side) => { const seen = new Uint8Array(side * side), out = []; for (let i = 0; i < side * side; i++) { if (seen[i] || v[i * 4] < 200) continue; let x0 = side, y0 = side, x1 = 0, y1 = 0; const stack = [i]; seen[i] = 1; while (stack.length) { const p = stack.pop(), x = p % side, y = (p - x) / side; x0 = Math.min(x0, x); x1 = Math.max(x1, x + 1); y0 = Math.min(y0, y); y1 = Math.max(y1, y + 1); for (const q of [p - 1, p + 1, p - side, p + side]) if (q >= 0 && q < side * side && !seen[q] && v[q * 4] >= 200 && Math.abs((q % side) - x) <= 1) { seen[q] = 1; stack.push(q); } } out.push({ label: 'témpano', score: .9, x: x0 / side, y: y0 / side, w: (x1 - x0) / side, h: (y1 - y0) / side }); } return out; };
  const found = await readSphere(px, w, h, bright); assert.equal(found.length, 3, JSON.stringify(found));
  for (const [a, b] of marks) { const ex = ((a + 180) / 360) % 1, ey = (90 - b) / 180; assert.ok(found.some(f => { const cx = (f.x + f.w / 2) % 1, d = Math.abs(cx - ex); return Math.min(d, 1 - d) < .03 && Math.abs(f.y + f.h / 2 - ey) < .03; }), `mancha en ${a}, ${b}`); }
}
console.log('panorama: ok');
