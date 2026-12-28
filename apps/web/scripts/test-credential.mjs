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
console.log('credential: ok');
