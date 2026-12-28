// Empaqueta el estudio (apps/web/public/studio) en un HTML sin CDN. `bundle()` lo reutiliza export.mjs.
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('..', import.meta.url)), web = createRequire(new URL('../../../apps/web/package.json', import.meta.url));
const { rolldown } = await import(createRequire(web.resolve('vite')).resolve('rolldown'));
export async function bundle() {
  const b = await rolldown({ input: here + 'src/app.js', resolve: { alias: { three: web.resolve('three').replace(/three\.cjs$/, 'three.module.js') } }, logLevel: 'silent' });
  const { output } = await b.generate({ format: 'esm', minify: true, codeSplitting: false }); return output[0].code.replace(/<(?=\/?script|!--)/g, '\\x3C');
}
export const template = () => readFileSync(here + 'src/page.html', 'utf8');
const tag = (id, text) => `<script id="${id}" type="application/json">${text.replaceAll('<', '\\u003c')}</script>`;
const studio = (code, data) => template().replace('/*BUNDLE*/', () => code).replace('<!--CONTROLS-->', () => readFileSync(here + 'src/controls.html', 'utf8')).replace('<!--DATA-->', () => tag('template', JSON.stringify(template())) + data); // el código va primero: la plantilla incrustada lleva la misma marca
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = here + '../../apps/web/public/studio/', code = await bundle(), files = readdirSync(here + 'data').filter(f => f.endsWith('.json')); mkdirSync(out + 'data', { recursive: true });
  writeFileSync(out + 'index.html', studio(code, '')); cpSync(here + 'data', out + 'data', { recursive: true });
  // Programa de escritorio: el mismo estudio con todos los datos dentro. Se abre con doble clic, sin instalar ni conectarse.
  mkdirSync(here + 'exports', { recursive: true }); writeFileSync(here + 'exports/OLEA_Studio.html', studio(code, files.map(f => tag('data-' + f.slice(0, -5), readFileSync(here + 'data/' + f, 'utf8'))).join(''))); console.log('estudio web y exports/OLEA_Studio.html');
}
