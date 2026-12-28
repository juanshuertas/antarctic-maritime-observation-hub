// Credenciales firmadas, evento en el enlace, canal cifrado del teléfono y revista.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
registerHooks({ resolve(s, c, next) { try { return next(s, c); } catch (e) { if (s.startsWith('.')) return next(s + '.ts', c); throw e; } },
  load(url, c, next) { const r = next(url, c); if (/\/src\/.*\.ts$/.test(url)) r.source = String(r.source).replaceAll('import.meta.env', "({BASE_URL:'/'})"); return r; } });
const { newId, seal, unseal } = await import('../src/lib/credential.ts');
const keys = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']);
const report = await seal({ kind: 'reporte', sha256: 'ab'.repeat(32), date: '2026-12-27', orcid: '0000-0002-1825-0097' }, keys), read = await unseal(report);
assert.deepEqual(read.token, { kind: 'reporte', sha256: 'ab'.repeat(32), date: '2026-12-27', orcid: '0000-0002-1825-0097' });
assert.equal(await unseal(report.replace('20261227', '20261228')), null, 'una fecha cambiada rompe la firma');
const id = newId(), card = await unseal(await seal({ kind: 'tarjeta', id, date: '2026-12-27' }, keys)); assert.equal(card.token.id, id); assert.match(id, /^[2-9A-HJ-NP-Z]{5}-[2-9A-HJ-NP-Z]{5}$/);

const { EMPTY, decode, encode, ics, poster } = await import('../src/lib/living/events.ts');
const show = { ...EMPTY, title: 'Noche <de> hielo', date: '2027-04-23', artists: 'Ñandú, DJ; prueba', friendly: true, adults: false }, back = decode(encode(show));
assert.equal(back.adults, true, '420 friendly siempre es para mayores de 18'); assert.ok(!back.title.includes('<')); assert.equal(decode('basura'), null);
assert.ok(ics(back, 'https://x.y').split('\r\n').every(l => Buffer.byteLength(l) <= 75)); assert.ok(!poster({ ...show, title: '<script>' }, { art: '', qr: '', font: '' }).includes('<script>'));

const { cipher, cleanRecord, newRoom, readRoom } = await import('../src/lib/phone-link.ts');
const room = newRoom(), a = await cipher(room.secret), b = await cipher(newRoom().secret), text = await a.close({ kind: 'listo', count: 3 });
assert.deepEqual(readRoom(`#${room.id}.${room.secret}`), room); assert.deepEqual(await a.open(text), { kind: 'listo', count: 3 }); assert.equal(await b.open(text), null, 'otra llave no abre');
assert.equal(cleanRecord({ id: '<x>', recorded_at: 'no' }), null); assert.equal(cleanRecord({ id: 'OBS-1234', recorded_at: '2026-12-27T00:00:00Z', latitude: 999 }).latitude, null);

const { VISIONS } = await import('../src/lib/reports/magazine.ts'); const fs = await import('node:fs');
const known = new Set(JSON.parse(fs.readFileSync(new URL('../public/data/science/living_catalog.json', import.meta.url))).layers.map(l => l.id));
for (const v of VISIONS) for (const l of v.layers) assert.ok(known.has(l), `la capa ${l} de ${v.id} no existe`);
const { Memory, countLabels } = await import('../src/lib/detect.ts'), memory = new Memory(), box = (x, label = 'barco', score = .8) => ({ label, score, x, y: .4, w: .2, h: .2 });
memory.update([box(.1)]); assert.equal(memory.firm.length, 0, 'un solo cuadro no basta'); memory.update([box(.12)]); memory.update([box(.14, 'avión', .5)]); assert.equal(memory.firm.length, 1); assert.equal(memory.firm[0].label, 'barco', 'manda el voto acumulado');
assert.deepEqual(countLabels([{ label: 'barco' }, { label: 'barco' }, { label: 'avión' }, { label: 'ave' }]), ['2 barcos', '1 avión', '1 ave']); assert.deepEqual(countLabels([{ label: 'avión' }, { label: 'avión' }]), ['2 aviones']);
const { advise, measure } = await import('../src/lib/photo-check.ts'), flat = new Uint8ClampedArray(64 * 64 * 4).fill(120), stripes = flat.map((_, i) => (Math.floor(i / 4) % 2) * 255);
assert.match(advise(measure(flat, 64, 64)), /movida/); assert.equal(advise(measure(stripes, 64, 64)), ''); assert.match(advise({ light: .02, sharp: 9 }), /oscura/);
const { asks, headline, seriesOf, angleOf, versus } = await import('../src/lib/reports/trends.ts'), trends = JSON.parse(fs.readFileSync(new URL('../public/data/science/sector_trends.json', import.meta.url))), bank = asks(trends);
for (const v of VISIONS) { const a = angleOf(v.id); assert.ok(a, v.id); assert.equal(a.next.length, 3); for (const q of a.asks) assert.ok(q in bank, `${v.id}: ${q}`); for (const q of a.series) assert.ok(q === 'calor' || seriesOf(trends, q), q); }
assert.equal(bank.lobo.big, '43'); assert.match(headline(seriesOf(trends, 'turismo_crucero')), /bajó 26 % frente/); assert.equal(versus(280, 100), '2,8 veces'); assert.equal(versus(74, 100), '26 % menos');
const { readPlace } = await import('../src/lib/photo-place.ts'); assert.deepEqual(readPlace(new ArrayBuffer(40)), {});
const shown = await unseal(await seal({ kind: 'muestra', id: newId(), date: '2026-12-28', until: 1798500000, shown: { nombre: 'Ana Ñandú' } }, keys)); assert.equal(shown.token.shown.nombre, 'Ana Ñandú'); assert.equal(shown.token.until, 1798500000);
const { GOALS, rank } = await import('../src/lib/achievements.ts'); assert.equal(new Set(GOALS.map(g => g.id)).size, GOALS.length); assert.equal(rank(0).name, 'Recién llegado'); assert.equal(rank(9999).next, undefined);
console.log('credential: ok');
