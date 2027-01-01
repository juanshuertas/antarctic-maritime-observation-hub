// Pruebas de las proyecciones rápidas del Ojo Polar: la inversa polar en forma cerrada y el índice de nodos
// del Spilhaus deben dar lo mismo que los cálculos lentos a los que reemplazan.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(s + '.ts', c); throw e; } } });
const { fromPolar, toPolar } = await import('../src/lib/polar-smoc-field.ts');
const { buildSpilhaus, nodeIndex, spilhausInverse } = await import('../src/lib/living/frame.ts');

// 1. Inversa polar: igual a la iteración de punto fijo llevada al límite (30 pasos), por debajo de 1 mm.
const E = 0.0818191908426215, RAD = Math.PI / 180, x0 = toPolar(0, -71)[1];
const scale = x0 / (Math.tan(Math.PI / 4 - 71 * RAD / 2) / ((1 - E * Math.sin(71 * RAD)) / (1 + E * Math.sin(71 * RAD))) ** (E / 2));
const slow = (x, y) => { const t = Math.hypot(x, y) / scale; let phi = Math.PI / 2 - 2 * Math.atan(t); for (let i = 0; i < 30; i++) { const s = E * Math.sin(phi); phi = Math.PI / 2 - 2 * Math.atan(t * ((1 - s) / (1 + s)) ** (E / 2)); } return -phi / RAD; };
for (let lat = -90; lat <= 20; lat += .53) for (let lon = -180; lon < 180; lon += 11) {
  const [x, y] = toPolar(lon, lat), [lo, la] = fromPolar(x, y);
  assert.ok(Math.abs(la - slow(x, y)) * 111_320 < 1e-3, `latitud en ${lon}, ${lat}`);
  if (lat > -89.9) assert.ok(Math.abs(((lo - lon + 540) % 360) - 180) < 1e-9, `longitud en ${lon}, ${lat}`);
}

// 2. Spilhaus: el índice devuelve el nodo de mayor producto escalar, igual que recorrer los 72.361 nodos.
const nav = new Int16Array(readFileSync(new URL('../public/data/science/spilhaus_full_nav.bin', import.meta.url)).buffer.slice(0));
const closest = nodeIndex(nav); let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let n = 0; n < 400; n++) {
  const lon = rnd() * 360 - 180, lat = Math.asin(rnd() * 2 - 1) / RAD, t = [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];
  let best = -Infinity, at = -1;
  for (let k = 0; k < nav.length / 3; k++) { const m = Math.hypot(nav[3 * k], nav[3 * k + 1], nav[3 * k + 2]); if (!m) continue; const s = (t[0] * nav[3 * k] + t[1] * nav[3 * k + 1] + t[2] * nav[3 * k + 2]) / m; if (s > best) { best = s; at = k; } }
  const got = closest(t), m = Math.hypot(nav[3 * got], nav[3 * got + 1], nav[3 * got + 2]);
  assert.ok(Math.abs((t[0] * nav[3 * got] + t[1] * nav[3 * got + 1] + t[2] * nav[3 * got + 2]) / m - best) < 1e-12, `nodo más cercano (${at} frente a ${got})`);
}
// 3. Ida y vuelta por el plano Spilhaus, en todo el mundo: menos de 0,5 km (la malla de PROJ da < 0,3 km).
const spil = buildSpilhaus(nav), km = (p, q) => { const h = Math.sin((q[1] - p[1]) * RAD / 2) ** 2 + Math.cos(p[1] * RAD) * Math.cos(q[1] * RAD) * Math.sin((q[0] - p[0]) * RAD / 2) ** 2; return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h))); };
let worst = 0;
for (let n = 0; n < 3000; n++) { const p = [rnd() * 360 - 180, Math.asin(rnd() * 2 - 1) / RAD]; worst = Math.max(worst, km(p, spil.inverse(...spil.forward(...p)))); }
assert.ok(worst < .5, `ida y vuelta Spilhaus ${worst.toFixed(3)} km`);
// 4. `inside` es `has` e `inverse` juntos.
for (let n = 0; n < 2000; n++) { const x = (rnd() * 2 - 1) * spil.half, y = (rnd() * 2 - 1) * spil.half, q = spil.inside(x, y); assert.equal(q !== null, spil.has(x, y)); if (q) assert.deepEqual(q, spilhausInverse(nav, x, y)); }
console.log(`proyecciones: inversa polar < 1 mm, nodo Spilhaus exacto, ida y vuelta ${worst.toFixed(3)} km`);
