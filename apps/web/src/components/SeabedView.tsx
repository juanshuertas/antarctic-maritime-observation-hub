// SPDX-License-Identifier: AGPL-3.0-or-later
// Recorrido por el fondo marino con fotos reales. Arrastra para girar, rueda para acercar.
import { useEffect, useRef, useState } from 'react';
import './one-ocean.css';
import { earn } from '../lib/achievements';
import { toPolar } from '../lib/polar-smoc-field';
import { Seabed, type SeaSite } from '../lib/living/seabed';
import { ANTARCTICA } from './PassportArt';

const BASE = `${import.meta.env.BASE_URL}data/science/seabed/`;
export default function SeabedView({ english, close }: { english: boolean; close: () => void }) {
  const t = (es: string, en: string) => (english ? en : es), canvas = useRef<HTMLCanvasElement>(null), at = useRef(0), pose = useRef({ yaw: 0, pitch: .86, far: 3.1, touched: 0 }), run = useRef(true);
  const [sites, setSites] = useState<SeaSite[] | null>(null), [id, setId] = useState(''), [shown, setShown] = useState(0), [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches), [state, setState] = useState<'wait' | 'ok' | 'bad'>('wait'), [about, setAbout] = useState(false); run.current = playing;
  useEffect(() => { fetch(`${BASE}index.json`).then(r => { if (!r.ok) throw new Error(); return r.json(); }).then((d: { sites: SeaSite[] }) => { setSites(d.sites); setId(d.sites[0].id); }).catch(() => setState('bad')); }, []);
  const site = sites?.find(s => s.id === id);
  useEffect(() => {
    if (!site) return; const el = canvas.current!; let engine: Seabed, frame = 0, before = performance.now(); at.current = 0; setState('wait');
    try { engine = new Seabed(el, site, `${BASE}${site.id}/`, window.innerWidth < 768 ? 3 : 5, () => setState('ok')); } catch { setState('bad'); return; }
    const loop = (now: number) => { frame = requestAnimationFrame(loop); const ms = Math.min(80, now - before); before = now; if (document.hidden) return; const p = pose.current; if (run.current) { at.current += ms / 3600; if (at.current >= engine.length) { at.current = engine.length; run.current = false; setPlaying(false); } } if (at.current > engine.length - .2) earn('fondo'); if (run.current && now - p.touched > 3000) { p.yaw += (Math.sin(now / 5200) * .42 - p.yaw) * .012; } engine.draw(at.current, p.yaw, p.pitch, p.far); setShown(Math.round(at.current)); };
    frame = requestAnimationFrame(loop); const held = new Map<number, [number, number]>(); let gap = 0;
    const down = (e: PointerEvent) => { held.set(e.pointerId, [e.clientX, e.clientY]); el.setPointerCapture(e.pointerId); }, up = (e: PointerEvent) => { held.delete(e.pointerId); gap = 0; };
    const move = (e: PointerEvent) => { const from = held.get(e.pointerId); if (!from) return; const p = pose.current; p.touched = performance.now(); held.set(e.pointerId, [e.clientX, e.clientY]); if (held.size === 2) { const [a, b] = [...held.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) p.far = Math.max(.9, Math.min(7, p.far * gap / d)); gap = d; return; } p.yaw -= (e.clientX - from[0]) * .006; p.pitch = Math.max(.36, Math.min(1.52, p.pitch + (e.clientY - from[1]) * .005)); };
    const wheel = (e: WheelEvent) => { e.preventDefault(); const p = pose.current; p.far = Math.max(.9, Math.min(7, p.far * Math.exp(e.deltaY * .001))); p.touched = performance.now(); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('wheel', wheel, { passive: false });
    return () => { cancelAnimationFrame(frame); engine.dispose(); el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('wheel', wheel); };
  }, [site]);
  const s = site?.shots[Math.min(shown, site.shots.length - 1)], dot = s && toPolar(s.lon, s.lat).map(v => v * 46 / 2_700_000);
  return <div className="living-data deep" role="dialog" aria-modal="true" aria-label={t('Fondo marino en 3D', 'Seabed in 3D')} onKeyDown={e => { if (e.key === 'Escape') close(); }}>
    <canvas key={id} ref={canvas} tabIndex={0} role="img" aria-label={t('Fondo del mar de Weddell. Arrastra para girar; la rueda acerca.', 'Weddell Sea floor. Drag to turn; scroll to zoom.')} onKeyDown={e => { const p = pose.current, k: Record<string, () => void> = { ArrowLeft: () => { p.yaw -= .12; }, ArrowRight: () => { p.yaw += .12; }, ArrowUp: () => { at.current += .5; }, ArrowDown: () => { at.current = Math.max(0, at.current - .5); }, '+': () => { p.far = Math.max(.9, p.far * .85); }, '-': () => { p.far = Math.min(7, p.far * 1.18); } }; if (k[e.key]) { k[e.key](); p.touched = performance.now(); e.preventDefault(); } }} />
    <header><h2>{t('Fondo marino', 'Seabed')}</h2>{sites && sites.length > 1 && <div className="deep-sites" role="group">{sites.map(q => <button key={q.id} type="button" aria-pressed={q.id === id} onClick={() => setId(q.id)}>{q.name}</button>)}</div>}<button type="button" aria-pressed={about} onClick={() => setAbout(!about)}>{t('Qué es', 'About')}</button><button type="button" autoFocus onClick={close}>{t('Cerrar', 'Close')}</button></header>
    {state !== 'ok' && <p role="status" className="tv-wait">{state === 'bad' ? t('No se pudo abrir el recorrido.', 'The tour could not be opened.') : t('Bajando al fondo…', 'Going down…')}</p>}
    {about && site && <aside className="ocean-glass"><p>{t('Son fotos reales que tomó una cámara remolcada por el Polarstern. Cada una cubre unos 4 a 6 m².', 'Real photos taken by a camera towed by Polarstern. Each covers about 4 to 6 m².')}</p><p>{t('El relieve lo estima un modelo (Depth Anything V2) y no está en metros. Las fotos se muestran juntas; en la realidad las separan varios metros de fondo que nadie fotografió. El giro de cada foto es aproximado y se corrigió la luz de la lámpara.', 'A model (Depth Anything V2) estimates the relief; it is not in metres. Photos are shown side by side; in reality they are metres apart. Each photo’s rotation is approximate and lamp light was corrected.')}</p><p><a href={site.url} target="_blank" rel="noreferrer">{site.citation}</a> {site.licence}.</p></aside>}
    {s && site && <div className="deep-low">{dot && <svg viewBox="-52 -52 104 104" aria-hidden="true"><path d={ANTARCTICA} fill="currentColor" opacity=".55" /><circle cx={dot[0]} cy={-dot[1]} r="4.4" fill="#ffc30c" /></svg>}<div><b>{s.depth_m.toLocaleString('es-CO')} m</b><p>{t('bajo el mar de Weddell', 'below the Weddell Sea')}</p></div>
      <div className="deep-ride"><button type="button" onClick={() => { if (at.current >= site.shots.length - 1) at.current = 0; setPlaying(!playing); }}>{playing ? t('Pausar', 'Pause') : t('Avanzar', 'Go')}</button><input type="range" min="0" max={site.shots.length - 1} step="1" value={shown} onChange={e => { setPlaying(false); at.current = Number(e.target.value); }} aria-label={t('Lugar del recorrido', 'Position along the track')} /><span>{Math.round(s.along_m)} m</span></div>
      <p className="deep-src">{Math.abs(s.lat).toFixed(4)}° S, {Math.abs(s.lon).toFixed(4)}° {s.lon < 0 ? 'O' : 'E'}. {s.t.slice(0, 16).replace('T', ' ')} UTC. Purser et al. 2021, PANGAEA, {site.licence}</p></div>}
  </div>;
}
