// SPDX-License-Identifier: AGPL-3.0-or-later
// Las cuatro funciones que dependen del aparato, probadas con el mismo código que usan de verdad. Nada se envía.
import { useEffect, useRef, useState } from 'react';
import Nacar from './Nacar';
import { askMotion, openPhoto, screenTurn, soundOf, startTake, tiltOf, whyNot, type Take } from '../lib/device';
import { countLabels, loadPolarEye } from '../lib/detect';
import { loadDepth } from '../lib/depth';
import { readFace } from '../lib/reels/face';

type State = { ok: boolean | null; text: string };
const NAMES = { rostro: 'Grabarte con la cámara', nacar: 'Nácar al inclinar', escaner: 'Escáner 3D', vuelta: 'Reconocer en 360' }, KEYS = Object.keys(NAMES) as (keyof typeof NAMES)[];
const secs = (ms: number) => `${(ms / 1000).toLocaleString('es-CO', { maximumFractionDigits: 1 })} s`;
export default function PhoneCheck() {
  const [all, setAll] = useState<Partial<Record<keyof typeof NAMES, State>>>({}), [busy, setBusy] = useState(''), [lens, setLens] = useState<MediaStream | null>(null), [face, setFace] = useState(''), [copied, setCopied] = useState(''), [tilting, setTilting] = useState(false), take = useRef<Take | null>(null), map = useRef<HTMLCanvasElement>(null), off = useRef<(() => void)[]>([]);
  const put = (k: keyof typeof NAMES, ok: boolean | null, text: string) => setAll(a => ({ ...a, [k]: { ok, text } }));
  useEffect(() => { const stops = off.current; return () => { take.current?.stream.getTracks().forEach(t => t.stop()); stops.forEach(f => f()); }; }, []);
  useEffect(() => () => { if (face) URL.revokeObjectURL(face); }, [face]);

  const record = async () => {
    setBusy('rostro'); const ctx = new AudioContext(); void ctx.resume().catch(() => {});
    try { put('rostro', null, 'Di algo durante tres segundos…'); const t = take.current = await startTake(true, 3); setLens(t.stream); const { file, sound } = await t.done; setLens(null); put('rostro', null, 'Leyendo lo grabado…'); const inside = await soundOf(ctx, file), voice = inside ?? await soundOf(ctx, sound), pics = await readFace(file).catch(() => null), n = pics?.frames.length ?? 0; if (pics) setFace(URL.createObjectURL(pics.frames[n >> 1]));
      put('rostro', n >= 20 && !!voice, `${n} cuadros${voice ? ` y ${secs(voice.duration * 1000)} de sonido${inside ? '' : ', leído aparte'}` : ', sin sonido'}. ${file.type.split(';')[0]}, ${(file.size / 1e6).toFixed(1)} MB.`);
    } catch (e) { setLens(null); put('rostro', false, whyNot(e, true)); } finally { take.current = null; void ctx.close(); setBusy(''); }
  };
  const tilt = async () => {
    const ok = await askMotion(); if (ok !== 'si') { put('nacar', false, ok === 'no' ? 'Falta el permiso de movimiento.' : 'Este aparato no tiene sensor de inclinación.'); return; } setTilting(true); let n = 0, a = [999, -999], b = [999, -999], shown = 0, done = false; const t0 = performance.now();
    const read = (e: DeviceOrientationEvent) => { if (e.beta === null || e.gamma === null) return; n++; const q = tiltOf(e.beta, e.gamma, screenTurn()); a = [Math.min(a[0], q.side), Math.max(a[1], q.side)]; b = [Math.min(b[0], q.front), Math.max(b[1], q.front)]; done ||= a[1] - a[0] > 20 && b[1] - b[0] > 20; const now = performance.now(); if (now - shown < 200) return; shown = now; put('nacar', done || null, `${Math.round(q.side)}° de lado y ${Math.round(q.front)}° de frente, ${Math.round(n / Math.max(.2, (now - t0) / 1000))} lecturas por segundo. ${done ? 'La luz debe seguir tu mano.' : 'Inclínalo hacia los lados y hacia ti.'}`); };
    addEventListener('deviceorientation', read); const wait = setTimeout(() => { if (!n) put('nacar', false, 'El sensor no entregó lecturas.'); }, 3000); off.current.push(() => { clearTimeout(wait); removeEventListener('deviceorientation', read); });
  };
  const scan = async () => {
    setBusy('escaner'); let stream: MediaStream | null = null, turns = 0; const count = (e: DeviceOrientationEvent) => { if (e.alpha !== null) turns++; }, motion = await askMotion(); addEventListener('deviceorientation', count); const v = document.createElement('video');
    try { put('escaner', null, 'Abriendo la cámara de atrás…'); if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error(), { name: 'NoMedia' }); stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } } }); setLens(stream); v.muted = true; v.playsInline = true; v.srcObject = stream; await v.play(); await new Promise(r => setTimeout(r, 900));
      const c = document.createElement('canvas'), k = 392 / Math.max(v.videoWidth, v.videoHeight); c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k); c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height); stream.getTracks().forEach(t => t.stop()); setLens(null);
      put('escaner', null, 'Trayendo el modelo…'); let depth; try { depth = await loadDepth(p => put('escaner', null, `Bajando el modelo: ${p} %`)); } catch { put('escaner', false, 'El modelo no bajó o no cabe en este aparato.'); return; } put('escaner', null, 'Midiendo la profundidad…'); await depth(c); const t = performance.now(), { data, w, h } = await depth(c), ms = performance.now() - t; let lo = Infinity, hi = -Infinity; for (const x of data) { if (x < lo) lo = x; if (x > hi) hi = x; }
      const m = map.current!; m.width = w; m.height = h; m.hidden = false; const g = m.getContext('2d')!, img = g.createImageData(w, h); for (let i = 0; i < w * h; i++) { const q = (data[i] - lo) / (hi - lo || 1); img.data.set([255 * Math.min(1, q * 1.6), 60 + 170 * q, 255 * (1 - q), 255], i * 4); } g.putImageData(img, 0, 0);
      const gl = !!document.createElement('canvas').getContext('webgl2'); put('escaner', hi > lo && gl && turns > 0, `Profundidad en ${secs(ms)} con ${depth.way()}. ${turns ? 'Giroscopio activo.' : motion === 'no' ? 'Falta el permiso de movimiento.' : 'Sin giroscopio: solo queda una vista.'}${gl ? '' : ' No puede dibujar la nube.'}`);
    } catch (e) { put('escaner', false, whyNot(e, true).replace('la cámara y el micrófono', 'la cámara')); } finally { stream?.getTracks().forEach(t => t.stop()); v.srcObject = null; setLens(null); removeEventListener('deviceorientation', count); setBusy(''); }
  };
  const lap = async (f?: File) => {
    if (!f) return; setBusy('vuelta'); try { put('vuelta', null, 'Abriendo la foto…'); let c: HTMLCanvasElement; try { c = await openPhoto(f); } catch { put('vuelta', false, 'Este navegador no pudo abrir esa foto.'); return; }
      const wide = c.width / c.height >= 1.9; put('vuelta', null, 'Trayendo el modelo…'); const look = await loadPolarEye(p => put('vuelta', null, `Bajando el modelo: ${p} %`)), t = performance.now(), found = await look(c, { step: (i, n) => put('vuelta', null, `Leyendo la vista ${i + 1} de ${n}`) }); put('vuelta', wide, `${wide ? '' : 'Esa foto no es 360 ni panorámica. '}${countLabels(found).join(', ') || 'Nada que conozca en esa foto'}, en ${secs(performance.now() - t)}. Foto leída a ${c.width} × ${c.height}. Modelo ${look.small ? 'chico' : 'grande'}.`);
    } catch { put('vuelta', false, 'El modelo no cargó en este aparato.'); } finally { setBusy(''); }
  };
  const report = () => `OLEA, prueba del teléfono, ${new Date().toISOString()}\n${KEYS.map(k => `${NAMES[k]}: ${all[k] ? `${all[k]!.ok ? 'BIEN' : all[k]!.ok === false ? 'FALLA' : 'A MEDIAS'}. ${all[k]!.text}` : 'sin probar'}`).join('\n')}\n${navigator.userAgent}`;
  const copy = async () => { try { await navigator.clipboard.writeText(report()); setCopied('Copiado. Pégalo en el chat.'); } catch { setCopied(report()); } };
  const row = (k: keyof typeof NAMES, hint: string, act: React.ReactNode, extra?: React.ReactNode) => <li data-ok={all[k]?.ok ?? undefined}><div><h3>{NAMES[k]}{typeof all[k]?.ok === 'boolean' && <b className="check-mark">{all[k]!.ok ? 'Bien' : 'Falla'}</b>}</h3><p role="status">{all[k]?.text ?? hint}</p>{extra}</div>{act}</li>, go = (name: string, k: string, f: () => void) => <button type="button" className="plain-main" disabled={!!busy} onClick={f}>{busy === k ? 'Un momento' : name}</button>;
  return <section className="check"><ul className="sensors">
    {row('rostro', 'Graba tres segundos y revisa imagen y sonido.', go('Grabar', 'rostro', () => void record()), busy === 'rostro' && lens ? <Lens stream={lens} mirror /> : face && <img src={face} alt="Un cuadro de tu prueba" />)}
    {row('nacar', 'Inclina el teléfono y mira la luz.', go('Probar', 'nacar', () => void tilt()), tilting && <div className="check-nacar"><Nacar size={360} /></div>)}
    {row('escaner', 'Mide la profundidad de lo que tengas al frente. Baja un modelo de 27 a 50 MB.', go('Escanear', 'escaner', () => void scan()), <>{busy === 'escaner' && lens && <Lens stream={lens} />}<canvas ref={map} hidden aria-label="Mapa de profundidad" /></>)}
    {row('vuelta', 'Abre una foto 360 o panorámica de tu galería.', <label className="plain-main check-file" data-off={!!busy || undefined}>Elegir foto<input type="file" accept="image/*" disabled={!!busy} onChange={e => { void lap(e.target.files?.[0]); e.target.value = ''; }} /></label>)}
  </ul><div className="plain-row"><button type="button" className="plain-main plain-more" onClick={() => void copy()} disabled={!Object.keys(all).length}>Copiar resultado</button></div>{copied && <pre role="status">{copied}</pre>}</section>;
}
const Lens = ({ stream, mirror }: { stream: MediaStream; mirror?: boolean }) => <video className="check-lens" data-mirror={mirror || undefined} autoPlay muted playsInline aria-label="Tu cámara" ref={v => { if (v && v.srcObject !== stream) { v.srcObject = stream; void v.play().catch(() => {}); } }} />;
