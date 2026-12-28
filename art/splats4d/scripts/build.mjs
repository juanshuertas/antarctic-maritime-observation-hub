// Empaqueta el estudio (apps/web/public/studio) en un HTML sin CDN. `bundle()` lo reutiliza export.mjs.
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const here = fileURLToPath(new URL('..', import.meta.url)), web = createRequire(new URL('../../../apps/web/package.json', import.meta.url));
const { rolldown } = await import(createRequire(web.resolve('vite')).resolve('rolldown'));
export async function bundle() {
  const b = await rolldown({ input: here + 'src/app.js', resolve: { alias: { three: web.resolve('three').replace(/three\.cjs$/, 'three.module.js') } }, logLevel: 'silent' });
  const { output } = await b.generate({ format: 'esm', minify: true, codeSplitting: false }); return output[0].code.replaceAll('</script', '<\\/script');
}
export const page = (code, { data = '', controls = '' } = {}) => readFileSync(here + 'src/page.html', 'utf8').replace('<!--CONTROLS-->', () => controls).replace('<!--DATA-->', () => data).replace('/*BUNDLE*/', () => code);
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const out = here + '../../apps/web/public/studio/'; mkdirSync(out + 'data', { recursive: true });
  writeFileSync(out + 'index.html', page(await bundle(), { controls: readFileSync(here + 'src/controls.html', 'utf8') })); cpSync(here + 'data', out + 'data', { recursive: true }); console.log('studio →', out);
}
