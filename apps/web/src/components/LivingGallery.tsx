// SPDX-License-Identifier: AGPL-3.0-or-later
// Galería: cuadros de fluidos, expediciones, mares y relieves en un solo lugar.
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { INKS, VIEWS, WORKS, plate, prepare, type Medium, type Work } from '../lib/living/painting';
import { WORKS4D } from '../lib/living/works4d';
import { formatTime } from '../lib/living/catalog';
import { code, codeBox, liveUrl } from '../lib/art';
import { download, pdf, sheet } from '../lib/pdf';
import '../pages/art.css';
import './gallery.css';

const BASE = import.meta.env.BASE_URL, OilPainting = lazy(() => import('./OilPainting')), DigitBlock = lazy(() => import('./DigitBlock'));
export const COLAB_ART = 'https://colab.research.google.com/github/juanshuertas/antarctic-maritime-observation-hub/blob/main/notebooks/OLEA_obras_y_renders.ipynb';
const save = (c: HTMLCanvasElement, name: string) => c.toBlob(b => { if (!b) return; const u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 9000); }, 'image/png');

function Painter({ work, english, back }: { work: Work; english: boolean; back: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), t = (es: string, en: string) => (english ? en : es);
  const [w, setW] = useState(work), [info, setInfo] = useState({ source: '', time: '' }), [busy, setBusy] = useState(t('Pintando…', 'Painting…'));
  useEffect(() => {
    let gone = false, frame = 0; setBusy(t('Pintando…', 'Painting…'));
    prepare(canvas.current!, w, 1400).then(p => { if (gone) return; setInfo({ source: p.source, time: p.time }); const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches, go = () => { if (gone) return; if (p.step(still ? 1e6 : 140)) frame = requestAnimationFrame(go); else setBusy(''); }; go(); }).catch(() => { if (!gone) setBusy(t('No se pudieron cargar los datos.', 'The data could not be loaded.')); });
    return () => { gone = true; cancelAnimationFrame(frame); };
  }, [w]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = w.view === work.view && w.medium === work.medium ? work.title : VIEWS[w.view].name;
  const big = async () => { setBusy(t('Preparando la lámina…', 'Preparing the plate…')); await new Promise(r => setTimeout(r, 40)); const c = document.createElement('canvas'), p = await prepare(c, w, 3600); p.step(1e6); save(plate(c, title, [`${p.source}. ${formatTime(p.time)}`, `OLEA · Juan Sebastian Huertas Olea · semilla ${w.seed} · tinta ${INKS[w.ink].name}`], INKS[w.ink].ground), `OLEA_${w.view}_${w.medium}_${w.ink}_${w.seed}.png`); setBusy(''); };
  const pick = (label: string, value: string, list: [string, string][], set: (v: string) => void) => <label>{label}<select value={value} onChange={e => set(e.target.value)}>{list.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>;
  return <div className="art-one"><div className="art-frame"><canvas ref={canvas} role="img" aria-label={title} /></div><section>
    <button type="button" className="living-all" onClick={back}>{t('Toda la galería', 'Whole gallery')}</button><h3>{title}</h3>
    <p>{t('Cada trazo sigue el dato: hacia dónde y qué tan rápido se mueve el agua o el aire. El color y el papel son de la obra.', 'Every stroke follows the data: where and how fast water or air moves. Colour and paper belong to the artwork.')}</p>
    {pick(t('Fluido', 'Fluid'), w.medium, [['corriente', t('Corriente del mar', 'Sea current')], ['viento', t('Viento', 'Wind')]], v => setW({ ...w, medium: v as Medium }))}
    {pick(t('Lugar', 'Place'), w.view, Object.entries(VIEWS).map(([k, v]) => [k, v.name]), v => setW({ ...w, view: v }))}
    {pick(t('Tinta', 'Ink'), w.ink, Object.entries(INKS).map(([k, v]) => [k, v.name]), v => setW({ ...w, ink: v }))}
    <div className="living-buttons"><button type="button" onClick={() => setW({ ...w, seed: Math.floor(Math.random() * 99999) })}>{t('Otra versión', 'Another version')}</button><button type="button" className="living-main" disabled={!!busy} onClick={() => void big()}>{t('Descargar lámina 4K', 'Download 4K plate')}</button></div>
    <p role="status" className="living-source">{busy || `${info.source}. ${formatTime(info.time)}`}</p></section></div>;
}

type Kind = 'viva' | 'fluido' | 'oleo' | 'video' | 'materia';
interface Show { id: string; kind: Kind; room: string; title: string; note: string; say: string; image: string; query?: string; work?: Work }
const ROOMS: [string, string, string][] = [['expediciones', 'Expediciones', 'Expeditions'], ['mares', 'Mares', 'Seas'], ['materia', 'Materia', 'Matter'], ['pinturas', 'Pinturas', 'Paintings'], ['cine', 'Video', 'Film']];

/** La galería: una obra a la vez, viva y a pantalla completa. Abajo, el riel con las demás. */
export default function LivingGallery({ english, first, open, hall, close }: { english: boolean; first?: string; open: (query: string) => void; hall: () => void; close: () => void }) {
  const t = (es: string, en: string) => (english ? en : es), rail = useRef<HTMLUListElement>(null), [making, setMaking] = useState(false), [live, setLive] = useState(false);
  const shows = useMemo<Show[]>(() => [
    ...WORKS4D.map((w): Show => ({ id: w.id, kind: 'viva', room: w.group, title: w.title, note: w.note, say: w.say, image: w.image, query: w.query })),
    { id: 'columna', kind: 'materia', room: 'materia', title: 'Columna de agua', note: 'Boyas Argo, esta semana', say: 'Sesenta y cuatro boyas alrededor de la Antártida. Cada renglón es una profundidad: arriba el calor, debajo la sal.', image: 'columna' },
    { id: 'obsidiana', kind: 'materia', room: 'materia', title: 'Cada día de hielo', note: '1978 a hoy', say: 'Cada número que cae es el hielo marino de un día. Resbala, golpea y se rompe.', image: 'obsidiana' },
    { id: 'oleo', kind: 'oleo', room: 'pinturas', title: 'Gerlache, desde el agua', note: 'Óleo digital', say: 'Miles de pinceladas sobre el relieve medido. Arrástralo y mira alrededor.', image: 'oleo' },
    ...WORKS.map((w): Show => ({ id: w.id, kind: 'fluido', room: 'pinturas', title: w.title, note: w.medium === 'corriente' ? 'Corriente del mar' : 'Viento', say: 'Se pinta delante de ti: cada trazo sigue hacia dónde va el agua o el aire.', image: `fluido-${w.id}`, work: w })),
    { id: 'rust', kind: 'video', room: 'cine', title: 'Noche en Gerlache', note: '24 segundos', say: 'Dos millones de puntos con gravedad, viento y agua. Debajo, el programa en Rust que los mueve.', image: '' }], []);
  const [id, setId] = useState(shows.some(w => w.id === first) ? first! : 'todas'), at = Math.max(0, shows.findIndex(w => w.id === id)), on = shows[at], pick = useCallback((n: string) => { setLive(false); setId(n); }, []), step = useCallback((d: number) => pick(shows[(at + d + shows.length) % shows.length].id), [at, shows, pick]);
  useEffect(() => { const key = (e: KeyboardEvent) => { if (/INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement).tagName)) return; if (e.key === 'Escape') close(); if (e.key === 'ArrowRight') step(1); if (e.key === 'ArrowLeft') step(-1); }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); }, [close, step]);
  useEffect(() => { const list = rail.current, el = list?.querySelector<HTMLElement>('[aria-current]'); if (list && el) list.scrollTo({ left: el.offsetLeft - list.clientWidth / 2 + el.clientWidth / 2, behavior: 'smooth' }); }, [id]);
  const img = (s: Show) => s.kind === 'video' ? `${BASE}studio/video/noche-rust.webp` : `${BASE}studio/galeria/${s.image}.webp`;
  // Afiche con código: al apuntarle con la cámara, la obra 4D corre encima del papel (página /viva).
  const take = async () => { setMaking(true); const b = codeBox('afiche'); try { download(pdf([await sheet(`<svg viewBox="0 0 1000 1400"><rect width="1000" height="1400" fill="#05050f"/><image href="${img(on)}" width="1000" height="1130" preserveAspectRatio="xMidYMid slice"/><text x="56" y="1250" font-size="${Math.min(84, 1500 / Math.max(12, on.title.length))}" font-weight="800" fill="#fff">${on.title}</text><text x="56" y="1306" font-size="26" fill="#dfe3ff">Apunta con la cámara: la obra se mueve</text>${code(liveUrl({ e: on.query! }), b.x, b.y, b.s)}</svg>`, [500, 700], 150)], `${on.title} · OLEA`), `OLEA_viva_${on.image}.pdf`); } catch { /* el botón vuelve a su texto */ } setMaking(false); };
  return <div className="gal" role="dialog" aria-modal="true" aria-label={t('Galería', 'Gallery')} data-kind={on.kind}>
    <div className="gal-stage" key={on.id}>{on.kind === 'viva' && <><img src={img(on)} alt="" data-gone={live || undefined} /><iframe title={on.title} src={`${BASE}studio/index.html?${on.query}&ui=0`} onLoad={() => setTimeout(() => setLive(true), 1600)} data-on={live || undefined} /></>}
      {on.kind === 'fluido' && <div className="gal-paint art"><Painter work={on.work!} english={english} back={() => {}} /></div>}{on.kind === 'materia' && <Suspense fallback={null}><DigitBlock kind={on.id as 'columna' | 'obsidiana'} /></Suspense>}{on.kind === 'oleo' && <div className="gal-paint"><Suspense fallback={null}><OilPainting /></Suspense></div>}
      {on.kind === 'video' && <video src={`${BASE}studio/video/noche-rust.mp4`} poster={img(on)} autoPlay muted loop playsInline controls />}</div>
    <header><h2>{t('Obras de OLEA', 'OLEA artworks')}</h2><div role="group" aria-label={t('Salas', 'Rooms')}>{ROOMS.map(([k, es, en]) => <button key={k} type="button" aria-pressed={on.room === k} onClick={() => pick(shows.find(s => s.room === k)!.id)}>{t(es, en)}</button>)}</div><span><button type="button" onClick={hall}>{t('Entrar a la sala 3D', 'Enter the 3D hall')}</button><button type="button" autoFocus onClick={close}>{t('Cerrar', 'Close')}</button></span></header>
    {(on.kind === 'viva' || on.kind === 'video' || on.kind === 'materia') && <div className="gal-label"><h3>{on.title}</h3><p>{on.say}</p><small>{on.note}</small>{on.query && <div><button type="button" onClick={() => open(on.query!)}>{t('Tocarla y cambiarla', 'Touch and change it')}</button><button type="button" disabled={making} onClick={() => void take()}>{making ? t('Preparando…', 'Preparing…') : t('Lámina que se mueve', 'Print that moves')}</button></div>}</div>}
    <nav aria-label={t('Todas las obras', 'All works')}><button type="button" onClick={() => step(-1)} aria-label={t('Obra anterior', 'Previous work')}>‹</button><ul ref={rail}>{shows.map((s, i) => <li key={s.id} data-first={!i || shows[i - 1].room !== s.room || undefined}><button type="button" aria-current={s.id === on.id || undefined} onClick={() => pick(s.id)}><img src={img(s)} alt="" loading="lazy" /><span>{s.title}</span></button></li>)}</ul><button type="button" onClick={() => step(1)} aria-label={t('Obra siguiente', 'Next work')}>›</button></nav></div>;
}
