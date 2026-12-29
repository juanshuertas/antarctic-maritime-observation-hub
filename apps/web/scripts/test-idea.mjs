// node --experimental-strip-types scripts/test-idea.mjs — el chat de reportes entiende tema, lugar, formato y título.
import assert from 'node:assert/strict';
import { headline, understand } from '../src/lib/reports/idea.ts';
const V = ['divulgacion', 'scar', 'clima', 'turismo', 'pesca', 'oceanopolitica', 'conservacion', 'geofisica', 'operacion', 'colombia'].map(id => ({ id, name: id, note: '', kicker: '', title: id, layers: ['bases'], parts: [{ title: 'x', lead: 'x', layers: ['bases'] }] }));
const A = ['peninsula', 'ross', 'weddell', 'treaty'].map(id => ({ id, name: id, ring: [] })), L = [['bases', 'Bases antárticas y cámaras'], ['quakes', 'Sismos'], ['obis_cetaceans', 'Cetáceos'], ['obis_krill', 'Krill'], ['penguins', 'Colonias de pingüinos'], ['visited', 'Sitios visitados por turistas']].map(([id, es]) => ({ id, es }));
const u = q => understand(q, V, A, L, ['Palmer', 'McMurdo']);
let p = u('Una revista para niños sobre ballenas y kril en la península'); assert.equal(p.format, 'revista'); assert.equal(p.areaId, 'peninsula'); assert.deepEqual(p.layers, ['obis_cetaceans', 'obis_krill']); assert.equal(p.vision.id, 'divulgacion'); assert.equal(p.title, 'Ballenas y kril en la península');
p = u('Auditoría del mar de Ross'); assert.equal(p.format, 'auditoria'); assert.equal(p.areaId, 'ross');
p = u('Datos de sismos cerca de la base Palmer'); assert.equal(p.format, 'datos'); assert.equal(p.layerId, 'quakes'); assert.equal(p.near, 'Palmer');
p = u('ahora en Weddell'); assert.deepEqual(p.changed, ['zona']); assert.equal(u('La semana en el hielo').format, 'semanal'); assert.equal(u('ponle título «Frío en serio»').title, 'Frío en serio'); assert.deepEqual(u('hola qué tal').changed, []);
assert.equal(headline('Quiero un reporte de pingüinos y turismo'), 'Pingüinos y turismo'); console.log('idea: ok');
// Va encadenada aquí para no tocar package.json: pnpm reinstalaría todo.
// Las capas de data/web se bajan al publicar; sin ellas (por ejemplo en CI) esta prueba no tiene con qué comparar.
const { existsSync } = await import('node:fs');
if (existsSync(new URL('../public/data/web/geojson/median_sea_ice_extents.geojson', import.meta.url))) await import('./test-editions.mjs'); else console.log('Revistas: OMITIDA, faltan las capas de data/web');
