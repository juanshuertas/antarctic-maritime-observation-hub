// SPDX-License-Identifier: AGPL-3.0-or-later
// Comprueba los videos y listas de /cable con el oEmbed público de YouTube: que existan y que su dueño deje insertarlos.
// Uso: node scripts/check_cable.mjs            solo mira; termina con error si algo se cayó
//      node scripts/check_cable.mjs --escribir guarda título, canal y fecha en src/lib/cable/verified.json
//      node scripts/check_cable.mjs --reproductor además abre cada uno en el reproductor oficial, en silencio, unos segundos.
//        Hace falta: hay dueños que bloquean la inserción (error 150) y oEmbed no lo dice. Usa playwright (NODE_PATH si es global).
// Detrás de un proxy: NODE_USE_ENV_PROXY=1. No descarga videos ni usa claves.
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';

const FOLDER = new URL('../apps/web/src/lib/cable/', import.meta.url), OUT = new URL('verified.json', FOLDER);
const channels = JSON.parse(await readFile(new URL('channels.json', FOLDER), 'utf8'));
const old = await readFile(OUT, 'utf8').then(JSON.parse).catch(() => ({ items: {} }));
const ids = [...new Set(channels.flatMap(c => c.shows.flatMap(s => s.yt ?? s.list ?? [])))], items = {}, lost = [], unsure = [];
const page = id => id.length > 11 ? `https://www.youtube.com/playlist?list=${id}` : `https://www.youtube.com/watch?v=${id}`;
const ask = async id => { for (let n = 0; ; n++) { try { const r = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(page(id))}`, { signal: AbortSignal.timeout(15_000) }); if (r.status !== 429 && r.status < 500 || n > 1) return r; } catch (e) { if (n > 1) throw e; } await new Promise(done => setTimeout(done, 2000 * (n + 1))); } };

for (const id of ids) {
  try {
    const r = await ask(id);
    if (r.ok) { const d = await r.json(); items[id] = { title: d.title, by: d.author_name, url: new URL(d.author_url, 'https://www.youtube.com').href, checked: new Date().toISOString().slice(0, 10) }; }
    else if ([400, 401, 403, 404].includes(r.status)) lost.push(`${id} ${r.status === 401 || r.status === 403 ? 'privado o no se deja insertar' : 'no existe'}`);
    else unsure.push(`${id} HTTP ${r.status}`);
  } catch (e) { unsure.push(`${id} ${e.cause?.code ?? e.message}`); }
  await new Promise(done => setTimeout(done, 200));
}
if (process.argv.includes('--reproductor')) {
  const { chromium } = createRequire(import.meta.url)('playwright'), site = 'https://juanshuertas.github.io/cable-prueba', proxy = process.env.HTTPS_PROXY;
  const browser = await chromium.launch(proxy ? { proxy: { server: proxy } } : {}), tab = await browser.newPage(); await tab.route(site, r => r.fulfill({ contentType: 'text/html', body: '<body></body>' })); await tab.goto(site);
  for (const id of Object.keys(items)) {
    const said = await tab.evaluate(id => new Promise(done => {
      const from = 'https://www.youtube-nocookie.com', f = document.createElement('iframe'); f.allow = 'autoplay'; f.referrerPolicy = 'strict-origin-when-cross-origin'; f.width = 400; f.height = 230;
      f.src = `${from}/embed/${id.length > 11 ? `videoseries?list=${id}&` : `${id}?`}autoplay=1&mute=1&enablejsapi=1&origin=${location.origin}`; document.body.replaceChildren(f);
      const end = v => { clearInterval(call); clearTimeout(late); removeEventListener('message', hear); done(v); }, hear = e => { if (e.source !== f.contentWindow || typeof e.data !== 'string') return; const d = JSON.parse(e.data); if (d.event === 'onError') end(`error ${d.info?.errorCode ?? d.info}`); else if (d.info?.playerState === 1 || d.info?.currentTime > 0) end(''); };
      addEventListener('message', hear); const call = setInterval(() => f.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), from), 400), late = setTimeout(() => end('no arrancó en 25 s'), 25_000);
    }), id);
    if (said.startsWith('error')) { lost.push(`${id} ${said}, no se deja ver aquí`); delete items[id]; } else if (said) unsure.push(`${id} ${said}`);
  }
  await browser.close();
}
// Si no hubo respuesta se conserva lo anterior, con su fecha vieja. Lo que YouTube niega se quita.
for (const u of unsure) { const id = u.split(' ')[0]; if (old.items[id] && !items[id]) items[id] = old.items[id]; }
console.log(`${ids.length} revisados, ${ids.length - lost.length - unsure.length} bien, ${lost.length} caídos, ${unsure.length} sin respuesta`);
for (const l of lost) console.log('CAÍDO', l, '·', channels.filter(c => c.shows.some(s => (s.yt ?? s.list) === l.split(' ')[0])).map(c => `${c.n} ${c.name}`).join(', '));
for (const u of unsure) console.log('SIN RESPUESTA', u);
if (process.argv.includes('--escribir')) await writeFile(OUT, JSON.stringify({ source: 'https://www.youtube.com/oembed', items }, null, 1) + '\n');
process.exitCode = lost.length ? 1 : unsure.length ? 2 : 0;
