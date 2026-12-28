// SPDX-License-Identifier: AGPL-3.0-or-later
// La Sala: las obras cuelgan alrededor de la Antártida. El piso es el mapa, con las corrientes
// reales moviéndose; en un evento, la música cambia su brillo y su ritmo.
import { useEffect, useRef, useState } from 'react';
import { earn } from '../lib/achievements';
import * as THREE from 'three';
import QRCode from 'qrcode';
import { VIEWS, WORKS, loadMedium, random } from '../lib/living/painting';
import { samplePlane } from '../lib/living/flow';
import { toPolar } from '../lib/polar-smoc-field';
import { EMPTY, FRIENDLY, decode, encode, ics, longDate, poster, type Show } from '../lib/living/events';

const BASE = import.meta.env.BASE_URL, HALF = 4_524_000, FLOOR = 9, WALL = 12.5, SAVED = 'olea:show:v1';
interface Piece { image: string; title: string; note: string; at: [number, number]; act: string }
const SEA_AT: [string, string, string, number, number][] = [['peninsula', 'charcoal', 'Península y Livingston', -61, -63], ['gerlache', 'slate', 'Estrecho de Gerlache', -62.5, -64.5], ['shetland', 'umber', 'Shetland del Sur', -59, -62], ['ross', 'slate', 'Mar de Ross', -175, -75], ['weddell', 'alabaster', 'Mar de Weddell', -45, -72], ['cap', 'umber', 'Todo el casquete', 0, -90]];
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const PIECES: Piece[] = [
  ...WORKS.map(w => ({ image: `fluido-${w.id}`, title: w.title, note: w.medium === 'corriente' ? 'Corriente del mar' : 'Viento', at: [VIEWS[w.view].lon, VIEWS[w.view].lat] as [number, number], act: `cuadro:${w.id}` })),
  ...SEA_AT.map(([id, palette, title, lon, lat]) => ({ image: `mar-${id}`, title, note: 'Obra 4D', at: [lon, lat] as [number, number], act: `region=${id}&palette=${palette}&t=0.55` })),
  ...ROMAN.map((r, i) => ({ image: `exp-${i + 1}`, title: `${r} Expedición de Colombia`, note: 'Obra 4D', at: [-61, -63] as [number, number], act: `expedition=${i + 1}&t=0.7` })),
];
const file = (text: string, name: string, type: string) => { const u = URL.createObjectURL(new Blob([text], { type })), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
const asData = async (path: string) => { const b = await fetch(BASE + path).then(r => r.blob()); return new Promise<string>(ok => { const f = new FileReader(); f.onload = () => ok(String(f.result)); f.readAsDataURL(b); }); };

export default function GalleryHall({ english, open, close }: { english: boolean; open: (act: string) => void; close: () => void }) {
  const t = (es: string, en: string) => (english ? en : es), host = useRef<HTMLDivElement>(null), engine = useRef({ go: (_: number) => {}, listen: (_: AnalyserNode | null) => {} }); // eslint-disable-line @typescript-eslint/no-unused-vars
  const invited = useRef(decode(/[#&]e=([\w-]+)/.exec(location.hash)?.[1] ?? '')).current;
  const [at, setAt] = useState(-1), [show, setShow] = useState<Show>(() => { if (invited) return invited; try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') }; } catch { return EMPTY; } }), [panel, setPanel] = useState<'' | 'evento' | 'musica'>(''), [live, setLive] = useState(!!invited), [note, setNote] = useState(''), [sound, setSound] = useState('');
  const audio = useRef<{ ctx: AudioContext; stop: () => void } | null>(null), piece = PIECES[at];

  useEffect(() => {
    const el = host.current!, gl = new THREE.WebGLRenderer({ antialias: true }); gl.setPixelRatio(Math.min(2, devicePixelRatio)); el.prepend(gl.domElement);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(58, 1, .1, 80); scene.background = new THREE.Color('#04070f');
    const loader = new THREE.TextureLoader(), trash: { dispose: () => void }[] = [], keep = <T extends { dispose: () => void }>(x: T) => { trash.push(x); return x; };
    const tex = (path: string, on?: () => void) => { const x = keep(loader.load(BASE + path, on)); x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; };
    // Piso: el mapa entero, dentro de un anillo oscuro.
    const map = new THREE.Mesh(keep(new THREE.CircleGeometry(FLOOR, 160)), keep(new THREE.MeshBasicMaterial({ map: tex('data/science/antartida_hielo.webp') }))); map.rotation.x = -Math.PI / 2; scene.add(map);
    const ring = new THREE.Mesh(keep(new THREE.RingGeometry(FLOOR, WALL + 3, 160)), keep(new THREE.MeshBasicMaterial({ color: '#0a1120' }))); ring.rotation.x = -Math.PI / 2; ring.position.y = -.01; scene.add(ring);
    const wall = new THREE.Mesh(keep(new THREE.CylinderGeometry(WALL + .3, WALL + .3, 6, 160, 1, true)), keep(new THREE.MeshBasicMaterial({ color: '#0d1526', side: THREE.BackSide }))); wall.position.y = 3; scene.add(wall);
    const floorAt = (lon: number, lat: number): [number, number] => { const [x, y] = toPolar(lon, lat); return [x / HALF * FLOOR, -y / HALF * FLOOR]; };
    // La luz de cada cuadro: un degradado pintado detrás, sin luces que calcular.
    const gc = document.createElement('canvas'); gc.width = gc.height = 256; const gg = gc.getContext('2d')!, gr = gg.createRadialGradient(128, 100, 8, 128, 128, 128); gr.addColorStop(0, '#6d86b4'); gr.addColorStop(.55, '#22304f'); gr.addColorStop(1, '#0d152600'); gg.fillStyle = gr; gg.fillRect(0, 0, 256, 256); const glow = keep(new THREE.CanvasTexture(gc)); glow.colorSpace = THREE.SRGBColorSpace;
    const frames: THREE.Mesh[] = [], glows: THREE.MeshBasicMaterial[] = [], square = keep(new THREE.PlaneGeometry(2.35, 2.35)), back = keep(new THREE.PlaneGeometry(2.55, 2.55)), halo = keep(new THREE.PlaneGeometry(4.6, 5.4));
    PIECES.forEach((p, i) => {
      const a = i / PIECES.length * Math.PI * 2, g = new THREE.Group(); g.position.set(Math.sin(a) * WALL, 2.05, -Math.cos(a) * WALL); g.lookAt(0, 2.05, 0);
      const lamp = keep(new THREE.MeshBasicMaterial({ map: glow, transparent: true, depthWrite: false })); glows.push(lamp); const h = new THREE.Mesh(halo, lamp); h.position.z = -.12; g.add(h);
      const b = new THREE.Mesh(back, keep(new THREE.MeshBasicMaterial({ color: '#05080f' }))); b.position.z = -.02; g.add(b);
      const m = new THREE.Mesh(square, keep(new THREE.MeshBasicMaterial({ map: tex(`studio/galeria/${p.image}.webp`) }))); m.userData.i = i; g.add(m); frames.push(m); scene.add(g);
    });
    const thread = new THREE.Line(keep(new THREE.BufferGeometry()), keep(new THREE.LineBasicMaterial({ color: '#ffd54a', transparent: true, opacity: .9 }))), pin = new THREE.Mesh(keep(new THREE.SphereGeometry(.09, 20, 14)), keep(new THREE.MeshBasicMaterial({ color: '#ffd54a' }))); thread.visible = pin.visible = false; scene.add(thread, pin);
    // Corrientes reales sobre el piso.
    const N = matchMedia('(max-width:767px)').matches ? 9000 : 22000, pos = new Float32Array(N * 3), col = new Float32Array(N * 3), px = new Float64Array(N), py = new Float64Array(N), life = new Float32Array(N), rnd = random(7), out = new Float64Array(2); let field: Awaited<ReturnType<typeof loadMedium>>['field'] | null = null, gone = false;
    const born = (i: number) => { const r = 4_200_000 * Math.sqrt(rnd()), a = rnd() * 6.2831853; px[i] = r * Math.sin(a); py[i] = r * Math.cos(a); life[i] = 2 + rnd() * 6; };
    for (let i = 0; i < N; i++) { born(i); pos[i * 3 + 1] = -5; }
    const dots = keep(new THREE.BufferGeometry()); dots.setAttribute('position', new THREE.BufferAttribute(pos, 3)); dots.setAttribute('color', new THREE.BufferAttribute(col, 3)); const dotMat = keep(new THREE.PointsMaterial({ size: .035, vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false })), sea = new THREE.Points(dots, dotMat); sea.frustumCulled = false; scene.add(sea);
    void loadMedium('corriente').then(r => { if (!gone) field = r.field; }).catch(() => {});
    let yaw = 0, pitch = -.24, sel = -1, analyser: AnalyserNode | null = null, bins = new Uint8Array(0), bass = 0, mid = 0; const eye = new THREE.Vector3(0, 3.6, 6.5), want = eye.clone(); let wantYaw = 0, wantPitch = -.24;
    const turnTo = (a: number) => { wantYaw = yaw + Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw)); };
    const go = (i: number) => {
      sel = i; thread.visible = pin.visible = i >= 0; if (i < 0) { want.set(0, 3.6, 6.5); turnTo(0); wantPitch = -.24; return; }
      const a = i / PIECES.length * Math.PI * 2, d = WALL - (cam.aspect < 1 ? 5.2 : 3.6), [fx, fz] = floorAt(...PIECES[i].at); want.set(Math.sin(a) * d, 2.05, -Math.cos(a) * d); turnTo(-a); wantPitch = cam.aspect < 1 ? -.16 : 0;
      pin.position.set(fx, .1, fz); thread.geometry.setFromPoints([new THREE.Vector3(fx, .1, fz), new THREE.Vector3(Math.sin(a) * (WALL - .05), .8, -Math.cos(a) * (WALL - .05))]);
    };
    engine.current = { go, listen: a => { analyser = a; if (a) bins = new Uint8Array(a.frequencyBinCount); } };
    const size = () => { const { clientWidth: w, clientHeight: h } = el; gl.setSize(w, h, false); cam.aspect = w / Math.max(1, h); cam.fov = cam.aspect < 1 ? 72 : 58; cam.updateProjectionMatrix(); }, watch = new ResizeObserver(size); watch.observe(el); size();
    // Arrastrar mira alrededor; tocar un cuadro lleva hasta él.
    let drag: { x: number; y: number; yaw: number; pitch: number; moved: boolean } | null = null; const ray = new THREE.Raycaster();
    const down = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, yaw: wantYaw, pitch: wantPitch, moved: false }; gl.domElement.setPointerCapture(e.pointerId); };
    const move = (e: PointerEvent) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; if (Math.hypot(dx, dy) > 5) drag.moved = true; if (drag.moved) { wantYaw = drag.yaw + dx * .004; wantPitch = Math.max(-1.35, Math.min(.5, drag.pitch + dy * .003)); } };
    const up = (e: PointerEvent) => { if (drag && !drag.moved) { const r = gl.domElement.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2((e.clientX - r.left) / r.width * 2 - 1, 1 - (e.clientY - r.top) / r.height * 2), cam); const hit = ray.intersectObjects(frames)[0]; if (hit) setAt(hit.object.userData.i); } drag = null; };
    gl.domElement.addEventListener('pointerdown', down); gl.domElement.addEventListener('pointermove', move); gl.domElement.addEventListener('pointerup', up);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches; let last = performance.now(), frame = 0;
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick); const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now;
      if (analyser) { analyser.getByteFrequencyData(bins); const hz = analyser.context.sampleRate / analyser.fftSize, mean = (lo: number, hi: number) => { let s = 0, n = 0; for (let i = Math.floor(lo / hz); i <= hi / hz; i++) { s += bins[i] ?? 0; n++; } return s / n / 255; }; const b = mean(35, 140), m = mean(400, 2600); bass += (b - bass) * Math.min(1, dt * (b > bass ? 9 : 3)); mid += (m - mid) * Math.min(1, dt * 4); } else { bass *= .97; mid *= .97; }
      const k = still ? 1 : 1 - Math.exp(-dt * 3.2); eye.lerp(want, k); yaw += (wantYaw - yaw) * k; pitch += (wantPitch - pitch) * k;
      if (analyser && sel < 0 && !drag && !still) wantYaw += dt * (.02 + bass * .06);
      cam.position.copy(eye); cam.rotation.set(pitch, yaw, 0, 'YXZ');
      if (field && !still) { const speed = 260_000 * (1 + bass * 5); for (let i = 0; i < N; i++) { life[i] -= dt; if (life[i] <= 0 || !samplePlane(field, px[i], py[i], out) || Math.hypot(px[i], py[i]) > 4_300_000) { born(i); pos[i * 3 + 1] = -5; continue; } px[i] += out[0] * speed * dt; py[i] += out[1] * speed * dt; const v = Math.min(1, Math.hypot(out[0], out[1]) / .45), fade = Math.min(1, life[i]) * (.35 + v * .65) * (.75 + bass * .9), warm = mid * v; pos[i * 3] = px[i] / HALF * FLOOR; pos[i * 3 + 1] = .03 + bass * v * 1.5; pos[i * 3 + 2] = -py[i] / HALF * FLOOR; col[i * 3] = fade * (.25 + warm * 1.6); col[i * 3 + 1] = fade * (.75 - warm * .3); col[i * 3 + 2] = fade * (.95 - warm * .2); } dots.attributes.position.needsUpdate = dots.attributes.color.needsUpdate = true; dotMat.size = .035 + bass * .05; }
      // Cambios suaves: nada destella.
      glows.forEach((g, i) => { const base = sel < 0 || sel === i ? 1 : .45, v = base * (1 + mid * .7); g.color.lerp(new THREE.Color(v + bass * .5, v, v + mid * .4), Math.min(1, dt * 4)); });
      gl.render(scene, cam);
    };
    frame = requestAnimationFrame(tick);
    return () => { gone = true; cancelAnimationFrame(frame); watch.disconnect(); trash.forEach(x => x.dispose()); gl.dispose(); gl.domElement.remove(); audio.current?.stop(); };
  }, []);
  useEffect(() => { engine.current.go(at); }, [at]);
  useEffect(() => { const key = (e: KeyboardEvent) => { if ((e.target as HTMLElement).closest('input,textarea,select')) return; if (e.key === 'ArrowRight') setAt(i => (i + 1) % PIECES.length); else if (e.key === 'ArrowLeft') setAt(i => (i <= 0 ? PIECES.length : i) - 1); else if (e.key === 'Escape' && !document.fullscreenElement) { if (at >= 0) setAt(-1); else close(); } }; addEventListener('keydown', key); return () => removeEventListener('keydown', key); }, [at, close]);

  const listen = async (from: File | 'mic') => {
    audio.current?.stop(); setSound('');
    try {
      const ctx = new AudioContext(), a = ctx.createAnalyser(); a.fftSize = 2048; a.smoothingTimeConstant = .7; let stop = () => {};
      if (from === 'mic') { const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }); ctx.createMediaStreamSource(s).connect(a); stop = () => s.getTracks().forEach(x => x.stop()); setSound(t('Escuchando la mezcla. No se graba nada.', 'Listening to the mix. Nothing is recorded.')); }
      else { const u = URL.createObjectURL(from), p = new Audio(u); p.loop = true; const s = ctx.createMediaElementSource(p); s.connect(a); a.connect(ctx.destination); await p.play(); stop = () => { p.pause(); URL.revokeObjectURL(u); }; setSound(from.name); }
      await ctx.resume(); engine.current.listen(a); setAt(-1); audio.current = { ctx, stop: () => { stop(); void ctx.close(); engine.current.listen(null); audio.current = null; } };
    } catch { setSound(t('No se pudo usar ese sonido. Revisa el permiso del micrófono o prueba otro archivo.', 'That sound could not be used. Check microphone permission or try another file.')); }
  };
  const put = (p: Partial<Show>) => { const n = { ...show, ...p }; if (n.friendly) n.adults = true; setShow(n); setLive(false); try { localStorage.setItem(SAVED, JSON.stringify(n)); } catch { /* sin guardar */ } };
  const ready = !!show.title.trim() && !!show.date && !!show.time, link = () => `${location.origin}${BASE}observatory?ver=sala#e=${encode(show)}`;
  const need = () => { if (!ready) { setNote(t('Faltan el nombre, la fecha o la hora.', 'Name, date or time is missing.')); return false; } return true; };
  const share = async () => { if (!need()) return; const url = link(); setLive(true); try { if (navigator.share && matchMedia('(pointer:coarse)').matches) await navigator.share({ title: show.title, url }); else { await navigator.clipboard.writeText(url); setNote(t('Enlace copiado. Quien lo abra entra a la sala con tu evento.', 'Link copied. Whoever opens it enters the hall with your event.')); } } catch { setNote(url); } };
  const print = async () => { if (!need()) return; const w = window.open('', '_blank'); const [art, font, qr] = await Promise.all([asData(`studio/galeria/${(piece ?? PIECES[0]).image}.webp`), asData('fonts/Jost-Variable.woff2'), QRCode.toDataURL(link(), { errorCorrectionLevel: 'L', margin: 1, width: 700 })]), html = poster(show, { art, font, qr }); if (w) { w.document.write(html); w.document.close(); } else file(html, 'OLEA_cartel.html', 'text/html'); };
  const input = (label: string, key: 'title' | 'date' | 'time' | 'place' | 'city' | 'artists' | 'organizer', type = 'text', max = 120) => <label className="report-field">{label}<input type={type} value={show[key]} maxLength={max} onChange={e => put({ [key]: e.target.value })} /></label>;
  return <div className="hall" role="dialog" aria-modal="true" aria-label={t('Sala de arte', 'Art hall')} ref={host}>
    <header><h2>{live && show.title ? show.title : t('Sala Antártica', 'Antarctic Hall')}</h2><button type="button" aria-pressed={panel === 'evento'} onClick={() => setPanel(panel === 'evento' ? '' : 'evento')}>{t('Crear evento', 'Create event')}</button><button type="button" aria-pressed={panel === 'musica'} onClick={() => setPanel(panel === 'musica' ? '' : 'musica')}>{t('Modo DJ', 'DJ mode')}</button><button type="button" onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : host.current?.requestFullscreen())}>{t('Pantalla completa', 'Full screen')}</button><button type="button" onClick={close}>{t('Salir', 'Leave')}</button></header>
    {live && show.title && at < 0 && !panel && <section className="hall-card hall-event"><b>{longDate(show, english)}, {show.time}</b><p>{[show.place, show.city].filter(Boolean).join(', ')}</p><p>{show.artists}</p>{(show.friendly || show.adults) && <small>{show.friendly ? FRIENDLY : t('Solo mayores de 18.', 'Adults only (18+).')}</small>}<button type="button" onClick={() => file(ics(show, link()), 'OLEA_evento.ics', 'text/calendar')}>{t('Agregar al calendario', 'Add to calendar')}</button></section>}
    {panel === 'evento' && <form className="hall-side" onSubmit={e => e.preventDefault()}><h3>{t('Tu evento', 'Your event')}</h3>{input(t('Nombre', 'Name'), 'title', 'text', 80)}<div className="hall-two">{input(t('Fecha', 'Date'), 'date', 'date')}{input(t('Hora', 'Time'), 'time', 'time')}</div>{input(t('Lugar', 'Venue'), 'place')}{input(t('Ciudad', 'City'), 'city', 'text', 60)}{input(t('DJs y artistas', 'DJs and artists'), 'artists', 'text', 300)}{input(t('Organiza', 'Organiser'), 'organizer')}
      <label className="hall-check"><input type="checkbox" checked={show.adults} disabled={show.friendly} onChange={e => put({ adults: e.target.checked })} />{t('Solo mayores de 18', 'Adults only (18+)')}</label><label className="hall-check"><input type="checkbox" checked={show.friendly} onChange={e => put({ friendly: e.target.checked })} />420 friendly</label>{show.friendly && <p className="living-source">{FRIENDLY}</p>}
      <label className="hall-check"><input type="checkbox" checked={show.earth} onChange={e => put({ earth: e.target.checked })} />{t('Quiero sumarlo a Earth Night', 'I want to join Earth Night')}</label>{show.earth && <p className="living-source">{t('Earth Night es de DJs For Climate Action y se hace en la semana del Día de la Tierra. Regístrate y pide permiso para usar su nombre en', 'Earth Night is run by DJs For Climate Action in Earth Day week. Register, and ask before using their name, at')} <a href="https://www.djs4ca.com/" target="_blank" rel="noreferrer">djs4ca.com</a>. {t('OLEA no es socio de ellos.', 'OLEA is not their partner.')}</p>}
      <div className="living-buttons"><button type="button" className="living-main" onClick={() => { earn('fiesta'); void share(); }}>{t('Compartir enlace', 'Share link')}</button><button type="button" onClick={() => void print()}>{t('Cartel', 'Poster')}</button><button type="button" onClick={() => { if (need()) file(ics(show, link()), 'OLEA_evento.ics', 'text/calendar'); }}>{t('Calendario', 'Calendar')}</button></div><p role="status" className="living-source">{note || t('Nada se publica: el evento viaja dentro del enlace.', 'Nothing is published: the event travels inside the link.')}</p></form>}
    {panel === 'musica' && <section className="hall-side"><h3>{t('Modo DJ', 'DJ mode')}</h3><p>{t('Los bajos aceleran y levantan las corrientes del océano. Los medios cambian su color.', 'Bass speeds up and lifts the ocean currents. Mids change their colour.')}</p><div className="living-buttons"><button type="button" className="living-main" onClick={() => void listen('mic')}>{t('Escuchar mi mezcla', 'Listen to my mix')}</button><label className="hall-file">{t('Elegir una canción', 'Choose a track')}<input type="file" accept="audio/*" onChange={e => { const f = e.target.files?.[0]; if (f) void listen(f); }} /></label>{sound && <button type="button" onClick={() => { audio.current?.stop(); setSound(''); }}>{t('Detener', 'Stop')}</button>}</div><p role="status" className="living-source">{sound || t('Conecta la salida de la consola a la entrada de audio del computador y proyecta en pantalla completa.', 'Feed the mixer output to the computer audio input and project in full screen.')}</p></section>}
    {piece && !panel && <section className="hall-card"><b>{piece.title}</b><small>{piece.note}</small><button type="button" onClick={() => open(piece.act)}>{t('Abrir la obra', 'Open the piece')}</button></section>}
    <nav aria-label={t('Recorrido', 'Tour')}><button type="button" onClick={() => setAt(i => (i <= 0 ? PIECES.length : i) - 1)}>{t('Anterior', 'Previous')}</button><button type="button" onClick={() => setAt(-1)} disabled={at < 0}>{t('Ver el mapa', 'See the map')}</button><button type="button" onClick={() => setAt(i => (i + 1) % PIECES.length)}>{t('Siguiente', 'Next')}</button></nav></div>;
}
