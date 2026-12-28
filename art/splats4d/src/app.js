// SPDX-License-Identifier: AGPL-3.0-or-later
import { LOOP_SECONDS, PALETTES, recipe, sound, start } from './piece.js';
const $ = id => document.getElementById(id), root = $('stage'), q = new URLSearchParams(location.search), inline = $('data'), fixed = $('recipe') && JSON.parse($('recipe').textContent);
const REGIONS = { peninsula: 'Península y Livingston', ross: 'Mar de Ross', weddell: 'Mar de Weddell', cap: 'Todo el casquete' }, cache = {};
const get = async region => cache[region] ??= inline ? JSON.parse(inline.textContent) : await fetch(`data/${region}.json`).then(r => { if (!r.ok) throw new Error(); return r.json(); });
const say = t => { $('note').textContent = t; };
const save = (blob, name) => { const u = URL.createObjectURL(blob), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 9000); };
(async () => {
  let r = recipe({ ...Object.fromEntries(q), ...fixed }), data;
  try { data = await get(r.region); } catch { say('No se pudieron cargar los datos de la región.'); return; }
  let piece; try { piece = start(root, data, r, { aspect: q.get('aspect') ?? '', manual: q.has('manual'), t: Number(q.get('t')) || 0, mode: q.get('camera') ?? undefined, size: q.get('size')?.split('x').map(Number) }); } catch { say('Esta obra necesita WebGL2.'); return; }
  window.olea = piece; const label = () => { const s = piece.state.recipe; $('title').textContent = `${data.name}`; $('sub').textContent = `${PALETTES[s.palette].name} · ${s.edition_id} · semilla ${s.seed}`; $('sources').textContent = data.sources.map(x => `${x.layer}: ${x.source}, ${x.time}`).join('. ') + `. Relieve exagerado ${data.vertical_exaggeration} veces.`; };
  const fill = (id, list, value) => { const e = $(id); if (!e) return; for (const [v, t] of Object.entries(list)) e.add(new Option(t, v, v === value, v === value)); };
  fill('region', REGIONS, r.region); fill('palette', Object.fromEntries(Object.entries(PALETTES).map(([k, v]) => [k, v.name])), r.palette); fill('aspect', { '': 'Pantalla completa', '9:16': 'Vertical 9:16', '1:1': 'Cuadrado 1:1', '16:9': 'Horizontal 16:9' }, piece.state.ratio); fill('camera', { exhibition: 'Exhibición', orbit: 'Órbita', still: 'Quieta' }, piece.state.mode);
  for (const k of ['seed', 'anisotropy', 'dissolve_amount', 'splat_count']) if ($(k)) $(k).value = r[k];
  const rebuild = async () => { try { say('Pintando…'); const next = { ...piece.state.recipe, bg_tone: '' }; for (const k of ['region', 'palette', 'seed', 'anisotropy', 'dissolve_amount', 'splat_count']) if ($(k)) next[k] = $(k).value; next.edition_id = `olea-${next.region}-${next.palette}-${next.seed}`; data = await get(next.region); piece.load(data, next); label(); say(''); } catch { say('No se pudieron cargar los datos de la región.'); } };
  if (!fixed) document.querySelectorAll('[data-build]').forEach(e => e.addEventListener('change', rebuild));
  $('aspect')?.addEventListener('change', e => { piece.state.ratio = e.target.value; piece.fit(); }); $('camera')?.addEventListener('change', e => { piece.state.mode = e.target.value; piece.state.az = piece.state.el = 0; piece.state.zoom = 1; });
  $('play').onclick = () => { piece.state.playing = !piece.state.playing; $('play').textContent = piece.state.playing ? 'Pausar' : 'Reproducir'; }; $('play').textContent = piece.state.playing ? 'Pausar' : 'Reproducir';
  let pad = null; $('sound').onclick = () => { if (pad) { pad.stop(); pad = null; } else pad = sound(data.stats); $('sound').setAttribute('aria-pressed', String(!!pad)); };
  addEventListener('keydown', e => { if (e.key.toLowerCase() === 'h' && !/INPUT|SELECT/.test(e.target.tagName)) document.body.classList.toggle('bare'); });
  $('png')?.addEventListener('click', () => { piece.draw(piece.state.t); piece.canvas.toBlob(b => save(b, `${piece.state.recipe.edition_id}.png`)); });
  $('ply')?.addEventListener('click', () => save(new Blob([piece.ply(piece.state.t)]), `${piece.state.recipe.edition_id}.ply`));
  $('webm')?.addEventListener('click', () => {
    const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'].find(t => window.MediaRecorder?.isTypeSupported(t)); if (!type) { say('Este navegador no graba WebM.'); return; }
    const stream = piece.canvas.captureStream(30); if (pad) stream.addTrack(pad.stream.getAudioTracks()[0]); const parts = [], rec = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: 16e6 }); rec.ondataavailable = e => parts.push(e.data);
    rec.onstop = () => { piece.state.held = false; save(new Blob(parts, { type }), `${piece.state.recipe.edition_id}.webm`); say('Vuelta completa grabada.'); }; piece.state.held = true; rec.start(); const t0 = performance.now(); say(`Grabando una vuelta de ${LOOP_SECONDS} segundos…`);
    const step = now => { const t = (now - t0) / 1000 / LOOP_SECONDS; if (t >= 1) { rec.stop(); return; } piece.draw(t); requestAnimationFrame(step); }; requestAnimationFrame(step); });
  label(); say(''); window.oleaReady = true;
})();
