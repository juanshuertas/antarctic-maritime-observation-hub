// SPDX-License-Identifier: AGPL-3.0-or-later
// Lo que se ve en la pantalla de /cable: video de YouTube con su reproductor oficial, cámaras y canales propios.
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ANTARCTICA } from '../../components/PassportArt';
import { toPolar } from '../polar-smoc-field';
import { WORKS4D } from '../living/works4d';
import { STATIONS, type Radio, type Say } from '../radio';
import { FPS, Stage, gather, type Reel } from '../reels/director';
import { TOPICS, loadFacts, type Facts } from '../reels/stories';
import { score } from '../reels/sound';
import { ACCOUNTS, hour, proofOf, type Channel, type Show } from './channels';
import { OLD, bases, camNote, news, photosOf, quakes, sky, useCameras, vessels, weather, type Cam, type News, type Photos, type Quake, type Vessel, type Weather } from './live';

/** Lo que el reproductor dice que está sonando: en una lista cambia solo. */
export interface Playing { id: string; title: string; by: string }
const BASE = import.meta.env.BASE_URL, still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const num = (v: number, d = 0) => v.toLocaleString('es-CO', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
function useLoad<T>(load: () => Promise<T>, every = 0) { const [state, set] = useState<{ data?: T; bad?: boolean }>({}); useEffect(() => { let on = true; const go = () => load().then(data => { if (on) set({ data }); }).catch(() => { if (on) set(s => s.data ? s : { bad: true }); }); void go(); const id = every ? setInterval(go, every * 60_000) : 0; return () => { on = false; clearInterval(id); }; }, []); return state; } // eslint-disable-line react-hooks/exhaustive-deps
function useTurn(n: number, seconds: number) { const [i, set] = useState(0); useEffect(() => { if (n < 2) return; const id = setInterval(() => set(k => k + 1), seconds * 1000); return () => clearInterval(id); }, [n, seconds]); return n ? i % n : 0; }

/** Carta de ajuste: cuando no hay señal se dice, y se deja el enlace del dueño. */
export function Card({ title, say, url, go = 'Ver en su página' }: { title: string; say: string; url?: string; go?: string }) {
  return <div className="cb-card"><i aria-hidden="true" /><div><h3>{title}</h3><p>{say}</p>{url && <a className="cb-go" href={url} target="_blank" rel="noreferrer">{go}</a>}</div></div>;
}
const Wait = () => <p className="cb-wait" role="status">Buscando señal…</p>;

function Tube({ show, channel, sound, tell }: { show: Show; channel: Channel; sound: boolean; tell: (s: Playing) => void }) {
  const box = useRef<HTMLIFrameElement>(null), [bad, setBad] = useState(false), loud = useRef(sound); loud.current = sound;
  const send = (func: string, args: unknown[] = []) => box.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), 'https://www.youtube-nocookie.com');
  // Al acabar un video sigue otro del mismo canal: así nunca queda la pantalla quieta.
  const src = useMemo(() => { const rest = channel.shows.filter(s => s.yt && s.yt !== show.yt).map(s => s.yt), q = new URLSearchParams({ autoplay: '1', mute: '1', playsinline: '1', rel: '0', loop: '1', enablejsapi: '1', origin: location.origin, hl: 'es', ...(show.list ? { list: show.list } : { playlist: [show.yt, ...rest].join(',') }) }); return `https://www.youtube-nocookie.com/embed/${show.list ? 'videoseries' : show.yt}?${q}`; }, [show, channel]);
  useEffect(() => { send(sound ? 'unMute' : 'mute'); if (sound) { send('setVolume', [80]); send('playVideo'); } }, [sound]);
  useEffect(() => {
    let errors = 0, heard = false; const hello = setInterval(() => box.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), 'https://www.youtube-nocookie.com'), 600);
    const hear = (e: MessageEvent) => {
      if (e.source !== box.current?.contentWindow || e.origin !== 'https://www.youtube-nocookie.com' || typeof e.data !== 'string') return; let d; try { d = JSON.parse(e.data); } catch { return; }
      if (!heard) { heard = true; clearInterval(hello); if (loud.current) { send('unMute'); send('setVolume', [80]); } }
      if (d.event === 'onError') { if (++errors > 3 || channel.shows.length < 2 && !show.list) setBad(true); else send('nextVideo'); }
      const v = d.info?.videoData; if (v?.title) tell({ id: String(v.video_id ?? ''), title: String(v.title), by: String(v.author ?? '') });
    };
    addEventListener('message', hear); return () => { removeEventListener('message', hear); clearInterval(hello); };
  }, [show, channel]); // eslint-disable-line react-hooks/exhaustive-deps
  if (bad) return <Card title={show.t} say="No está al aire ahora. YouTube no lo dejó reproducir aquí." url={proofOf(show)?.url} go="Ir al canal" />;
  return <iframe ref={box} src={src} title={`${show.t}. ${proofOf(show)?.by ?? ''}`} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />;
}

function Camera({ show, cams, url }: { show: Show; cams: Cam[] | null; url?: string }) {
  const cam = cams?.find(c => c.key === show.cam), [shots, setShots] = useState<Photos[] | null>(null), i = useTurn(shots?.length ?? 0, 4);
  useEffect(() => { if (!cam) return; let on = true; photosOf(cam).then(p => { if (on) setShots(p); }).catch(() => { if (on) setShots([]); }); return () => { on = false; }; }, [cam?.key, cam?.checked_utc]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!cams || cam && !shots) return <Wait />; const note = camNote(show, cams);
  if (!cam || !shots?.length || cam.status !== 'live') return <Card title={show.t} say={!cam ? 'No está en vivo ahora. La lista de cámaras no responde.' : note?.off ? `${note.say}. ${/seasonal/i.test(cam.reason ?? '') ? 'Descansa por temporada.' : 'La cámara sigue en su sitio.'}` : 'Se mira en la página de su dueño.'} url={cam?.page ?? url} go="Ver la cámara" />;
  const age = Date.now() - Date.parse(shots.at(-1)!.t), old = age > OLD;
  return <div className="cb-photo">{shots.map((s, k) => <img key={s.image} src={s.image} alt={k === i ? `${cam.name}, ${s.t.slice(0, 16).replace('T', ' ')} UTC` : ''} data-on={k === i || undefined} />)}
    <p>{old && <b>No está en vivo ahora. </b>}Foto del {new Date(shots[i].t).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', timeZone: 'UTC' })}, {shots[i].t.slice(11, 16)} UTC</p></div>;
}

function Framed({ show, cams, url }: { show: Show; cams: Cam[] | null; url?: string }) {
  const [state, set] = useState<'wait' | 'ok' | 'bad'>('wait'), note = camNote(show, cams);
  useEffect(() => { const id = setTimeout(() => set(s => s === 'wait' ? 'bad' : s), 25_000); return () => clearTimeout(id); }, []);
  if (state === 'bad') return <Card title={show.t} say="No está en vivo ahora. Su página no respondió." url={show.frame ?? url} go="Intentar en su página" />;
  return <div className="cb-frame" data-page={!/panomax/.test(show.frame ?? '') || undefined}><iframe src={show.frame} title={show.t} sandbox="allow-scripts allow-same-origin allow-popups" allow="fullscreen" referrerPolicy="strict-origin-when-cross-origin" onLoad={() => set('ok')} />{note?.off && <p><b>{note.say}</b></p>}</div>;
}

/** El mapa chiquito. Marca puntos y se deja en paz. */
function Mini({ spot, dots = [], kind = '' }: { spot?: [number, number]; dots?: { at: [number, number]; r?: number }[]; kind?: string }) {
  const k = 46 / 2_700_000, put = ([lon, lat]: [number, number]) => { const [x, y] = toPolar(lon, lat); return [x * k, -y * k]; };
  return <svg className="cb-mini" viewBox="-82 -82 164 164" aria-hidden="true"><circle r="58" /><circle r="80" /><path d={ANTARCTICA} />{dots.map((d, i) => { const [x, y] = put(d.at); return Math.hypot(x, y) < 81 && <circle key={i} className={`dot ${kind}`} cx={x} cy={y} r={d.r ?? 1.7} />; })}{spot && (() => { const [x, y] = put(spot); return <g className="spot" transform={`translate(${x} ${y})`}><circle r="3.4" /><circle r="8" className="ring" /></g>; })()}</svg>;
}

function Clima({ arg, now }: { arg?: string; now: number }) {
  const { data, bad } = useLoad(weather, 15), rows = useMemo(() => { const r = [...data?.rows ?? []]; return arg === 'frio' ? r.sort((a, b) => a.temp - b.temp) : arg === 'viento' ? r.sort((a, b) => b.wind - a.wind) : r; }, [data, arg]), i = useTurn(rows.length, 7);
  if (bad) return <Card title="OLEA Clima" say="El tiempo no responde. Se sospecha frío." url="https://open-meteo.com/" go="Ver la fuente" />; if (!data) return <Wait />;
  const w: Weather = rows[i], next = Array.from({ length: Math.min(4, rows.length - 1) }, (_, k) => rows[(i + k + 1) % rows.length]);
  return <div className="cb-clima" data-night={w.night || undefined} style={{ '--cold': Math.max(0, Math.min(1, -w.temp / 45)) } as CSSProperties}><Mini spot={[w.lon, w.lat]} />
    <section key={w.name}><h3>{w.name}</h3><strong>{num(Math.round(w.temp) || 0)}°</strong><p>{sky(w.code, w.night)}</p></section>
    <dl><div><dt>Viento</dt><dd>{num(w.wind)} km/h</dd></div>{w.feels !== undefined && <div><dt>Se siente</dt><dd>{num(Math.round(w.feels) || 0)}°</dd></div>}<div><dt>Hora allá</dt><dd>{hour(now, w.tz)}</dd></div></dl>
    <ol aria-hidden="true">{next.map(n => <li key={n.name}><span>{n.name}</span><b>{num(Math.round(n.temp) || 0)}°</b></li>)}</ol>
    <small>{data.saved ? 'Última copia' : 'Modelo Open-Meteo'}, {w.at.slice(11, 16)} UTC{data.saved && ` del ${w.at.slice(0, 10)}`}</small></div>;
}

function Mapa({ now }: { now: number }) {
  const v = useLoad(vessels, 5), b = useLoad(bases), q = useLoad(quakes, 30), pages = useMemo(() => [
    v.data?.length ? { big: v.data.length, what: 'barcos con señal', note: 'AIS por satélite, BarentsWatch. No son todos.', kind: 'ship', dots: v.data.map((s: Vessel) => ({ at: [s.lon, s.lat] as [number, number], r: 2.3 })) } : null,
    b.data ? { big: b.data.length, what: 'bases y refugios', note: 'COMNAP, revisado por OLEA.', kind: 'base', dots: b.data.map(at => ({ at })) } : null,
    q.data?.length ? { big: q.data.length, what: Date.now() - q.data[0].time < 40 * 864e5 ? 'temblores este mes' : 'temblores en el archivo', note: 'USGS, al sur de 45° S.', kind: 'quake', dots: q.data.map((s: Quake) => ({ at: [s.lon, s.lat] as [number, number], r: Math.max(1.2, (s.mag - 3) * 1.6) })) } : null,
  ].filter(p => !!p), [v.data, b.data, q.data]), i = useTurn(pages.length, 9), p = pages[i];
  if (!p) return v.bad && b.bad && q.bad ? <Card title="OLEA Mapa" say="El mapa no responde." /> : <Wait />;
  return <div className="cb-mapa"><Mini dots={p.dots} kind={p.kind} /><section key={p.kind}><strong>{num(p.big)}</strong><h3>{p.what}</h3><p>{p.note}</p><a className="cb-go" href={`${BASE}observatory`}>Mapa grande</a></section><small>{hour(now, 'UTC')} UTC</small></div>;
}

function Arte({ arg }: { arg?: string }) {
  const works = useMemo(() => { const own = WORKS4D.map(w => ({ img: w.image, title: w.title, say: w.say, group: w.group as string })), more = [['fluido-drake', 'Drake en tinta'], ['fluido-weddell', 'Weddell en tinta'], ['fluido-ross', 'Ross en tinta'], ['fluido-scotia', 'Scotia en tinta'], ['fluido-anillo', 'El anillo'], ['oleo', 'Óleo'], ['obsidiana', 'Obsidiana'], ['columna', 'Columna de agua']].map(([img, title]) => ({ img, title, say: 'Hecho con datos del océano.', group: 'todo' })); return arg === 'todo' ? [{ img: '', title: 'La noche', say: 'Video de OLEA.', group: 'todo' }, ...more, ...own] : own.filter(w => w.group === arg); }, [arg]), i = useTurn(works.length, 11), w = works[i], after = works[(i + 1) % works.length];
  return <div className="cb-arte">{w.img ? <img key={w.img} src={`${BASE}studio/galeria/${w.img}.webp`} alt={w.title} /> : <video src={`${BASE}studio/video/noche-rust.mp4`} poster={`${BASE}studio/video/noche-rust.webp`} autoPlay={!still()} muted loop playsInline />}{after.img && <link rel="prefetch" as="image" href={`${BASE}studio/galeria/${after.img}.webp`} />}<p><b>{w.title}</b>{w.say}</p></div>;
}

function RadioScreen({ radio, arg, sound }: { radio: Radio; arg?: string; sound: boolean }) {
  const s = STATIONS.find(q => q.id === arg) ?? STATIONS[0], [say, setSay] = useState<Say | null>(null), bar = useRef<HTMLDivElement>(null);
  useEffect(() => { let f = 0, last = 0; const loop = (t: number) => { f = requestAnimationFrame(loop); if (t - last < 50) return; last = t; const r = radio.read(); if (r.fresh && r.say) setSay(r.say); bar.current?.style.setProperty('--loud', r.loud.toFixed(3)); }; f = requestAnimationFrame(loop); return () => { cancelAnimationFrame(f); }; }, [radio]);
  useEffect(() => { if (!sound) setSay(null); }, [sound, arg]);
  return <div className="cb-radio" ref={bar}><Mini spot={say?.at} /><section><h3>{s.name[0]}</h3><strong>{!sound ? 'Suba el volumen. No muerde.' : radio.failed ? 'Esta emisora no tiene datos ahora' : say?.value[0] ?? 'Sintonizando…'}</strong><p>{sound && say ? say.when : s.what[0]}</p></section><div className="cb-vu" aria-hidden="true">{Array.from({ length: 16 }, (_, i) => <i key={i} style={{ '--i': i / 16 } as CSSProperties} />)}</div><small><a href={s.url} target="_blank" rel="noreferrer">{s.source}</a></small></div>;
}

function Noticias({ now }: { now: number }) {
  const [data, setData] = useState<News[]>([]), [done, setDone] = useState(false), i = useTurn(data.length, 9);
  useEffect(() => { let on = true; void news(n => { if (on) setData(d => [...d, ...n]); }).then(() => { if (on) setDone(true); }); return () => { on = false; }; }, []);
  if (!data.length && !done) return <Wait />; if (!data.length) return <Card title="OLEA Noticias" say="Hoy no llegaron datos. Sin datos no hay noticia." />;
  const n: News = data[i]; return <div className="cb-news"><header><b>OLEA Noticias</b><time>{hour(now)} en Bogotá</time></header><section key={i}><h3>{n.head}</h3><p>{n.tail}</p></section><small><a href={n.url} target="_blank" rel="noreferrer">{n.source}</a>, {n.when}</small><div className="cb-ticker" aria-hidden="true"><p>{[0, 1].map(k => <span key={k}>{data.map(d => `${d.head}. ${d.tail}`).join('   ◆   ')}   ◆   </span>)}</p></div></div>;
}

function Reels({ arg, sound }: { arg?: string; sound: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null), [bad, setBad] = useState(''), stage = useRef<{ s: Stage; facts: Facts } | null>(null), [ready, setReady] = useState(false), clock = useRef<{ ctx: AudioContext; zero: number } | null>(null);
  useEffect(() => {
    let on = true, f = 0; setReady(false);
    void loadFacts(BASE).then(async facts => {
      const topic = TOPICS.find(t => t.id === arg) ?? TOPICS[0]; if (!topic.need.every(n => facts[n])) throw new Error(); const m = topic.make(facts, 'es'), reel: Reel = { topic: topic.id, lang: 'es', seconds: 18, format: '16:9', palette: topic.palette, beats: m.beats, fact: m.fact, pile: m.pile, seed: 7 }; await gather(reel, BASE); if (!on) return;
      const s = new Stage(reel, facts), g = canvas.current!.getContext('2d', { alpha: false })!, zero = performance.now(); let shown = -1, free = 0; stage.current = { s, facts }; setReady(true);
      const loop = () => { f = requestAnimationFrame(loop); if (document.hidden || performance.now() < free) return; const c = clock.current, t = still() ? Math.min(2, s.length / 2) : (c ? Math.max(0, c.ctx.currentTime - c.zero) : (performance.now() - zero) / 1000) % s.length, n = Math.floor(t * FPS); if (n !== shown) { shown = n; const a = performance.now(); s.draw(g, n / FPS, canvas.current!.width / s.w); free = performance.now() * 2 - a; } // en equipos lentos baja los cuadros, no la página
      }; loop();
    }).catch(() => { if (on) setBad('Este reel no tiene datos ahora.'); });
    return () => { on = false; cancelAnimationFrame(f); stage.current = null; };
  }, [arg]);
  useEffect(() => { if (!sound || !ready || !stage.current) return; let on = true; const ctx = new AudioContext(); void score(stage.current.s, 'pulso', 7, null).then(b => { if (!on) return; const n = ctx.createBufferSource(); n.buffer = b; n.loop = true; n.loopEnd = Math.min(b.duration, stage.current?.s.length ?? b.duration); n.connect(ctx.destination); n.start(); clock.current = { ctx, zero: ctx.currentTime }; }).catch(() => {}); return () => { on = false; clock.current = null; void ctx.close(); }; }, [sound, ready]);
  return bad ? <Card title="OLEA Reels" say={bad} url={`${BASE}reels`} go="Ir al estudio" /> : <div className="cb-reel"><canvas ref={canvas} width="960" height="540" role="img" aria-label={TOPICS.find(t => t.id === arg)?.name[0] ?? 'Reel de OLEA'} />{!ready && <Wait />}</div>;
}

// Pine Island: unos 4 km por año (Universidad de Washington, 2021, con medidas hasta 2009). Un píxel CSS son 0,2646 mm.
const MM_PER_S = 4e6 / (365.25 * 86_400), PX_MM = 25.4 / 96;
const LINES: [number, string][] = [[0, 'Bienvenidos. El glaciar ya venía andando.'], [12, 'Sin novedades en la punta.'], [25, 'Atención. Falsa alarma, era una sombra.'], [40, 'La pintura sigue fresca. No tocar.'], [58, 'Un minuto. Ya casi se nota.'], [80, 'El hielo lidera. El hielo siempre lidera.'], [105, 'Repetición en cámara lenta. Es igual.'], [135, 'Dos minutos. Un centímetro y medio. Qué ritmo.'], [170, 'Alguien cambió de canal. Lo respetamos.'], [210, 'A este paso llega al mar. Ese es el problema.'], [260, 'Pausa comercial. No hay comerciales.']];
function Pintura() {
  const canvas = useRef<HTMLCanvasElement>(null), [sec, setSec] = useState(0);
  useEffect(() => {
    const c = canvas.current!, g = c.getContext('2d')!, zero = performance.now(), cpu = { willReadFrequently: true }; let f = 0, paint: HTMLCanvasElement | null = null, w = 0, h = 0, drawn = -1;
    const rnd = (n: number) => { const v = Math.sin(n * 127.1) * 43758.5453; return v - Math.floor(v); };
    // Un óleo pintado a trazos: cielo, montañas y la lengua de hielo, más ancha que la pantalla para que alcance a moverse.
    const make = () => {
      const r = Math.min(1.5, devicePixelRatio || 1); w = c.clientWidth; h = c.clientHeight; if (!w) return; c.width = w * r; c.height = h * r; const strokes = (q: CanvasRenderingContext2D, n: number, pick: (i: number) => [number, number, number, number, string]) => { for (let i = 0; i < n; i++) { const [x, y, l, t, col] = pick(i); q.strokeStyle = col; q.lineWidth = t; q.lineCap = 'round'; q.beginPath(); q.moveTo(x, y); q.quadraticCurveTo(x + l / 2, y + (rnd(i + 5) - .5) * t * 2, x + l, y + (rnd(i + 9) - .5) * t); q.stroke(); } };
      const back = document.createElement('canvas'); back.width = c.width; back.height = c.height; const b = back.getContext('2d', cpu) as CanvasRenderingContext2D; b.scale(r, r); b.fillStyle = '#9cc4e6'; b.fillRect(0, 0, w, h);
      strokes(b, 700, i => { const y = rnd(i) * h * .62, k = y / (h * .62); return [rnd(i + .3) * w * 1.1 - w * .05, y, w * (.05 + rnd(i + .7) * .12), h * .022, k < .4 ? ['#6da3d8', '#7fb2e2', '#5e94cf'][i % 3] : k < .75 ? ['#a9cfeb', '#bfdcf0', '#d8c9ea'][i % 3] : ['#ffdcb8', '#ffe9cf', '#f6c9c4'][i % 3]]; });
      for (let p = 0; p < 9; p++) { const x = w * (p / 8), top = h * (.36 + rnd(p + 2) * .14), half = w * .13; b.fillStyle = p % 2 ? '#3a4a86' : '#4b5c99'; b.beginPath(); b.moveTo(x - half, h * .64); b.lineTo(x, top); b.lineTo(x + half, h * .64); b.fill(); strokes(b, 26, i => { const k = rnd(i + p * 31), y = top + k * h * .16; return [x - half * k * .62, y, half * k * .6, h * .012, ['#f3f8ff', '#dbe8fb', '#b9c9ee'][i % 3]]; }); }
      b.fillStyle = '#12386f'; b.fillRect(0, h * .62, w, h * .38); strokes(b, 420, i => [rnd(i + 4) * w, h * (.63 + rnd(i + .6) * .37), w * (.03 + rnd(i) * .09), h * .014, ['#0f2f63', '#1d4f8c', '#2c6aa6', '#0b254f'][i % 4]]);
      paint = document.createElement('canvas'); paint.width = c.width * 1.3; paint.height = c.height; const p = paint.getContext('2d', cpu) as CanvasRenderingContext2D; p.scale(r, r); const L = w * 1.3, edge = (y: number) => L - w * .02 - Math.abs(Math.sin(y * .09)) * w * .012 - rnd(Math.floor(y / 9)) * w * .012; p.beginPath(); p.moveTo(0, h * .5); for (let x = 0; x <= L * .97; x += 14) p.lineTo(x, h * (.52 + .05 * x / L) + rnd(Math.floor(x / 14)) * h * .012); for (let y = h * .57; y < h * .84; y += 6) p.lineTo(edge(y), y); p.lineTo(0, h * .9); p.closePath(); p.save(); p.clip(); p.fillStyle = '#dcebfb'; p.fillRect(0, 0, L, h);
      strokes(p, 1500, i => { const y = h * (.5 + rnd(i + .2) * .4), k = (y / h - .5) / .4; return [rnd(i + .5) * L * 1.05 - L * .03, y, w * (.02 + rnd(i) * .08), h * .012, k < .3 ? ['#ffffff', '#f2f8ff', '#ffe9dc'][i % 3] : k < .65 ? ['#cfe4fa', '#b4d4f4', '#e4effd'][i % 3] : ['#8fbdea', '#6f9fdc', '#a6b4ee'][i % 3]]; });
      for (let i = 0; i < 34; i++) { const x = L * rnd(i + 70); p.strokeStyle = '#4a7fc4b0'; p.lineWidth = 1 + rnd(i) * 3; p.beginPath(); p.moveTo(x, h * .55); p.lineTo(x + (rnd(i + 3) - .5) * 40, h * (.62 + rnd(i + 8) * .24)); p.stroke(); } p.restore(); c.dataset.back = '1'; bg = back; drawn = -1;
    }; let bg: HTMLCanvasElement | null = null; const ro = new ResizeObserver(() => { if (c.clientWidth !== w || c.clientHeight !== h) make(); }); ro.observe(c);
    const loop = () => { f = requestAnimationFrame(loop); if (!paint || !bg) return; const s = (performance.now() - zero) / 1000, move = s * MM_PER_S / PX_MM, step = Math.floor(move * 2); setSec(Math.floor(s)); if (step === drawn) return; drawn = step; const r = c.width / w, front = w * .5; g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(bg, 0, 0); g.drawImage(paint, (front + move % (w * .4)) * r - paint.width, 0);
      g.setTransform(r, 0, 0, r, 0, 0); const x0 = front, y = h * .9; g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); for (let mm = 0; mm * 1 / PX_MM + x0 < w * .97; mm++) { const x = x0 + mm / PX_MM; g.moveTo(x, y); g.lineTo(x, y - (mm % 10 ? 5 : 12)); } g.moveTo(x0, y); g.lineTo(w * .97, y); g.stroke(); g.fillStyle = '#ffc30c'; const m = x0 + move % (w * .4); g.beginPath(); g.moveTo(m, y + 2); g.lineTo(m - 6, y + 13); g.lineTo(m + 6, y + 13); g.fill(); };
    f = requestAnimationFrame(loop); return () => { cancelAnimationFrame(f); ro.disconnect(); };
  }, []);
  const line = LINES.filter(l => l[0] <= sec % 300).at(-1)![1];
  return <div className="cb-paint"><canvas ref={canvas} role="img" aria-label="Pintura de un glaciar que avanza a su velocidad real" /><header><b>Glaciar Pine Island, tamaño real</b><span>{num(sec * MM_PER_S, 1)} mm desde que llegó</span></header><p key={line}>{line}</p><small>Dibujo a 4 km por año, medida de 2009. <a href="https://www.washington.edu/news/2021/06/11/edge-of-pine-island-glaciers-ice-shelf-is-ripping-apart-causing-key-antarctic-glacier-to-gain-speed/" target="_blank" rel="noreferrer">Fuente</a></small></div>;
}

function Redes({ arg = 'creadores' }: { arg?: string }) {
  const all = ACCOUNTS[arg], [at, setAt] = useState(0), [held, setHeld] = useState(false); useEffect(() => { if (held) return; const id = setInterval(() => setAt(i => i + 1), 9000); return () => clearInterval(id); }, [held]); const a = all[at % all.length];
  return <div className="cb-redes" onPointerEnter={() => setHeld(true)} onPointerLeave={() => setHeld(false)} onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}><section key={a.name}><h3>{a.name}</h3><p>{a.what}</p><div>{a.links.map(([n, u]) => <a key={n} className="cb-go" href={u} target="_blank" rel="noreferrer">{n}</a>)}</div></section><small>{at % all.length + 1} de {all.length}. Cuentas públicas. Aquí solo va el enlace.</small></div>;
}

export function Screen({ channel, show, now, sound, radio, cams, tell }: { channel: Channel; show: Show; now: number; sound: boolean; radio: Radio; cams: ReturnType<typeof useCameras>; tell: (s: Playing) => void }) {
  if (show.yt || show.list) return <Tube show={show} channel={channel} sound={sound} tell={tell} />;
  if (show.cam) return <Camera show={show} cams={cams} url={channel.url} />;
  if (show.frame) return <Framed show={show} cams={cams} url={channel.url} />;
  switch (show.own) { case 'clima': return <Clima arg={show.arg} now={now} />; case 'mapa': return <Mapa now={now} />; case 'arte': return <Arte arg={show.arg} />; case 'radio': return <RadioScreen radio={radio} arg={show.arg} sound={sound} />; case 'noticias': return <Noticias now={now} />; case 'reels': return <Reels arg={show.arg} sound={sound} />; case 'pintura': return <Pintura />; case 'redes': return <Redes arg={show.arg} />; default: return null; }
}
/** Qué emisora acompaña a cada canal propio. Reels trae su propia música. */
export const stationOf = (s: Show) => { const id = s.own === 'radio' ? s.arg : s.own && { clima: 'viento', mapa: 'corrientes', arte: 'profundo', noticias: 'colonias', pintura: 'noche', redes: 'satelites', reels: '' }[s.own]; return id ? STATIONS.findIndex(q => q.id === id) : -1; };
