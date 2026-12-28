// SPDX-License-Identifier: AGPL-3.0-or-later
// El ojo de OLEA TV: reconoce lo que se ve en la pantalla, venga de donde venga el canal (también 360°).
// La persona comparte su propia pestaña, el modelo corre en su equipo y la imagen no se guarda ni se envía.
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { countLabels, loadPolarEye, type Box } from '../lib/detect';

export const canSee = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getDisplayMedia && 'chrome' in window && !/Mobi|Android/i.test(navigator.userAgent);
const rest = (ms: number) => new Promise<void>(ok => setTimeout(ok, ms));

export default function TvEye({ screen, channel, english, hold }: { screen: RefObject<HTMLDivElement | null>; channel: string; english: boolean; hold: () => void }) {
  const t = (es: string, en: string) => (english ? en : es), [on, setOn] = useState(false), [say, setSay] = useState(''), [boxes, setBoxes] = useState<Box[] | null>(null), [area, setArea] = useState<DOMRect | null>(null), stream = useRef<MediaStream | null>(null), layer = useRef<HTMLDivElement>(null), now = useRef(channel); now.current = channel;
  const stop = useCallback(() => { stream.current?.getTracks().forEach(q => q.stop()); stream.current = null; setOn(false); setBoxes(null); setSay(''); }, []);
  useEffect(() => stop, [stop]);
  useEffect(() => { setBoxes(null); }, [channel]);
  const start = async () => {
    hold(); let media: MediaStream;
    try { media = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 5 }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' } as DisplayMediaStreamOptions); } catch { setSay(t('Sin permiso para mirar esta pestaña.', 'No permission to look at this tab.')); return; }
    stream.current = media; setOn(true); media.getVideoTracks()[0].addEventListener('ended', stop);
    const video = document.createElement('video'); video.srcObject = media; video.muted = true; await video.play().catch(() => {});
    if ((media.getVideoTracks()[0].getSettings() as { displaySurface?: string }).displaySurface !== 'browser') { stop(); setSay(t('Elige «Esta pestaña».', 'Choose “This tab”.')); return; }
    try {
      setSay(t('Preparando el modelo (unos 150 MB, solo la primera vez)…', 'Preparing the model (about 150 MB, first time only)…')); const look = await loadPolarEye(p => setSay(`${t('Bajando el modelo', 'Downloading the model')} ${p} %`)); setSay(t('Mirando…', 'Looking…'));
      while (stream.current === media) {
        const el = screen.current?.querySelector<HTMLElement>('iframe,canvas,.tv-card') ?? screen.current; if (!el) break; const r = el.getBoundingClientRect(), id = now.current;
        // Se esconden las cajas un instante para no leer nuestras propias marcas.
        if (layer.current) layer.current.style.visibility = 'hidden'; await rest(350); const k = video.videoWidth / window.innerWidth, c = document.createElement('canvas'), f = Math.min(1, 1600 / (r.width * k)); c.width = Math.round(r.width * k * f); c.height = Math.round(r.height * k * f); c.getContext('2d')!.drawImage(video, r.left * k, r.top * k, r.width * k, r.height * k, 0, 0, c.width, c.height); if (layer.current) layer.current.style.visibility = '';
        const found = await look(c); if (stream.current !== media) break; if (now.current === id) { setArea(r); setBoxes(found); setSay(found.length ? countLabels(found).join(', ') : t('Nada que conozca en este cuadro', 'Nothing it knows in this frame')); } await rest(1200);
      }
    } catch { stop(); setSay(t('El modelo no cargó en este equipo.', 'The model did not load on this device.')); }
  };
  if (!canSee()) return <p className="tv-eye-no">{t('Para reconocer en vivo, abre OLEA TV en Chrome o Edge de escritorio.', 'To recognise live, open OLEA TV in desktop Chrome or Edge.')}</p>;
  return <><div className="tv-eye"><button type="button" aria-pressed={on} onClick={() => on ? stop() : void start()}>{on ? t('Dejar de mirar', 'Stop looking') : t('Reconocer lo que veo', 'Recognise what I see')}</button>{say && <output>{say}</output>}</div>
    {area && boxes && <div className="tv-eye-boxes" ref={layer} aria-hidden="true" style={{ left: area.left, top: area.top, width: area.width, height: area.height }}>{boxes.map((b, i) => <i key={i} style={{ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}><span>{b.label} {Math.round(b.score * 100)} %</span></i>)}</div>}</>;
}
