// SPDX-License-Identifier: AGPL-3.0-or-later
// Cámaras de la Antártida dentro del mapa: las que admiten reproducción se abren en 4D; las demás,
// con su enlace. Se ve como un canal de televisión: cada cámara es un canal. También abre una escena descargada del cuaderno de Colab, sin subirla a ningún lado.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { earn } from '../lib/achievements';
import { DATA } from '../lib/living/store';
import { formatTime } from '../lib/living/catalog';
import { countLabels, sayCounts } from '../lib/detect';
import TvEye from './TvEye';
import TvRadio from './TvRadio';
import { OwnPanorama } from './LapView';
import { MORE_CAMERAS, framed, liveEmbed, type MoreCamera } from '../lib/living/more-cameras';
import { toPolar } from '../lib/polar-smoc-field';
import { ANTARCTICA } from './PassportArt';
import { Camera4D, readScene, type Scene4D } from '../lib/living/camera4d';

interface Row { key: string; name: string; operator: string; status: string; lat: number | null; lon: number | null; page: string; image_time_utc?: string | null; unchanged_since?: string; licence: string; reason?: string; scene_4d?: string; analysis?: { detection?: { vocabulary?: number; counts?: Record<string, number> } } }
const COLAB = 'https://colab.research.google.com/github/juanshuertas/antarctic-maritime-observation-hub/blob/main/notebooks/OLEA_camaras_4D.ipynb';

function Viewer({ scene, english, hold }: { scene: Scene4D; english: boolean; hold: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), at = useRef(0), pose = useRef({ yaw: 0, pitch: 0, push: 0, touched: 0 });
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches), [shown, setShown] = useState(0), [boxes, setBoxes] = useState(() => scene.frames.some(f => f.objects?.length)), [state, setState] = useState<'loading' | 'ok' | 'bad'>('loading');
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
  const seen = scene.frames[shown].objects, some = scene.frames.some(f => f.objects?.length), chosen = useRef(false);
  // Si nadie toca nada, a los nueve segundos el canal muestra solo lo que reconoce.
  useEffect(() => { if (!some || state !== 'ok') return; const id = setTimeout(() => { if (!chosen.current && !pose.current.touched) setBoxes(true); }, 2500); return () => clearTimeout(id); }, [some, state]);
  const minutes = last ? (Date.parse(scene.frames[last].t) - Date.parse(scene.frames[0].t)) / 60_000 : 0, span = minutes ? minutes < 120 ? `${Math.round(minutes)} min` : `${Math.round(minutes / 60)} h` : '';
  return <div className="cam4d">
    <div className="cam4d-stage"><canvas ref={canvas} tabIndex={0} role="img" aria-label={`${scene.name}. ${t('Arrastra para girar unos grados; la rueda acerca.', 'Drag to turn a few degrees; scroll to move closer.')}`} />
      {boxes && seen && <div className="cam4d-boxes"><img src={scene.frames[shown].image} alt="" />{seen.map((o, i) => <i key={i} style={{ left: `${o.box_rel[0] * 100}%`, top: `${o.box_rel[1] * 100}%`, width: `${(o.box_rel[2] - o.box_rel[0]) * 100}%`, height: `${(o.box_rel[3] - o.box_rel[1]) * 100}%` }}>{(o.box_rel[2] - o.box_rel[0] > .07 || seen.length < 6) && <span>{o.label} {Math.round(o.score * 100)} %</span>}</i>)}</div>}
      {state !== 'ok' && <p role="status">{state === 'bad' ? t('No se pudo abrir la escena en este equipo.', 'The scene could not be opened on this device.') : t('Abriendo la escena…', 'Opening the scene…')}</p>}</div>
    <div className="cam4d-time"><button type="button" onClick={() => { chosen.current = true; hold(); setPlaying(!playing); }}>{playing ? t('Pausar', 'Pause') : t('Reproducir', 'Play')}</button>
      {last > 0 && <input type="range" min="0" max={last} step="1" value={shown} aria-label={t('Hora de la foto', 'Time of the picture')} aria-valuetext={formatTime(scene.frames[shown].t)} onChange={e => { chosen.current = true; setPlaying(false); at.current = Number(e.target.value); }} />}
      <strong>{formatTime(scene.frames[shown].t)}</strong>
      {seen && <button type="button" aria-pressed={boxes} onClick={() => { chosen.current = true; hold(); setBoxes(!boxes); if (!boxes) setPlaying(false); }}>{t('Qué reconoce', 'What it recognises')}</button>}</div>
    {boxes && seen && <p>{seen.length ? `${countLabels(seen).join(', ')}. ` : t('No reconoce nada en esta foto. ', 'It recognises nothing in this picture. ')}{t('Es un conteo automático sin confirmar: un animal tapado por otro no se cuenta. Nunca busca personas.', 'An automatic, unconfirmed count: hidden animals are missed. It never looks for people.')}</p>}
    <p>{t(`${scene.frames.length} ${last ? 'fotos reales' : 'foto real'}${span ? ` en ${span}` : ''}.`, `${scene.frames.length} real picture${last ? 's' : ''}${span ? ` over ${span}` : ''}.`)} {t('El relieve lo estima un modelo a partir de cada foto: no tiene escala en metros y lo que la cámara no ve queda vacío. La hora es la de consulta a la cámara.', 'A model estimates the relief from each picture: it has no scale in metres, and what the camera cannot see stays empty. Times are when the camera was queried.')}</p>
    <p className="living-source">{scene.credit} · {scene.licence} · {scene.depth_model}{scene.page && <> · <a href={scene.page} target="_blank" rel="noreferrer">{t('Cámara del operador', 'Operator’s camera')}</a></>}</p>
  </div>;
}

interface Channel { id: string; name: string; operator: string; note: string; page: string; at?: [number, number]; scene?: Scene4D; tube?: string; off?: boolean; seen?: string }
const TOUR = 22;
/** Dónde queda, sobre el contorno de la Antártida. El 0° va arriba. */
const Spot = ({ at }: { at: [number, number] }) => { const [x, y] = toPolar(at[0], at[1]), k = 46 / 2_700_000, far = Math.hypot(x, y) * k > 48, f = far ? 48 / (Math.hypot(x, y) * k) : 1; return <svg viewBox="-52 -52 104 104" aria-hidden="true"><path d={ANTARCTICA} fill="currentColor" opacity=".55" /><circle cx={x * k * f} cy={-y * k * f} r="4" fill="#ffc30c" /><circle cx={x * k * f} cy={-y * k * f} r="8" fill="none" stroke="#ffc30c" strokeWidth="1.4" /></svg>; };
interface Air { station: string; latitude: number; longitude: number; temperatureC: number; windKts: number; validAt: string }

export default function LivingCameras({ first, english, close, show }: { first?: string; english: boolean; close: () => void; show: (lon: number, lat: number) => void }) {
  const t = useCallback((es: string, en: string) => (english ? en : es), [english]);
  const [rows, setRows] = useState<Row[] | null>(null), [scenes, setScenes] = useState<Record<string, Scene4D>>({}), [own, setOwn] = useState<Scene4D | null>(null), [problem, setProblem] = useState(''), [at, setAt] = useState(first ?? ''), [tour, setTour] = useState(!first && !window.matchMedia('(prefers-reduced-motion: reduce)').matches), [now, setNow] = useState(() => new Date()), [air, setAir] = useState<Air[]>([]), [radio, setRadio] = useState(false), [playing, setPlaying] = useState<string | null>(null), [photo, setPhoto] = useState<Blob | string | null>(null), radioTab = useRef<HTMLButtonElement>(null), guide = useRef<HTMLDivElement>(null), picture = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let gone = false; const folder = `${DATA}live/ocean/`;
    fetch(`${DATA}live/weather.json`).then(r => r.ok ? r.json() : null).then(d => { if (!gone && d) setAir(d.points); }).catch(() => {});
    fetch(folder + 'cameras.json', { cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(); return r.json(); }).then(async d => {
      const list = d.cameras as Row[], found = await Promise.all(list.filter(c => c.scene_4d).map(async c => { const base = `${folder}4d/${encodeURIComponent(c.key)}/`; try { const r = await fetch(base + 'scene.json', { cache: 'no-cache' }); return r.ok ? [c.key, readScene(await r.json(), base)] as const : null; } catch { return null; } }));
      if (gone) return; setScenes(Object.fromEntries(found.filter(f => !!f))); setRows(list);
    }).catch(() => { if (!gone) { setRows([]); setProblem(t('Las cámaras no responden ahora.', 'The cameras are not responding now.')); } });
    const clock = setInterval(() => setNow(new Date()), 15_000); return () => { gone = true; clearInterval(clock); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const channels = useMemo<Channel[]>(() => {
    const from = (rows ?? []).map(c => ({ id: c.key, name: c.name, operator: c.operator, page: c.page, scene: scenes[c.key], off: c.status !== 'live', seen: c.analysis?.detection?.vocabulary ? sayCounts(Object.entries(c.analysis.detection.counts ?? {})).join(', ') : undefined, ...(c.lat !== null && c.lon !== null ? { at: [c.lon, c.lat] as [number, number] } : {}), note: c.status !== 'live' ? t('Fuera de servicio', 'Offline') : scenes[c.key] ? t('En 4D', 'In 4D') : c.unchanged_since ? `${t('Misma imagen desde', 'Same picture since')} ${formatTime(c.unchanged_since)}` : t('Imagen del operador', 'Operator’s picture') }));
    const rank = (c: Channel) => c.scene ? 0 : c.off ? 4 : framed(c.page) ? /panomax/.test(c.page) ? 1 : 2 : c.tube ? 2 : 3;
    return [...(own ? [{ id: 'mia', name: own.name, operator: own.operator ?? '', note: t('Tu escena', 'Your scene'), page: own.page ?? '', scene: own }] : []), ...from, ...MORE_CAMERAS.map((m: MoreCamera) => ({ id: m.name, name: m.name, operator: m.operator, note: english ? m.en : m.es, page: m.url, tube: m.channel, at: m.at }))].sort((a, b) => rank(a) - rank(b));
  }, [rows, scenes, own, english, t]);
  const index = Math.max(0, channels.findIndex(c => c.id === at)), on = rows ? channels[index] : undefined, stop = useCallback(() => setTour(false), []);
  const tune = useCallback((id: string) => { setTour(false); setAt(id); }, []), step = useCallback((d: number) => { if (channels.length) tune(channels[(index + d + channels.length) % channels.length].id); }, [channels, index, tune]);
  // El recorrido solo pasa por los canales que se ven aquí mismo.
  useEffect(() => { if (!tour || !rows) return; const id = setTimeout(() => { const list = channels.filter(c => c.scene || !c.off && /panomax/.test(c.page) && framed(c.page)); if (list.length) setAt(list[(list.findIndex(c => c.id === on?.id) + 1) % list.length].id); }, TOUR * 1000); return () => clearTimeout(id); }, [tour, rows, channels, on?.id]);
  useEffect(() => { const list = guide.current, el = list?.querySelector<HTMLElement>('[aria-current]'); if (list && el) list.scrollTo({ left: el.offsetLeft - list.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' }); }, [on?.id, rows]);
  useEffect(() => { if (!on?.id) return; const id = setTimeout(() => earn('canales', on.id), 4000); return () => clearTimeout(id); }, [on?.id]);
  const local = async (file?: File) => { if (!file) return; try { if (file.size > 300e6) throw new Error(); setOwn(readScene(JSON.parse(await file.text()), null)); tune('mia'); setProblem(''); } catch { setProblem(t('Ese archivo no es una escena .olea4d.json del cuaderno.', 'That file is not an .olea4d.json scene from the notebook.')); } };
  const near = on?.at && air.map(a => ({ a, d: Math.hypot(...toPolar(a.longitude, a.latitude).map((v, i) => v - toPolar(on.at![0], on.at![1])[i]) as [number, number]) / 1000 })).sort((p, q) => p.d - q.d)[0], sun = on?.at && on.at[1] > -89 ? new Date(now.getTime() + on.at[0] * 240_000) : undefined;
  return <div className="living-data tv tv-on" role="dialog" aria-modal="true" aria-label={t('OLEA TV, cámaras de la Antártida', 'OLEA TV, Antarctic cameras')} onKeyDown={e => { if (e.key === 'Escape') close(); if (e.key === 'PageDown') step(1); if (e.key === 'PageUp') step(-1); }}>
    <div className="tv-screen" ref={picture}>{!rows ? <p role="status" className="tv-wait">{t('Buscando señal…', 'Looking for signal…')}</p> : !on ? null : on.scene ? <Viewer key={on.id + on.scene.frames[0].t} scene={on.scene} english={english} hold={stop} /> : on.tube ? <iframe key={on.id} title={on.name} src={liveEmbed(on.tube)} allow="fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />
      : !on.off && framed(on.page) ? <iframe key={on.id} title={`${on.name}, ${on.operator}`} src={on.page} sandbox="allow-scripts allow-same-origin allow-popups" allow="fullscreen" referrerPolicy="strict-origin-when-cross-origin" />
      : <div className="tv-card">{on.at && <Spot at={on.at} />}<div><h3>{on.name}</h3><p>{on.off ? t('Esta cámara está apagada por ahora.', 'This camera is off for now.') : t('Su dueño no permite mostrarla fuera de su página. Se abre en otra pestaña.', 'Its owner does not allow showing it elsewhere. It opens in a new tab.')}</p><a className="tv-go" href={on.page} target="_blank" rel="noreferrer">{t('Ver la cámara', 'See the camera')}</a></div></div>}</div>
    <header><h2><i aria-hidden="true" />OLEA TV</h2><button type="button" aria-pressed={tour} onClick={() => setTour(!tour)}>{t('Recorrido', 'Tour')}</button><button ref={radioTab} type="button" className="radio-tab" aria-pressed={radio} data-on={playing ? '' : undefined} onClick={() => setRadio(!radio)}>{playing && <i aria-hidden="true" />}Radio{playing && !radio && <span> · {playing}</span>}</button>
      <details className="tv-more"><summary>{t('Más', 'More')}</summary><div><label className="cam-file">{t('Abrir mi escena 4D', 'Open my 4D scene')}<input type="file" accept=".json,application/json" onChange={e => { void local(e.target.files?.[0]); e.target.value = ''; }} /></label><label className="cam-file">{t('Reconocer mi foto 360', 'Recognise my 360 picture')}<input type="file" accept="image/*" onChange={e => { const f = e.target.files?.[0]; if (f) { setTour(false); setPhoto(f); e.target.closest('details')!.open = false; } e.target.value = ''; }} /></label><form onSubmit={e => { e.preventDefault(); const u = String(new FormData(e.currentTarget).get('u') ?? '').trim(); if (/^https:\/\//.test(u)) { setTour(false); setPhoto(u); e.currentTarget.closest('details')!.open = false; } }}><input name="u" type="url" pattern="https://.*" required placeholder="https://…" aria-label={t('Enlace a una foto 360 que tengas permiso de usar', 'Link to a 360 picture you may use')} /><button type="submit">{t('Leer', 'Read')}</button></form><a href={COLAB} target="_blank" rel="noreferrer">{t('Crear una en Colab', 'Make one in Colab')}</a>
        <p>{t('OLEA cuenta sola lo que hay en las cámaras de usap.gov y de la División Antártica Australiana. En las demás, incluidas las de 360°, «Reconocer lo que veo» mira tu propia pestaña: el modelo corre en tu equipo y la imagen no se guarda ni se envía. Busca pingüinos, focas, ballenas, aves, témpanos, barcos, botes, aviones, helicópteros, vehículos, edificios, contenedores, tanques, muelles, montañas, colinas, rocas, antenas, grúas y banderas. Nunca personas. Se equivoca: son candidatos sin confirmar. Los barcos navegan por todo el mundo y no siempre muestran la Antártida.', 'OLEA counts what appears on usap.gov and Australian Antarctic Division cameras on its own. For the rest, 360° included, “Recognise what I see” looks at your own tab: the model runs on your device and the picture is neither stored nor sent. It looks for wildlife, ice, vessels, aircraft, vehicles, buildings, mountains, rocks, antennas and more. Never people. It makes mistakes: these are unconfirmed candidates. Ships sail worldwide and may not show Antarctica.')}</p></div></details>
      <button type="button" autoFocus onClick={close}>{t('Cerrar', 'Close')}</button></header>
    {problem && <p role="alert" className="tv-alert">{problem}</p>}
    {on && <div className="tv-low"><b>{index + 1}</b><div><h3>{on.name}</h3><p>{on.operator}{!on.scene && <> · <a href={on.page} target="_blank" rel="noreferrer">{t('Su página', 'Their page')}</a></>}</p>{!on.scene && on.seen !== undefined && !on.off && <p>{on.seen ? `${t('En su última imagen', 'In its latest picture')}: ${on.seen}` : t('En su última imagen no reconoce nada', 'It recognises nothing in its latest picture')}</p>}{/panomax/.test(on.page) && <p>{t('360°: espera la vuelta entera y luego la lee. Si no gira sola, arrástrala despacio.', '360°: it waits for the whole lap, then reads it. If it does not turn by itself, drag it slowly.')}</p>}<TvEye screen={picture} channel={on.id} english={english} hold={stop} round={/panomax/.test(on.page)} /></div>
      <dl>{sun && <div><dt>{t('Hora solar', 'Solar time')}</dt><dd>{sun.toISOString().slice(11, 16)}</dd></div>}{near && near.d < 400 && <div><dt>{near.a.station}</dt><dd>{Math.round(near.a.temperatureC)} °C</dd></div>}{near && near.d < 400 && <div><dt>{t('Viento', 'Wind')}</dt><dd>{Math.round(near.a.windKts * 1.852)} km/h</dd></div>}</dl>
      {on.at && <button type="button" onClick={() => show(on.at![0], on.at![1])}>{t('En el mapa', 'On the map')}</button>}</div>}
    <div className="tv-dial"><button type="button" onClick={() => step(-1)} aria-label={t('Canal anterior', 'Previous channel')}>‹</button><div ref={guide} className="tv-guide" role="group" aria-label={t('Guía de canales', 'Channel guide')}>{rows && channels.map((c, i) => <button key={c.id} type="button" aria-current={c.id === on?.id || undefined} onClick={() => tune(c.id)} data-off={c.off || undefined}>
      {c.scene ? <img src={c.scene.frames[c.scene.frames.length - 1].image} alt="" loading="lazy" /> : c.at ? <Spot at={c.at} /> : <svg viewBox="-52 -30 104 60" aria-hidden="true"><path d={c.tube ? 'M-12-16L18 0L-12 16Z' : 'M-34 4H34L24 18H-24ZM-14 4V-10H12V4M0-10V-20'} fill="currentColor" opacity=".7" stroke="currentColor" strokeWidth="2" /></svg>}<b>{i + 1}</b><span>{c.name}<small>{c.note}</small></span></button>)}</div><button type="button" onClick={() => step(1)} aria-label={t('Canal siguiente', 'Next channel')}>›</button></div>
    {photo && <OwnPanorama from={photo} english={english} close={() => setPhoto(null)} />}
    <TvRadio open={radio} english={english} close={() => { setRadio(false); radioTab.current?.focus(); }} tell={setPlaying} />
  </div>;
}
