// SPDX-License-Identifier: AGPL-3.0-or-later
// Láminas que despiertan: la cámara busca el código impreso, calcula la perspectiva con sus cuatro esquinas y
// pone la versión animada encima del papel. Todo pasa en el teléfono: el video no se graba ni se envía.
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import './plain.css';
import './art.css';
import './alive.css';
import { FORMATS, LOOKS, WORKS, codeBox, compose, phrase, type Format } from '../lib/art';
import { earn } from '../lib/achievements';

type P = [number, number];
interface Piece { h: number; box: { x: number; y: number; s: number }; svg?: string; frame?: string }
async function pieceOf(search: string): Promise<Piece | null> {
  const q = new URLSearchParams(search), look = LOOKS.find(l => l.id === q.get('l')) ?? LOOKS[0], format = (q.get('f') ?? 'afiche') in FORMATS ? q.get('f') as Format ?? 'afiche' : 'afiche', seed = Number(q.get('s')) || 1, text = (q.get('t') ?? '').slice(0, 90), e = q.get('e');
  if (e && /^[\w=&.\-%]+$/.test(e)) return { h: 1400, box: codeBox('afiche'), frame: `${import.meta.env.BASE_URL}studio/index.html?${e}` };
  if (q.get('o') === 'frase') return { h: FORMATS[format].h, box: codeBox(format), svg: phrase(text, look, seed, format) };
  const w = WORKS.find(x => x.id === q.get('o')); return w ? { h: FORMATS[format].h, box: codeBox(format), svg: compose(w, await w.load(), look, seed, format, text || w.title).svg } : null;
}
/** Homografía de cuatro puntos del papel a cuatro de la pantalla, como matrix3d. */
export function project(from: P[], to: P[]): string {
  const a: number[][] = []; from.forEach(([x, y], i) => { const [u, v] = to[i]; a.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
  for (let i = 0; i < 8; i++) { let p = i; for (let j = i + 1; j < 8; j++) if (Math.abs(a[j][i]) > Math.abs(a[p][i])) p = j; [a[i], a[p]] = [a[p], a[i]]; for (let j = 0; j < 8; j++) if (j !== i) { const k = a[j][i] / a[i][i]; for (let c = i; c < 9; c++) a[j][c] -= k * a[i][c]; } }
  const h = a.map((r, i) => r[8] / r[i]); return `matrix3d(${[h[0], h[3], 0, h[6], h[1], h[4], 0, h[7], 0, 0, 1, 0, h[2], h[5], 0, 1].map(v => v.toFixed(9)).join(',')})`;
}
export default function AlivePage() {
  const { search } = useLocation(), video = useRef<HTMLVideoElement>(null), layer = useRef<HTMLDivElement>(null), stage = useRef<HTMLDivElement>(null), [piece, setPiece] = useState<Piece | null>(null), [on, setOn] = useState(false), [seen, setSeen] = useState(false), [note, setNote] = useState(''), current = useRef(search), shape = useRef<Piece | null>(null); shape.current = piece;
  useEffect(() => { document.title = 'OLEA · Lámina viva'; if (search) void pieceOf(search).then(setPiece).catch(() => setNote('No se pudieron cargar los datos de esta lámina.')); }, [search]);
  useEffect(() => {
    if (!on) return; let gone = false, frame = 0, stream: MediaStream | null = null, soft: P[] | null = null, lost = 0; const cv = document.createElement('canvas'), g = cv.getContext('2d', { willReadFrequently: true })!;
    void (async () => {
      try {
        const [{ default: jsQR }, s] = await Promise.all([import('jsqr'), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } })]); stream = s; if (gone) { s.getTracks().forEach(t => t.stop()); return; }
        const v = video.current!; v.srcObject = s; await v.play(); setNote('Apunta al código de la lámina.'); let busy = 0;
        const tick = (now: number) => {
          frame = requestAnimationFrame(tick); if (now - busy < 55 || !v.videoWidth) return; busy = now; const k = Math.min(1, 1100 / Math.max(v.videoWidth, v.videoHeight)); cv.width = Math.round(v.videoWidth * k); cv.height = Math.round(v.videoHeight * k); g.drawImage(v, 0, 0, cv.width, cv.height);
          const hit = jsQR(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' });
          if (!hit || !/\/viva\?/.test(hit.data)) { if (++lost > 14) { soft = null; setSeen(false); } return; } lost = 0; const query = hit.data.slice(hit.data.indexOf('?'));
          if (query !== current.current || !shape.current) { current.current = query; void pieceOf(query).then(p => { if (!gone) setPiece(p); }).catch(() => {}); } const p = shape.current; if (!p || !layer.current) return;
          // El video llena la pantalla recortando los bordes: la misma cuenta que object-fit: cover.
          const W = stage.current!.clientWidth, H = stage.current!.clientHeight, z = Math.max(W / cv.width, H / cv.height), at = (q: { x: number; y: number }): P => [(q.x - cv.width / 2) * z + W / 2, (q.y - cv.height / 2) * z + H / 2], l = hit.location, raw = [l.topLeftCorner, l.topRightCorner, l.bottomRightCorner, l.bottomLeftCorner].map(at), jump = soft ? Math.max(...raw.map((q, i) => Math.hypot(q[0] - soft![i][0], q[1] - soft![i][1]))) : 0, mix = !soft || jump > 60 ? 1 : jump > 12 ? .5 : .16; soft = raw.map((q, i) => soft ? [soft[i][0] + (q[0] - soft[i][0]) * mix, soft[i][1] + (q[1] - soft[i][1]) * mix] as P : q);
          const b = p.box; layer.current.style.transform = project([[b.x, b.y], [b.x + b.s, b.y], [b.x + b.s, b.y + b.s], [b.x, b.y + b.s]], soft); setSeen(true); earn('despierta');
        }; frame = requestAnimationFrame(tick);
      } catch { if (!gone) { setOn(false); setNote('No se pudo usar la cámara. Revisa el permiso del navegador.'); } }
    })();
    return () => { gone = true; cancelAnimationFrame(frame); stream?.getTracks().forEach(t => t.stop()); };
  }, [on]);
  const art = piece && (piece.frame ? <iframe title="Obra 4D" src={piece.frame} /> : <div data-alive dangerouslySetInnerHTML={{ __html: piece.svg! }} />);
  return on ? <div ref={stage} className="waking"><video ref={video} muted playsInline /><div ref={layer} className="waking-art" data-on={seen && !!piece || undefined} style={{ width: 1000, height: piece?.h ?? 1400 }}>{art}</div>{!seen && <p role="status">{note || 'Abriendo la cámara…'}</p>}<button type="button" onClick={() => { setOn(false); setSeen(false); setNote(''); }}>Cerrar</button></div>
    : <div className="plain alive-page"><nav><Link to="/laminas">Hacer una lámina</Link><Link to="/observatory">Volver al mapa</Link></nav><div className="alive-two"><div><h1>Láminas que despiertan</h1><p>Abre la cámara y apunta al código de cualquier lámina de OLEA. El dibujo se mueve encima del papel.</p><button type="button" className="plain-main" onClick={() => setOn(true)}>Abrir la cámara</button><p role="status">{note}</p><p className="alive-note">El video se queda en tu teléfono: no se graba ni se envía.</p></div>{piece && <div className="alive-show" style={{ aspectRatio: `1000/${piece.h}` }}>{art}</div>}</div></div>;
}
