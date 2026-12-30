// Escribe todas las páginas de App.tsx que se pueden abrir por enlace directo, redirecciones incluidas.
// Pages necesita un index.html en cada una: sin él, el enlace responde 404 y sale en blanco.
import { readFileSync } from 'node:fs';
// Solo el último bloque: el primero es el modo Peace Boat, que se publica aparte.
const src = readFileSync(new URL('../apps/web/src/App.tsx', import.meta.url), 'utf8').split('<Routes>').at(-1), out = new Set();
for (const [, p] of src.matchAll(/<Route\s+path="\/([^"]*)"/g)) { const r = p.replace(/\/?\*$/, ''); if (r && !r.includes(':')) out.add(r); }
// Las pestañas de la expedición PAC: rutas hijas, sin barra al inicio.
const tabs = src.split('path="/expeditions/:expeditionId"')[1] ?? '', pac = src.match(/\/expeditions\/(exp-[a-z0-9-]+)\/overview/)?.[1];
if (pac) for (const [, p] of tabs.split('path="/')[0].matchAll(/<Route\s+path="([a-z-]+)"/g)) out.add(`expeditions/${pac}/${p}`);
if (out.size < 60) throw new Error(`Solo encontré ${out.size} rutas: cambió la forma de App.tsx`);
console.log([...out].sort().join('\n'));
