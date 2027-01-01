// Prueba de Radio OLEA: con los archivos reales, cada paso da notas audibles, una fecha y un texto.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(s + '.ts', c); throw e; } } });
const { STATIONS, iceScore, passScore } = await import('../src/lib/radio.ts');
const get = async p => JSON.parse(readFileSync(new URL('../public/data/' + p, import.meta.url)));
for (const s of STATIONS.filter(q => q.id !== 'satelites')) {
  const score = await s.load(get); let time = 0;
  for (let i = 0; i < 900; i++) { const b = score(); time += b.wait; assert.ok(b.wait > .1 && b.wait < 6 && b.bed >= 0 && b.bed <= 1, s.id); assert.ok(b.notes.length < 9); for (const n of b.notes) assert.ok(n.hz > 27 && n.hz < 4500 && n.gain > 0 && n.gain < .6 && Math.abs(n.pan ?? 0) <= 1, `${s.id} ${JSON.stringify(n)}`); assert.ok(b.say.when && !/NaN|undefined|Invalid/.test(b.say.value.join() + b.say.when), `${s.id} ${b.say.value} ${b.say.when}`); }
  assert.ok(time > 60, s.id);
}
// El registro de hielo completo cabe en un minuto, y un hueco de medidas es silencio.
const ice = await get('science/sea_ice_daily.json'), all = iceScore(ice, 98); let total = 0, b; do { b = all(); if (b.wait < 1) total += b.wait; } while (b.wait < 1); assert.ok(Math.abs(total - 60) < 2, `${total} s`);
const gap = iceScore({ last: 20010105, years: { 2000: [[105, 5], [1105, 15]], 2001: [[105, 5]] } }, 98); gap(); assert.equal(gap().notes.length, 0);
// Sin satélites al sur no se inventa ninguno.
assert.match(passScore(() => [{ name: 'X', lat: 40, lon: 0, alt: 700 }], 90)().say.value[0], /Ningún/);
console.log('radio: ok');
