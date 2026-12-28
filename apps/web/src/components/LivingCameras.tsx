// SPDX-License-Identifier: AGPL-3.0-or-later
// Cámaras de la Antártida dentro del mapa: las que admiten reproducción se abren en 4D; las demás,
// con su enlace. También abre una escena descargada del cuaderno de Colab, sin subirla a ningún lado.
import { useEffect, useRef, useState } from 'react';
import { DATA } from '../lib/living/store';
import { formatTime } from '../lib/living/catalog';
import { countLabels } from '../lib/detect';
import { MORE_CAMERAS, liveEmbed, type MoreCamera } from '../lib/living/more-cameras';
import { Camera4D, readScene, type Scene4D } from '../lib/living/camera4d';

interface Row { key: string; name: string; operator: string; status: string; lat: number | null; lon: number | null; page: string; image_time_utc?: string | null; unchanged_since?: string; licence: string; reason?: string; scene_4d?: string }
const COLAB = 'https://colab.research.google.com/github/juanshuertas/antarctic-maritime-observation-hub/blob/main/notebooks/OLEA_camaras_4D.ipynb';

function Viewer({ scene, english }: { scene: Scene4D; english: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), at = useRef(0), pose = useRef({ yaw: 0, pitch: 0, push: 0, touched: 0 });
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches), [shown, setShown] = useState(0), [boxes, setBoxes] = useState(false), [state, setState] = useState<'loading' | 'ok' | 'bad'>('loading');
  const run = useRef(playing); run.current = playing;
  const last = scene.frames.length - 1, t = (es: string, en: string) => (english ? en : es);
  useEffect(() => {
    const el = canvas.current!; let engine: Camera4D, frame = 0, before = performance.now(), slow = 0;
    try { engine = new Camera4D(el, scene, window.innerWidth < 768 ? 384 : 560, () => setState('ok'), () => setState(s => s === 'ok' ? s : 'bad')); } catch { setState('bad'); return; }
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop); const ms = Math.max(0, Math.min(100, now - before)); before = now; if (document.hidden) return;
      const p = pose.current;
      if (run.current) {
        if (last) { at.current += ms / 1600; if (at.current > last + .9) at.current = 0; }
        if (now - p.touched > 2500) { slow += ms; p.yaw += (5 * Math.sin(slow / 4200) - p.yaw) * .03; p.pitch += (2.4 * Math.sin(slow / 6100) - p.pitch) * .03; }
      }
      engine.draw(at.current, p.yaw, p.pitch, p.push); const i = Math.min(last, Math.floor(at.current)); setShown(i);
    };
    frame = requestAnimationFrame(loop);
    let from: [number, number] | null = null;
    const down = (e: PointerEvent) => { from = [e.clientX, e.clientY]; el.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => { if (!from) return; const p = pose.current; p.yaw = Math.max(-12, Math.min(12, p.yaw - (e.clientX - from[0]) * .06)); p.pitch = Math.max(-7, Math.min(9, p.pitch + (e.clientY - from[1]) * .05)); p.touched = performance.now(); from = [e.clientX, e.clientY]; };
    const up = () => { from = null; };
    const wheel = (e: WheelEvent) => { e.preventDefault(); const p = pose.current; p.push = Math.max(0, Math.min(1, p.push - e.deltaY * .001)); p.touched = performance.now(); };
    const key = (e: KeyboardEvent) => { const p = pose.current, k: Record<string, () => void> = { ArrowLeft: () => { p.yaw = Math.max(-12, p.yaw - 2); }, ArrowRight: () => { p.yaw = Math.min(12, p.yaw + 2); }, ArrowUp: () => { p.pitch = Math.min(9, p.pitch + 1); }, ArrowDown: () => { p.pitch = Math.max(-7, p.pitch - 1); } }; if (k[e.key]) { k[e.key](); p.touched = performance.now(); e.preventDefault(); } };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('wheel', wheel, { passive: false }); el.addEventListener('keydown', key);
    return () => { cancelAnimationFrame(frame); engine.dispose(); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('wheel', wheel); el.removeEventListener('keydown', key); };
  }, [scene, last]);
  const seen = scene.frames[shown].objects;
  const minutes = last ? (Date.parse(scene.frames[last].t) - Date.parse(scene.frames[0].t)) / 60_000 : 0, span = minutes ? minutes < 120 ? `${Math.round(minutes)} min` : `${Math.round(minutes / 60)} h` : '';
  return <div className="cam4d">
    <div className="cam4d-stage"><canvas ref={canvas} tabIndex={0} role="img" aria-label={`${scene.name}. ${t('Arrastra para girar unos grados; la rueda acerca.', 'Drag to turn a few degrees; scroll to move closer.')}`} />
      {boxes && seen && <div className="cam4d-boxes"><img src={scene.frames[shown].image} alt="" />{seen.map((o, i) => <i key={i} style={{ left: `${o.box_rel[0] * 100}%`, top: `${o.box_rel[1] * 100}%`, width: `${(o.box_rel[2] - o.box_rel[0]) * 100}%`, height: `${(o.box_rel[3] - o.box_rel[1]) * 100}%` }}>{(o.box_rel[2] - o.box_rel[0] > .07 || seen.length < 6) && <span>{o.label} {Math.round(o.score * 100)} %</span>}</i>)}</div>}
      {state !== 'ok' && <p role="status">{state === 'bad' ? t('No se pudo abrir la escena en este equipo.', 'The scene could not be opened on this device.') : t('Abriendo la escena…', 'Opening the scene…')}</p>}</div>
    <div className="cam4d-time"><button type="button" onClick={() => setPlaying(!playing)}>{playing ? t('Pausar', 'Pause') : t('Reproducir', 'Play')}</button>
      {last > 0 && <input type="range" min="0" max={last} step="1" value={shown} aria-label={t('Hora de la foto', 'Time of the picture')} aria-valuetext={formatTime(scene.frames[shown].t)} onChange={e => { setPlaying(false); at.current = Number(e.target.value); }} />}
      <strong>{formatTime(scene.frames[shown].t)}</strong>
      {seen && <button type="button" aria-pressed={boxes} onClick={() => { setBoxes(!boxes); if (!boxes) setPlaying(false); }}>{t('Qué reconoce', 'What it recognises')}</button>}</div>
    {boxes && seen && <p>{seen.length ? `${countLabels(seen).join(', ')}. ` : t('No reconoce nada en esta foto. ', 'It recognises nothing in this picture. ')}{t('Es un conteo automático sin confirmar: un animal tapado por otro no se cuenta. Nunca busca personas.', 'An automatic, unconfirmed count: hidden animals are missed. It never looks for people.')}</p>}
    <p>{t(`${scene.frames.length} ${last ? 'fotos reales' : 'foto real'}${span ? ` en ${span}` : ''}.`, `${scene.frames.length} real picture${last ? 's' : ''}${span ? ` over ${span}` : ''}.`)} {t('El relieve lo estima un modelo a partir de cada foto: no tiene escala en metros y lo que la cámara no ve queda vacío. La hora es la de consulta a la cámara.', 'A model estimates the relief from each picture: it has no scale in metres, and what the camera cannot see stays empty. Times are when the camera was queried.')}</p>
    <p className="living-source">{scene.credit} · {scene.licence} · {scene.depth_model}{scene.page && <> · <a href={scene.page} target="_blank" rel="noreferrer">{t('Cámara del operador', 'Operator’s camera')}</a></>}</p>
  </div>;
}

export default function LivingCameras({ first, english, close, show }: { first?: string; english: boolean; close: () => void; show: (lon: number, lat: number) => void }) {
  const t = (es: string, en: string) => (english ? en : es);
  const [rows, setRows] = useState<Row[] | null>(null), [scenes, setScenes] = useState<Record<string, Scene4D>>({}), [open, setOpen] = useState<Scene4D | null>(null), [problem, setProblem] = useState(''), [tube, setTube] = useState<MoreCamera | null>(null);
  useEffect(() => {
    let gone = false; const folder = `${DATA}live/ocean/`;
    fetch(folder + 'cameras.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(async d => {
      const list = d.cameras as Row[]; if (gone) return; setRows(list);
      const found = await Promise.all(list.filter(c => c.scene_4d).map(async c => { const base = `${folder}4d/${encodeURIComponent(c.key)}/`; try { const r = await fetch(base + 'scene.json', { cache: 'no-cache' }); return r.ok ? [c.key, readScene(await r.json(), base)] as const : null; } catch { return null; } }));
      if (gone) return; const ready = Object.fromEntries(found.filter(f => !!f)); setScenes(ready);
      setOpen(now => now ?? (first ? ready[first] : undefined) ?? ready.usap_palmer ?? Object.values(ready)[0] ?? null);
    }).catch(() => { if (!gone) { setRows([]); setProblem(t('Las cámaras no responden ahora.', 'The cameras are not responding now.')); } });
    return () => { gone = true; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const local = async (file?: File) => {
    if (!file) return;
    try { if (file.size > 300e6) throw new Error(); setOpen(readScene(JSON.parse(await file.text()), null)); setProblem(''); }
    catch { setProblem(t('Ese archivo no es una escena .olea4d.json del cuaderno.', 'That file is not an .olea4d.json scene from the notebook.')); }
  };
  const live = (rows ?? []).filter(r => r.status === 'live').sort((a, b) => Number(!!b.scene_4d) - Number(!!a.scene_4d)), rest = (rows ?? []).filter(r => r.status !== 'live');
  return <div className="living-data cam-sheet" role="dialog" aria-modal="true" aria-label={t('Cámaras', 'Cameras')} onKeyDown={e => { if (e.key === 'Escape') close(); }}>
    <header><h2>{t('Cámaras de la Antártida', 'Antarctic cameras')}</h2>
      <label className="cam-file">{t('Abrir mi escena 4D', 'Open my 4D scene')}<input type="file" accept=".json,application/json" onChange={e => { void local(e.target.files?.[0]); e.target.value = ''; }} /></label>
      <a href={COLAB} target="_blank" rel="noreferrer">{t('Crear una en Colab', 'Make one in Colab')}</a>
      <button type="button" autoFocus onClick={close}>{t('Volver al mapa', 'Back to the map')}</button></header>
    {problem && <p role="alert" className="living-facts">{problem}</p>}
    <div className="cam-body"><nav aria-label={t('Lista de cámaras', 'List of cameras')}>
      {[...live, ...rest].map(c => <div key={c.key} className="cam-row" aria-current={open?.key === c.key || undefined}>
        <b>{c.name}</b><small>{c.operator} · {c.status !== 'live' ? t('fuera de servicio', 'offline') : c.unchanged_since ? `${t('misma imagen desde', 'same picture since')} ${formatTime(c.unchanged_since)}` : t('activa', 'active')}</small>
        <span>{scenes[c.key] && <button type="button" onClick={() => { setTube(null); setOpen(scenes[c.key]); }}>{t('Ver en 4D', 'See in 4D')}</button>}
          <a href={c.page} target="_blank" rel="noreferrer">{t('Imagen en vivo', 'Live picture')}</a>
          {c.lat !== null && c.lon !== null && <button type="button" onClick={() => show(c.lon!, c.lat!)}>{t('En el mapa', 'On the map')}</button>}</span></div>)}
      {!rows && <p role="status">{t('Consultando…', 'Checking…')}</p>}
      {rows && rows.length > 0 && <p className="living-source">{t('Solo hay 4D donde el operador permite usar la imagen (cámaras de usap.gov). Las australianas solo admiten copias sin alterar: aquí se enlazan. Ninguna se usa para reconocer personas.', '4D only where the operator allows use of the picture (usap.gov cameras). The Australian ones only allow unaltered copies, so they are linked. None is used to recognise people.')}</p>}
      {(['barco', 'base', 'youtube'] as const).map(k => <section key={k}><h3>{k === 'barco' ? t('Barcos polares', 'Polar ships') : k === 'base' ? t('Otras bases', 'Other stations') : 'YouTube'}</h3>{MORE_CAMERAS.filter(m => m.kind === k).map(m => <div key={m.name} className="cam-row" aria-current={tube?.name === m.name || undefined}><b>{m.name}</b><small>{m.operator}. {english ? m.en : m.es}</small><span>{m.channel && <button type="button" onClick={() => setTube(m)}>{t('Ver aquí', 'Watch here')}</button>}<a href={m.url} target="_blank" rel="noreferrer">{t('Abrir la cámara', 'Open the camera')}</a></span></div>)}</section>)}
      <p className="living-source">{t('Los barcos navegan por todo el mundo: su cámara no siempre muestra la Antártida. OLEA solo enlaza estas cámaras.', 'These ships sail worldwide, so the camera may not show Antarctica. OLEA only links to these cameras.')}</p>
    </nav><main>{tube ? <><h3>{tube.name}</h3><div className="cam-tube"><iframe title={tube.name} src={liveEmbed(tube.channel!)} allow="fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" /></div><p>{t('Si el canal no está transmitiendo, YouTube dirá que el video no está disponible.', 'If the channel is not streaming, YouTube will say the video is unavailable.')} <a href={`https://www.youtube.com/channel/${tube.channel}`} target="_blank" rel="noreferrer">{t('Ver el canal', 'See the channel')}</a></p></> : open ? <><h3>{open.name}</h3><Viewer key={open.key + open.frames.length + open.frames[0].t} scene={open} english={english} /></> : rows && <p className="living-facts">{t('Todavía no hay escenas 4D publicadas. Elige una cámara para ver su imagen en vivo.', 'No 4D scenes published yet. Choose a camera to see its live picture.')}</p>}</main></div>
  </div>;
}
