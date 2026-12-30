// Buscar un lugar, compartir la vista y la geometría de lo que hay cerca.
import assert from 'node:assert/strict';
const { ahead, apart, readPlace, readShare, toward, wind, writeShare } = await import('../src/lib/living/live-planes.ts');
for (const [text, want] of [['-62.2, -58.9', [-58.9, -62.2]], ['-62,2 -58,9', [-58.9, -62.2]], ['62.2 S 58.9 O', [-58.9, -62.2]], ['62.2° S, 58.9° W', [-58.9, -62.2]], ['geo:-64.24,-56.62;u=10', [-56.62, -64.24]], ['-77,166', [166, -77]], ['Marambio', null], ['-95, 10', null], ['', null], ['12', null]]) assert.deepEqual(readPlace(text), want, text);
const known = new Set(['bases', 'aircraft']), q = writeShare(new URLSearchParams('plano=spilhaus'), { at: [-58.9, -62.2, 7.5], layers: ['bases', 'aircraft'], look: 'noche', boxes: true, follow: 'pe8027d' }), back = readShare(new URLSearchParams(q.toString()), known);
assert.equal(q.get('plano'), 'spilhaus'); assert.deepEqual(back, { at: [-58.9, -62.2, 7.5], layers: ['bases', 'aircraft'], look: 'noche', boxes: true, follow: 'pe8027d' });
const bad = readShare(new URLSearchParams('lugar=999,1,2&capas=nada.<b>&mirada=rayos&sigue=javascript:1&recuadros=x'), known); assert.deepEqual(bad, { at: undefined, layers: undefined, look: '', boxes: false, follow: '' });
assert.ok(Math.abs(apart([0, -60], [0, -61]) - 111.19) < .1); const p = ahead([170, -45], 90, 500); assert.ok(Math.abs(apart([170, -45], p) - 500) < .01 && Math.abs(toward([170, -45], p) - 90) < .01 && p[0] > 170); assert.ok(ahead([179.5, -50], 90, 200)[0] < 0, 'cruza los 180°'); assert.equal(wind(359, false), 'norte'); assert.equal(wind(225, false), 'suroeste');
console.log('Mirar: en orden');
