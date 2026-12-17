// OLEA: arma la escena en un solo HTML, sin dependencias (el original usaba esbuild para minificar).
//   node apps/web/scenes/abyssal-garden-antartida/build.mjs
// Escribe apps/web/public/inmersion/index.html y LICENSE.txt. El JS queda legible; los shaders WGSL se compactan
// con la misma regla del build original. GitHub Pages sirve el archivo comprimido.
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.join(here, '..', '..', 'public', 'inmersion');
const FILES = ['quality.js', 'math.js', 'shaders.js', 'world.js', 'main.js', 'audio.js']; // el orden importa
const minWgsl = (s) => s.replace(/\/\/[^\n]*/g, '').replace(/\s+/g, ' ').replace(/ ?([{}()\[\];,:=+\-*\/<>&|!%@]) ?/g, '$1').trim();
let js = FILES.map((f) => readFileSync(path.join(here, 'src', f), 'utf8')).join('\n');
js = js.replace(/\/\*wgsl\*\/`([^`]*)`/g, (_, w) => '`' + minWgsl(w) + '`');
const tpl = readFileSync(path.join(here, 'template.html'), 'utf8');
const wrap = (body) => `(async()=>{${body}\n})().catch(e=>{console.error(e);document.body.className='l e';document.getElementById('s').textContent=(e.cause?'':'No se pudo iniciar: ')+e.message});`;
const html = tpl.replace('/*SCRIPT*/', () => wrap(js));
mkdirSync(outDir, { recursive: true });
writeFileSync(path.join(outDir, 'index.html'), html);
copyFileSync(path.join(here, 'LICENSE'), path.join(outDir, 'LICENSE.txt'));
const gz = gzipSync(Buffer.from(html), { level: 9 }).length;
console.log(`inmersion/index.html: ${(html.length / 1024).toFixed(1)} kB, ${(gz / 1024).toFixed(1)} kB comprimido`);
