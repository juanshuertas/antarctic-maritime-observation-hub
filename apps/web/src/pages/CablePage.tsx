// SPDX-License-Identifier: AGPL-3.0-or-later
// Cable OLEA: un televisor de los noventa que solo coge la Antártida. Arranca solo y callado.
// Se cambia de canal con el control, el teclado, la rueda sobre el control o deslizando la franja del televisor.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import './plain.css';
import './cable.css';
import Nacar from '../components/Nacar';
import { Radio } from '../lib/radio';
import { DATA } from '../lib/living/store';
import { CATS, CHANNELS, HALF, VERIFIED, airings, find, hour, nextOn, nowOn, proofOf, proofOfId, type Airing, type Cat, type Channel } from '../lib/cable/channels';
import { camNote, get, useCameras } from '../lib/cable/live';
import { Screen, stationOf, type Playing } from '../lib/cable/screens';

const FAV = 'olea.cable.favoritos', LAST = 'olea.cable.canal', read = (k: string) => { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } }, keep = (k: string, v: unknown) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* sin memoria */ } };
const byNumber = (n: number) => CHANNELS.find(c => c.n === n), two = (n: number) => String(n).padStart(2, '0'), calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const first = () => byNumber(Number(new URLSearchParams(location.search).get('c'))) ?? byNumber(Number(read(LAST))) ?? CHANNELS[0];

const Star = ({ on }: { on: boolean }) => <svg className="cb-svg" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.6l2.9 6.2 6.7.8-5 4.6 1.4 6.7L12 17.5l-6 3.4 1.4-6.7-5-4.6 6.7-.8z" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg>;

function Snow() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { const c = canvas.current!, g = c.getContext('2d')!; c.width = 200; c.height = 112; let f = 0, last = -99; const d = g.createImageData(200, 112), draw = (t: number) => { if (!calm()) f = requestAnimationFrame(draw); if (t - last < 45) return; last = t; for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 190 + (Math.floor(i / 800) % 9 ? 0 : 50); d.data[i] = v * .86; d.data[i + 1] = v * .92; d.data[i + 2] = v * 1.05; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }; draw(0); return () => cancelAnimationFrame(f); }, []);
  return <canvas ref={canvas} className="cb-snow" aria-hidden="true" />;
}

export default function CablePage() {
  const [on, setOn] = useState<Channel>(first), [now, setNow] = useState(Date.now), [snow, setSnow] = useState(true), [sound, setSound] = useState(false), [typed, setTyped] = useState(''), [note, setNote] = useState(''), [playing, setPlaying] = useState<Playing | null>(null), [fav, setFav] = useState<number[]>(() => { const v = read(FAV); return Array.isArray(v) ? v.filter(n => typeof n === 'number') : []; }), [keys, setKeys] = useState(false);
  const cams = useCameras(), radio = useMemo(() => new Radio(p => get(DATA + p, 30)), []), [, redraw] = useState(0), before = useRef(on), screen = useRef<HTMLDivElement>(null), remote = useRef<HTMLDivElement>(null), guide = useRef<HTMLElement>(null), digits = useRef(''), timer = useRef(0), swipe = useRef<{ x: number; y: number } | null>(null);
  const air = nowOn(on, now), next = nextOn(on, air.from), at = CHANNELS.indexOf(on);

  useEffect(() => { document.title = 'OLEA · Cable'; const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);
  useEffect(() => { setSnow(true); setPlaying(null); const id = setTimeout(() => setSnow(false), 650); return () => clearTimeout(id); }, [on, air.show]);
  useEffect(() => { keep(LAST, on.n); const u = new URL(location.href); u.searchParams.set('c', String(on.n)); history.replaceState(history.state, '', u); }, [on]);
  useEffect(() => { radio.onChange = () => redraw(n => n + 1); return () => { radio.onChange = () => {}; radio.dispose(); }; }, [radio]);
  useEffect(() => { const s = stationOf(air.show); if (sound && s >= 0 && !snow) { radio.tune(s); if (!radio.on) void radio.start(); } else if (radio.on) radio.pause(); }, [sound, air.show, radio, snow]);
  useEffect(() => { if (!note) return; const id = setTimeout(() => setNote(''), 2600); return () => clearTimeout(id); }, [note]);

  const tune = useCallback((c: Channel) => { digits.current = ''; setTyped(''); setNote(''); setOn(o => { if (o !== c) before.current = o; return c; }); setNow(Date.now()); }, []);
  const step = useCallback((d: number) => tune(CHANNELS[(at + d + CHANNELS.length) % CHANNELS.length]), [at, tune]);
  const press = useCallback((k: string) => {
    clearTimeout(timer.current); digits.current = (digits.current + k).slice(-2); setTyped(digits.current);
    const go = () => { const n = Number(digits.current), c = byNumber(n); digits.current = ''; setTyped(''); if (c) tune(c); else setNote(`El ${n} no existe. Ni aquí ni allá.`); };
    if (digits.current.length === 2) timer.current = window.setTimeout(go, 250); else timer.current = window.setTimeout(go, 1500);
  }, [tune]);
  const star = useCallback((n: number) => setFav(f => { const v = f.includes(n) ? f.filter(q => q !== n) : [...f, n].sort((a, b) => a - b); keep(FAV, v); return v; }), []);
  const full = () => { const e = screen.current; if (document.fullscreenElement) void document.exitFullscreen(); else void e?.requestFullscreen?.().catch(() => {}); };
  const toGuide = () => { guide.current?.scrollIntoView({ behavior: calm() ? 'auto' : 'smooth' }); guide.current?.querySelector<HTMLElement>('input')?.focus({ preventScroll: true }); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement; if (e.ctrlKey || e.metaKey || e.altKey || el.closest?.('input,select,textarea,.cb-guide')) return;
      if (/^\d$/.test(e.key)) { press(e.key); return; } const d = { ArrowUp: 1, ArrowRight: 1, PageUp: 1, ArrowDown: -1, ArrowLeft: -1, PageDown: -1 }[e.key]; if (d) { e.preventDefault(); step(d); return; }
      if (e.key === 'm' || e.key === 'M') setSound(s => !s); if (e.key === 'f' || e.key === 'F') star(on.n); if (e.key === 'g' || e.key === 'G') { e.preventDefault(); toGuide(); }
    };
    addEventListener('keydown', key); return () => removeEventListener('keydown', key);
  }, [press, step, star, on]);
  // La rueda solo manda sobre el control: en el resto de la página sigue bajando a la guía.
  useEffect(() => { const el = remote.current; if (!el) return; let last = 0; const wheel = (e: WheelEvent) => { e.preventDefault(); if (Math.abs(e.deltaY) < 4 || e.timeStamp - last < 260) return; last = e.timeStamp; step(e.deltaY > 0 ? 1 : -1); }; el.addEventListener('wheel', wheel, { passive: false }); return () => el.removeEventListener('wheel', wheel); }, [step]);
  const touch = { onTouchStart: (e: React.TouchEvent) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }, onTouchEnd: (e: React.TouchEvent) => { const s = swipe.current; swipe.current = null; if (!s) return; const dx = e.changedTouches[0].clientX - s.x, dy = e.changedTouches[0].clientY - s.y; if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) step(dx < 0 ? 1 : -1); } };

  const mute = !!air.show.cam || !!air.show.frame, status = camNote(air.show, cams), proof = playing?.by && proofOf(air.show)?.by !== playing.by ? { title: playing.title, by: playing.by, url: proofOfId(playing.id)?.url ?? `https://www.youtube.com/watch?v=${playing.id}` } : proofOf(air.show), loved = fav.includes(on.n);
  return <div className="plain cable"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/reels">Hacer un reel</Link><Link to="/laminas">Láminas</Link></nav>
    <h1 className="cb-hide">Cable OLEA, televisión de la Antártida</h1>
    <div className="cb-room">
      <section className="cb-set" aria-label="Televisor"><Nacar kind="marea" seed={11} />
        <div className="cb-tube" ref={screen} {...touch}>
          {snow ? <><Snow /><p className="cb-osd"><b>{typed || two(on.n)}</b><span>{on.name}</span></p></> : <Screen key={`${on.id}:${air.show.yt ?? air.show.list ?? air.show.cam ?? air.show.frame ?? air.show.own}:${air.show.arg ?? ''}`} channel={on} show={air.show} now={now} sound={sound} radio={radio} cams={cams} tell={setPlaying} />}
        </div>
        <div className="cb-chin" {...touch}><output className="cb-led" aria-live="polite" aria-label={`Canal ${on.n}, ${on.name}`}>{typed ? typed.padEnd(2, '-') : two(on.n)}</output>
          <div className="cb-now"><h2>{note || on.name}</h2><p>{air.show.t}<span> hasta las {hour(air.to)}</span></p></div>
          <button type="button" className="cb-vol" aria-pressed={sound} disabled={mute} onClick={() => setSound(!sound)}>{mute ? 'Sin sonido' : sound ? 'Silenciar' : 'Subir volumen'}</button></div></section>
      <div className="cb-remote" ref={remote} role="group" aria-label="Control remoto" data-keys={keys || undefined}><Nacar kind="escama" seed={4} size={300} />
        <div className="cb-ch"><button type="button" onClick={() => step(1)} aria-label="Canal siguiente">CH ▲</button><button type="button" onClick={() => step(-1)} aria-label="Canal anterior">CH ▼</button></div>
        <div className="cb-digits">{['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map(k => <button key={k} type="button" onClick={() => press(k)}>{k}</button>)}</div>
        <div className="cb-more"><button type="button" className="cb-pad" aria-expanded={keys} onClick={() => setKeys(!keys)}>123</button><button type="button" onClick={() => tune(before.current)}>Volver</button><button type="button" onClick={() => { const o = CHANNELS.filter(c => c !== on); tune(o[Math.floor(Math.random() * o.length)]); }}>Sorpresa</button><button type="button" aria-pressed={loved} onClick={() => star(on.n)} aria-label={loved ? 'Quitar de favoritos' : 'Guardar en favoritos'}><Star on={loved} /> Favorito</button><button type="button" onClick={toGuide}>Guía</button><button type="button" onClick={full}>Pantalla</button></div></div>
      <div className="cb-credit"><p>{on.line}.{status && <b data-off={status.off || undefined}> {status.say}.</b>}{next.show !== air.show && ` Después: ${next.show.t}.`}</p>
        <p>{proof ? <>Video de <a href={proof.url} target="_blank" rel="noreferrer">{proof.by}</a>: {playing?.title || proof.title}</> : on.who ? <>De <a href={on.url} target="_blank" rel="noreferrer">{on.who}</a></> : 'Hecho por OLEA con datos abiertos'}</p></div>
    </div>
    <Belt now={now} on={on} tune={tune} />
    <Guide ref={guide} now={now} on={on} fav={fav} star={star} tune={c => { tune(c); scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); }} cams={cams} />
  </div>;
}

/** La franja que baja sola, como el canal de la guía. Repite lo que ya dice la rejilla: el lector de pantalla se la salta. */
function Belt({ now, on, tune }: { now: number; on: Channel; tune: (c: Channel) => void }) {
  const slot = Math.floor(now / HALF) * HALF, rows = useMemo(() => CHANNELS.map(c => ({ c, a: nowOn(c, slot), b: nextOn(c, slot) })), [slot]);
  return <div className="cb-belt" aria-hidden="true"><header><time>{hour(now)}<small>Bogotá</small></time><time>{hour(now, on.base.tz)}<small>{on.base.name}</small></time></header>
    <div><ol style={{ animationDuration: `${rows.length * 3.2}s` }}>{[0, 1].flatMap(k => rows.map(({ c, a, b }) => <li key={`${k}${c.id}`} data-on={c === on || undefined} data-cat={c.cats[0]}><button type="button" tabIndex={-1} onClick={() => tune(c)}><b>{two(c.n)}</b><span>{c.name}</span><span>{a.show.t}</span><span>{hour(a.to)} {b.show.t}</span></button></li>))}</ol></div></div>;
}

function Guide({ ref, now, on, fav, star, tune, cams }: { ref: React.Ref<HTMLElement>; now: number; on: Channel; fav: number[]; star: (n: number) => void; tune: (c: Channel) => void; cams: ReturnType<typeof useCameras> }) {
  const [cat, setCat] = useState<Cat | '' | 'fav'>(''), [q, setQ] = useState(''), [shift, setShift] = useState(0), [narrow, setNarrow] = useState(() => matchMedia('(max-width: 767px)').matches);
  useEffect(() => { const m = matchMedia('(max-width: 767px)'), go = () => setNarrow(m.matches); m.addEventListener('change', go); return () => m.removeEventListener('change', go); }, []);
  const cols = narrow ? 3 : 6, from = Math.floor(now / HALF) * HALF + shift * HALF, to = from + cols * HALF, rows = useMemo(() => find(q, cat, fav), [q, cat, fav]), line = (now - from) / (to - from);
  const day = new Date(from).toLocaleDateString('es-CO', { timeZone: 'America/Bogota', weekday: 'long', day: 'numeric', month: 'long' });
  const cell = (c: Channel, a: Airing) => { const live = now >= a.from && now < a.to, l = Math.max(0, (a.from - from) / (to - from)), r = Math.min(1, (a.to - from) / (to - from)), s = live ? camNote(a.show, cams) : null;
    return <button key={a.from} type="button" className="cb-cell" data-live={live || undefined} data-cut={a.from < from || undefined} style={{ left: `${l * 100}%`, width: `${(r - l) * 100}%`, '--gone': `${Math.max(0, Math.min(1, (line - l) / (r - l))) * 100}%` } as React.CSSProperties} onClick={() => tune(c)} aria-label={`${hour(a.from)} a ${hour(a.to)}, ${a.show.t}${live ? ', ahora' : ''}${s ? `. ${s.say}` : ''}. Poner canal ${c.n}`}><span>{a.from < from && '◂ '}{a.show.t}</span><small>{s ? s.say : live ? `Hasta las ${hour(a.to)}` : hour(a.from)}</small></button>; };
  return <section className="cb-guide" ref={ref} aria-label="Guía de canales"><header><h2>Guía</h2><p>{day}. Son las <b>{hour(now)}</b> en Bogotá y las <b>{hour(now, on.base.tz)}</b> en {on.base.name}.</p></header>
    <div className="cb-tools"><input type="search" value={q} onChange={e => setQ(e.target.value)} placeholder="Pingüinos, barcos, Chile…" aria-label="Buscar en la guía" /><div role="group" aria-label="Categorías">{([['', 'Todo'], ...CATS, ['fav', 'Favoritos']] as [Cat | '' | 'fav', string][]).map(([k, n]) => <button key={k} type="button" data-cat={k || undefined} aria-pressed={cat === k} onClick={() => setCat(k)}>{n}</button>)}</div>
      <div role="group" aria-label="Hora"><button type="button" onClick={() => setShift(s => s - cols)} aria-label="Más temprano">◂</button><button type="button" aria-pressed={!shift} onClick={() => setShift(0)}>Ahora</button><button type="button" onClick={() => setShift(s => s + cols)} aria-label="Más tarde">▸</button></div></div>
    <div className="cb-grid" style={{ '--cols': cols, '--line': line } as React.CSSProperties} data-now={line >= 0 && line < 1 || undefined}>
      <div className="cb-hours"><i />{<div>{Array.from({ length: cols }, (_, i) => <time key={i}>{hour(from + i * HALF)}</time>)}</div>}</div>
      <ul>{rows.map(c => <li key={c.id} data-on={c === on || undefined} data-cat={c.cats[0]}><div className="cb-name"><button type="button" onClick={() => tune(c)} aria-current={c === on || undefined} aria-label={`Canal ${c.n}, ${c.name}`}><b>{two(c.n)}</b><span>{c.name}</span></button><button type="button" className="cb-star" aria-pressed={fav.includes(c.n)} onClick={() => star(c.n)} aria-label={`${fav.includes(c.n) ? 'Quitar de' : 'Guardar en'} favoritos: ${c.name}`}><Star on={fav.includes(c.n)} /></button></div><div className="cb-row">{airings(c, from, to).map(a => cell(c, a))}</div></li>)}</ul></div>
    {!rows.length && <p className="cb-none">{cat === 'fav' && !q ? 'Aún no hay favoritos. Toque una estrella.' : 'Nada por aquí. Solo nieve.'}</p>}
    <p className="cb-fine">Videos comprobados el {new Date(`${VERIFIED}T12:00:00Z`).toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' })}. Son de sus autores y salen de YouTube. Al ponerlos, YouTube recibe su visita. Teclado: flechas, números, M para el volumen, F para favorito, G para la guía.</p></section>;
}
