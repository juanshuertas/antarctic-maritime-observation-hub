// Exporta ediciones a art/splats4d/exports/<edition_id>/.
//   node art/splats4d/scripts/export.mjs                      las 5 de collection.json
//   node art/splats4d/scripts/export.mjs --only olea-02-ross-slate --aspect 1:1 --t 0.1 --fps 30
//   --no-video   sin loop.webm        --width 1080   ancho del video
// El video se compone fotograma a fotograma: la vuelta cierra exacta aunque el equipo sea lento. Sin ffmpeg,
// usa el botón «Video» del estudio (MediaRecorder), que además admite sonido.
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { bundle, page } from './build.mjs';
import { buildScene, LOOP_SECONDS, PALETTES, recipe, toPly } from '../src/scene.js';

const here = fileURLToPath(new URL('..', import.meta.url)), arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i < 0 ? d : process.argv[i + 1]; };
let chromium; for (const from of [here, process.cwd() + '/', here + '../../apps/web/']) { try { ({ chromium } = createRequire(from)('playwright')); break; } catch { /* siguiente */ } } if (!chromium) ({ chromium } = await import('playwright'));
const sha = b => createHash('sha256').update(b).digest('hex'), aspect = arg('aspect', '9:16'), t = Number(arg('t', 0.06)), fps = Number(arg('fps', 24)), only = arg('only');
const cover = { '9:16': [1440, 2560], '1:1': [2048, 2048], '16:9': [2560, 1440] }[aspect]; if (!cover) throw new Error('--aspect: 9:16, 1:1 o 16:9');
const editions = JSON.parse(readFileSync(arg('recipes', here + 'collection.json'), 'utf8')).filter(e => !only || e.edition_id === only), code = await bundle(), browser = await chromium.launch();
for (const input of editions) {
  const r = recipe(input), json = readFileSync(`${here}data/${r.region}.json`, 'utf8'), data = JSON.parse(json), out = `${here}exports/${r.edition_id}/`, files = {}; mkdirSync(out, { recursive: true });
  const write = (n, b) => { writeFileSync(out + n, b); files[n] = { bytes: Buffer.byteLength(b), sha256: sha(b) }; };
  write('piece.html', page(code, { data: `<script id="recipe" type="application/json">${JSON.stringify(r)}</script><script id="data" type="application/json">${json.replaceAll('<', '\\u003c')}</script>` }));
  const scene = buildScene(data, r); write('scene.ply', Buffer.from(toPly(scene, t, r.dissolve_amount)));
  const buffers = createHash('sha256'); for (const k of ['pos', 'dir', 'shape', 'color', 'life']) buffers.update(new Uint8Array(scene[k].buffer)); const sceneHash = buffers.digest('hex');
  const open = async ([w, h]) => { const p = await browser.newPage({ viewport: { width: Math.min(w, 1200), height: Math.min(h, 1200) } }); await p.goto(`${pathToFileURL(out + 'piece.html')}?manual=1&size=${w}x${h}&camera=exhibition`); await p.waitForFunction('window.oleaReady', null, { timeout: 90000 }); return p; };
  const shot = (p, at, type, q) => p.evaluate(([at, type, q]) => { window.olea.draw(at); return window.olea.canvas.toDataURL(type, q); }, [at, type, q]).then(u => Buffer.from(u.split(',')[1], 'base64'));
  let p = await open(cover); write('cover.png', await shot(p, t, 'image/png')); await p.close();
  if (!process.argv.includes('--no-video')) {
    const w = Number(arg('width', 720)), h = Math.round(w * cover[1] / cover[0] / 2) * 2, n = LOOP_SECONDS * fps; p = await open([w, h]);
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '30', '-row-mt', '1', '-cpu-used', '4', '-pix_fmt', 'yuv420p', out + 'loop.webm'], { stdio: ['pipe', 'inherit', 'inherit'] });
    const end = new Promise((ok, no) => { ff.on('close', c => c ? no(new Error('ffmpeg ' + c)) : ok()); ff.on('error', no); });
    for (let i = 0; i < n; i++) { const b = await shot(p, i / n, 'image/jpeg', .95); if (!ff.stdin.write(b)) await new Promise(ok => ff.stdin.once('drain', ok)); } // el fotograma n sería igual al 0
    ff.stdin.end(); await end; await p.close(); const b = readFileSync(out + 'loop.webm'); files['loop.webm'] = { bytes: b.length, sha256: sha(b) };
  }
  const trait = (trait_type, value) => ({ trait_type, value });
  writeFileSync(out + 'LICENSES_TO_CHECK.md', `# Licencias por comprobar antes de vender\n\nEsta lista no es asesoría legal. Confirma cada una en su fuente.\n\n${data.sources.map(s => `- **${s.layer}** · ${s.source} · ${s.license} · dato: ${s.time}`).join('\n')}\n- **three.js** · MIT\n- **Código de la obra** · AGPL-3.0-or-later (repositorio OLEA). Quien vende la pieza debe poder entregar su código fuente.\n\n## Preguntas abiertas\n\n- El modelo de corriente llega por Open-Meteo (CC BY 4.0) y viene de Copernicus Marine: revisa si la venta exige una atribución adicional.\n- AntGG2021: la licencia de este derivado no está confirmada en el repositorio.\n- Ningún contrato, cartera ni acuñación forma parte de este módulo.\n`);
  writeFileSync(out + 'metadata.json', JSON.stringify({ name: `${data.name} · ${PALETTES[r.palette].name}`, description: `Obra generativa 4D hecha con datos reales del Océano Austral. Una vuelta dura ${LOOP_SECONDS} segundos. El trazo sigue el relieve, la corriente y el viento; el color de acento marca solo sus valores más altos. No es un mapa para navegar.`, image: 'cover.png', animation_url: 'piece.html',
    attributes: [trait('Región', data.name), trait('Paleta', PALETTES[r.palette].name), trait('Semilla', r.seed), trait('Semana', r.week_iso), trait('Trazos', scene.count), trait('Anisotropía', r.anisotropy), trait('Disolución', r.dissolve_amount), trait('Corriente media (m/s)', data.stats.mean_current_ms), trait('Viento máximo (m/s)', data.stats.max_wind_ms), trait('Punto más hondo (m)', data.stats.min_relief_m), trait('Exageración vertical', `${data.vertical_exaggeration}×`)],
    properties: { recipe: r, standard: 'ERC-721 / ERC-1155', sources: data.sources, scene_sha256: sceneHash, ply_note: `scene.ply es un corte 3D estático en t = ${t}; la obra completa es 4D.`, reproducible: 'La receta reproduce byte a byte la escena, el HTML y el PLY. La imagen puede variar en décimas según la tarjeta gráfica.', files, video_to_mp4: 'ffmpeg -i loop.webm -c:v libx264 -crf 17 -pix_fmt yuv420p -movflags +faststart loop.mp4' } }, null, 1));
  console.log(r.edition_id, scene.count, 'trazos', Object.entries(files).map(([n, f]) => `${n} ${(f.bytes / 1e6).toFixed(1)} MB`).join(' · '), sceneHash.slice(0, 12));
}
await browser.close();
