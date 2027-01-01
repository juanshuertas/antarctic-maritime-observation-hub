// SPDX-License-Identifier: AGPL-3.0-or-later
// El ojo de OLEA TV: reconoce lo que se ve en la pantalla, venga de donde venga el canal.
// La persona comparte su propia pestaña, el modelo corre en su equipo y la imagen no se guarda ni se envía.
// En una cámara de 360° espera la vuelta completa: junta las vistas mientras gira y las lee al final, ya quietas.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { countLabels, loadPolarEye, trustNote, type Box } from '../lib/detect';
import { SpinTracker, joinLap, printOf } from '../lib/panorama';
import { LapView, coverPerson, simpleNote, type Lap } from './LapView';

export const canSee = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia && 'chrome' in window && !/Mobi|Android/i.test(navigator.userAgent);
const rest = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms)), TALL = 320, LONGEST = 12 * 60_000, QUIET = 25_000, MEMO = 'olea-tv-vuelta:';
const canvasOf = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
/** Largo de la vuelta en alturas de vista, medido la vez pasada. */
const memo = (id: string) => { try { return Number(localStorage.getItem(MEMO + id)) || 0; } catch { return 0; } };

export default function TvEye({ screen, channel, english, hold, round = false }: { screen: RefObject<HTMLDivElement | null>; channel: string; english: boolean; hold: () => void; round?: boolean }) {
  const t = (es: string, en: string) => (english ? en : es), [on, setOn] = useState(false), [say, setSay] = useState(''), [boxes, setBoxes] = useState<Box[] | null>(null), [area, setArea] = useState<DOMRect | null>(null), [turn, setTurn] = useState<number | null>(null), [lap, setLap] = useState<Lap | null>(null), stream = useRef<MediaStream | null>(null), layer = useRef<HTMLDivElement>(null), now = useRef(channel), early = useRef(false); now.current = channel;
  const stop = useCallback(() => { stream.current?.getTracks().forEach(q => q.stop()); stream.current = null; setOn(false); setBoxes(null); setTurn(null); setSay(''); }, []);
  useEffect(() => stop, [stop]);
  useEffect(() => { setBoxes(null); setLap(null); }, [channel]);
  const place = () => screen.current?.querySelector<HTMLElement>('iframe,canvas,.tv-card') ?? screen.current;

  const watch = async (media: MediaStream, video: HTMLVideoElement) => {
    setSay(t('Preparando el modelo (hasta 200 MB, solo la primera vez)…', 'Preparing the model (up to 200 MB, first time only)…')); const look = await loadPolarEye(p => { if (stream.current === media) setSay(`${t('Bajando el modelo', 'Downloading the model')} ${p} %`); }); if (stream.current !== media) return; setSay(t('Mirando…', 'Looking…'));
    while (stream.current === media) {
      const el = place(); if (!el) break; const r = el.getBoundingClientRect(), id = now.current;
      // Se esconden las cajas un instante para no leer nuestras propias marcas.
      if (layer.current) layer.current.style.visibility = 'hidden'; await rest(350); const k = video.videoWidth / window.innerWidth, f = Math.min(1, 1600 / (r.width * k)), c = canvasOf(r.width * k * f, r.height * k * f); c.getContext('2d')!.drawImage(video, r.left * k, r.top * k, r.width * k, r.height * k, 0, 0, c.width, c.height); if (layer.current) layer.current.style.visibility = '';
      const found = await look(c, { closed: false }); if (stream.current !== media) break; if (now.current === id) { setArea(r); setBoxes(found); setSay(found.length ? countLabels(found).join(', ') : t('Nada que conozca en este cuadro', 'Nothing it knows in this frame') + (look.small ? '.' + simpleNote(english) : '')); } await rest(1200);
    }
  };

  const goRound = async (media: MediaStream, video: HTMLVideoElement) => {
    // El modelo baja mientras la cámara gira; así no se pierde la vuelta.
    let model = ''; const loading = loadPolarEye(p => { model = p < 100 ? ` · ${t('modelo', 'model')} ${p} %` : ''; }); loading.catch(() => {}); early.current = false;
    const id = now.current, el = place(); if (!el) return stop(); const all = el.getBoundingClientRect(), /* sin las barras de botones de la página */ r = new DOMRect(all.left, all.top + all.height * .09, all.width, all.height * .77), k = video.videoWidth / window.innerWidth, crop: [number, number, number, number] = [r.left * k, r.top * k, r.width * k, r.height * k], wide = r.width / r.height, sw = TALL * wide, part = Math.min(1, 1.2 / wide), small = canvasOf(480, 480 / wide), sg = small.getContext('2d', { willReadFrequently: true })!;
    const shot = canvasOf(crop[2], crop[3]), lens = shot.getContext('2d')!, strip = canvasOf(Math.min(16_000, sw * 18), TALL), pen = strip.getContext('2d')!, zero = strip.width / 2, tracker = new SpinTracker(), size = Math.min(1, 960 / (crop[2] * part), 960 / crop[3]), whole = Math.min(1, 1600 / crop[2]); let keys: { at: number; width: number; image: HTMLCanvasElement }[] = [], resets = 0, before = 0;
    const cut = (at: number) => { const c = canvasOf(crop[2] * part * size, crop[3] * size); c.getContext('2d')!.drawImage(shot, crop[2] * (1 - part) / 2, 0, crop[2] * part, crop[3], 0, 0, c.width, c.height); keys.push({ at, width: part, image: c }); };
    const ends = [0, 1].map(() => ({ at: 0, image: canvasOf(crop[2] * whole, crop[3] * whole) })), end = (i: number, at: number) => { ends[i].at = at; ends[i].image.getContext('2d')!.drawImage(shot, 0, 0, ends[i].image.width, ends[i].image.height); };
    const fresh = () => { keys = []; pen.clearRect(0, 0, strip.width, TALL); before = 0; cut(0); end(0, 0); end(1, 0); }, known = memo(id), began = performance.now(); let quiet = began, shown = -1;
    let how: 'vuelta' | 'rebote' | 'tope' = 'tope';
    while (stream.current === media) {
      if (now.current !== id) { stop(); setSay(t('Cambiaste de canal. Empieza otra vuelta cuando quieras.', 'You changed channel. Start another lap when you like.')); return; }
      const start = performance.now(); /* Un solo cuadro para medir y para pegar: el video no espera. */ lens.drawImage(video, ...crop, 0, 0, shot.width, shot.height); sg.drawImage(shot, 0, 0, small.width, small.height); const s = tracker.add(printOf(sg.getImageData(0, 0, small.width, small.height).data, small.width, small.height)); if (!keys.length || tracker.resets !== resets) { resets = tracker.resets; fresh(); }
      if (s.moved) quiet = start; if (Math.abs(s.at - before) * sw > 5) { const d = (s.at - before) * sw, w = Math.abs(d), x0 = crop[2] / 2, u = crop[2] / sw; pen.drawImage(shot, d > 0 ? x0 - w * u : x0, 0, w * u, crop[3], zero + Math.min(before, s.at) * sw - .5, 0, w + 1, TALL); before = s.at;
        const last = Math.max(...keys.map(q => q.at)), first = Math.min(...keys.map(q => q.at)); if (s.at >= last + part * .7 || s.at <= first - part * .7) cut(s.at); if (s.at >= ends[1].at + .03) end(1, s.at); if (s.at <= ends[0].at - .03) end(0, s.at); }
      if (s.state === 'vuelta' || s.state === 'rebote') { how = s.state; break; } if (early.current || start - began > LONGEST || start - quiet > QUIET) break;
      const tall = (tracker.high - tracker.low) * wide, go = Math.min(97, Math.round(tall / (known || 6.5) * 100)); if (go !== shown) { shown = go; setTurn(go); } const calm = start - quiet > 4000;
      setSay(`${calm ? t('La vista está quieta. Arrástrala despacio, siempre al mismo lado.', 'The view is still. Drag it slowly, always the same way.') : s.state === 'perdida' ? t('Más despacio, por favor', 'Slower, please') : known ? t(`Va por ${go} % de la vuelta`, `${go} % of the lap`) : t(`Va por cerca del ${go} % de la vuelta`, `About ${go} % of the lap`)}${go < 60 && start - began > 15_000 ? t('. Si la arrastras, va más rápido', '. Drag it to go faster') : ''}${model}`);
      await rest(Math.max(20, 110 - (performance.now() - start)));
    }
    if (stream.current !== media) return;
    // Ya hay imagen de todo: se deja de mirar la pestaña y se lee con calma.
    media.getTracks().forEach(q => q.stop()); video.srcObject = null; const closed = how === 'vuelta', full = tracker.full, back = tracker.at < 0, from = closed ? back ? tracker.at : tracker.at - full : tracker.low - .5, span = closed ? full : tracker.high - tracker.low + 1; if (closed) try { localStorage.setItem(MEMO + id, (full * wide).toFixed(3)); } catch { /* sin memoria */ }
    if (!closed) for (const i of [0, 1]) { const e = ends[i].image, x = zero + (ends[i].at - (i ? 0 : .5)) * sw; pen.drawImage(e, i ? e.width / 2 : 0, 0, e.width / 2, e.height, x, 0, sw / 2, TALL); }
    const out = canvasOf(span * sw, TALL), g = out.getContext('2d')!; g.drawImage(strip, zero + from * sw, 0, span * sw, TALL, 0, 0, out.width, TALL);
    const views = closed ? keys.filter(q => q.at > from - .01 && q.at < from + full - .01) : [...keys, ...ends.map(e => ({ at: e.at, width: 1, image: e.image }))], read: { at: number; width: number; boxes: Box[] }[] = [], people: [number, Box, number][] = []; setTurn(100); setSay(t('Vuelta completa. Preparando el modelo…', 'Lap complete. Preparing the model…')); const wait = setInterval(() => { if (model && stream.current === media) setSay(`${t('Vuelta lista', 'Lap ready')}${model}`); }, 500);
    let look; try { look = await loading; } finally { clearInterval(wait); }
    for (const [i, v] of views.entries()) { if (stream.current !== media) return; setSay(`${t('Leyendo la vista', 'Reading view')} ${i + 1} ${t('de', 'of')} ${views.length}`); setTurn(Math.round(i / views.length * 100)); read.push({ at: v.at, width: v.width, boxes: await look(v.image, { closed: false, cover: b => people.push([v.at, b, v.width]) }) }); }
    if (stream.current !== media) return; for (const [at, b, w] of people) { let x = (at - w / 2 + b.x * w - from) / span; if (closed) x = ((x % 1) + 1) % 1; const wpx = b.w * w * sw, h = b.h * TALL; for (const q of x * out.width + wpx > out.width ? [x, x - 1] : [x]) coverPerson(g, Math.max(0, q * out.width), b.y * TALL, wpx, h); }
    const found = joinLap(read, from, span, closed); stop(); if (now.current !== id) return; setArea(r); setLap({ image: out.toDataURL('image/jpeg', .85), ratio: out.width / TALL, boxes: found, title: closed ? t('La vuelta entera', 'The whole lap') : t('Lo que alcanzó a mostrar', 'What it managed to show'), note: (closed ? t('Candidatos sin confirmar. Nada se guardó ni se envió.', 'Unconfirmed candidates. Nothing was stored or sent.') : how === 'rebote' ? t('Esta cámara no da la vuelta: va y vuelve. Candidatos sin confirmar.', 'This camera does not go all the way round: it swings back. Unconfirmed candidates.') : t('No llegó a dar la vuelta. Candidatos sin confirmar.', 'It did not complete the lap. Unconfirmed candidates.')) + (look.small ? simpleNote(english) : trustNote(found.map(b => b.label), english)) });
  };

  const start = async () => {
    hold(); setLap(null); let media: MediaStream;
    try { media = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: round ? 15 : 5, cursor: 'never' }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' } as DisplayMediaStreamOptions); } catch { setSay(t('Sin permiso para mirar esta pestaña.', 'No permission to look at this tab.')); return; }
    stream.current = media; setOn(true); media.getVideoTracks()[0].addEventListener('ended', stop);
    const video = document.createElement('video'); video.srcObject = media; video.muted = true; await video.play().catch(() => {});
    if ((media.getVideoTracks()[0].getSettings() as { displaySurface?: string }).displaySurface !== 'browser') { stop(); setSay(t('Elige «Esta pestaña».', 'Choose “This tab”.')); return; }
    try { await (round ? goRound : watch)(media, video); } catch { if (stream.current === media) { stop(); setSay(t('El modelo no cargó en este equipo.', 'The model did not load on this device.')); } }
  };
  const root = screen.current?.parentElement;
  if (!canSee()) return <p className="tv-eye-no">{t('Para reconocer en vivo, abre OLEA TV en Chrome o Edge de escritorio.', 'To recognise live, open OLEA TV in desktop Chrome or Edge.')}</p>;
  return <><div className="tv-eye"><button type="button" aria-pressed={on} onClick={() => on ? stop() : void start()}>{on ? t('Dejar de mirar', 'Stop looking') : round ? t('Reconocer la vuelta entera', 'Recognise the whole lap') : t('Reconocer lo que veo', 'Recognise what I see')}</button>{say && <output>{say}{turn !== null && <progress max={100} value={turn} aria-label={t('Avance', 'Progress')} />}</output>}{on && round && turn !== null && turn > 8 && /%/.test(say) && <button type="button" className="tv-eye-now" onClick={() => { early.current = true; }}>{t('Leer lo que lleva', 'Read what it has')}</button>}</div>
    {area && boxes && <div className="tv-eye-boxes" ref={layer} aria-hidden="true" style={{ left: area.left, top: area.top, width: area.width, height: area.height }}>{boxes.map((b, i) => <i key={i} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}><span>{b.label} {Math.round(b.score * 100)} %</span></i>)}</div>}
    {lap && area && root && createPortal(<div className="tv-own"><LapView lap={lap} english={english} close={() => setLap(null)} /></div>, root)}</>;
}
