// SPDX-License-Identifier: AGPL-3.0-or-later
// Cajas en vivo sobre un video o una foto. A las personas se las tapa; no se cuentan ni se guardan.
import { useEffect, useRef, useState } from 'react';
import { Memory, countLabels, loadDetector, type Reading } from '../lib/detect';

const COLORS: Record<string, string> = { ave: '#98ccfe', barco: '#ffd370', avión: '#f1a7cf', vehículo: '#ffb87e', animal: '#b0e889' };
export default function AutoLabels({ media, onRead }: { media: React.RefObject<HTMLVideoElement | null>; onRead?: (r: Reading) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), tell = useRef(onRead); tell.current = onRead; const [state, setState] = useState('Descargando el modelo, unos 15 MB la primera vez…'), [seen, setSeen] = useState<string[]>([]);
  useEffect(() => {
    let gone = false, timer = 0; const memory = new Memory(), small = document.createElement('canvas');
    const paint = (r: Reading) => {
      const c = canvas.current, v = media.current; if (!c || !v) return; const { clientWidth: W, clientHeight: H } = v, dpr = Math.min(2, devicePixelRatio), k = Math.min(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k, ox = (W - w) / 2, oy = (H - h) / 2; c.width = W * dpr; c.height = H * dpr; const g = c.getContext('2d')!; g.scale(dpr, dpr);
      for (const p of r.people) { const x = ox + p.x * w, y = oy + p.y * h, q = document.createElement('canvas'); q.width = 7; q.height = 9; q.getContext('2d')!.drawImage(v, p.x * v.videoWidth, p.y * v.videoHeight, p.w * v.videoWidth, p.h * v.videoHeight, 0, 0, 7, 9); g.imageSmoothingEnabled = false; g.drawImage(q, x, y, p.w * w, p.h * h); }
      g.font = '600 13px system-ui'; g.textBaseline = 'middle';
      for (const t of memory.firm) { const x = ox + t.x * w, y = oy + t.y * h, color = COLORS[t.label] ?? '#fff', text = `${t.label} ${Math.round(t.score * 100)} %`, s = Math.min(16, t.w * w / 3, t.h * h / 3), X = x + t.w * w, Y = y + t.h * h; g.strokeStyle = color; g.lineWidth = 2.5; g.beginPath(); for (const [a, b, dx, dy] of [[x, y, 1, 1], [X, y, -1, 1], [X, Y, -1, -1], [x, Y, 1, -1]]) { g.moveTo(a + dx * s, b); g.lineTo(a, b); g.lineTo(a, b + dy * s); } g.stroke(); const tw = g.measureText(text).width + 10, ty = Math.max(oy, y - 21); g.fillStyle = '#040a2ee0'; g.fillRect(x, ty, tw, 19); g.fillStyle = color; g.fillText(text, x + 5, ty + 10); }
    };
    loadDetector(p => { if (!gone) setState(`Descargando el modelo: ${p} %`); }).then(detect => {
      if (gone) return; setState('');
      const loop = async () => {
        if (gone) return; const v = media.current, start = performance.now();
        if (v?.videoWidth && !document.hidden) { const k = Math.min(1, 640 / v.videoWidth); small.width = Math.round(v.videoWidth * k); small.height = Math.round(v.videoHeight * k); small.getContext('2d')!.drawImage(v, 0, 0, small.width, small.height); try { const { boxes, people } = await detect(small); if (gone) return; memory.update(boxes); const r = { tracks: memory.firm, people, ms: performance.now() - start }; paint(r); setSeen(countLabels(memory.firm)); tell.current?.(r); } catch { setState('El modelo no pudo leer este cuadro.'); } }
        timer = window.setTimeout(() => void loop(), Math.max(60, (performance.now() - start) * .35));
      }; void loop();
    }).catch(() => { if (!gone) setState('No se pudo descargar el modelo. Hace falta red la primera vez.'); });
    return () => { gone = true; clearTimeout(timer); };
  }, [media]);
  return <><canvas ref={canvas} aria-hidden="true" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }} /><p role="status" className="auto-note">{state || (seen.length ? seen.join(', ') : 'Nada reconocido todavía')}</p></>;
}
