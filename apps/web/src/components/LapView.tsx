// SPDX-License-Identifier: AGPL-3.0-or-later
// La vuelta entera, desenrollada, con lo que reconoce el modelo. También abre fotos 360 propias o de un enlace que lo permita.
import { useEffect, useRef, useState } from 'react';
import { countLabels, loadPolarEye, type Box } from '../lib/detect';

export interface Lap { image: string; ratio: number; boxes: Box[]; title: string; note: string; done?: number }
export const simpleNote = (english: boolean) => english ? ' This device uses the small model: it only knows birds, vessels, aircraft and vehicles.' : ' Este equipo usa el modelo chico: solo conoce aves, barcos, aviones y vehículos.';
/** Tapa a una persona en la imagen. Solo se usa para eso. */
export const coverPerson = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) => { const q = document.createElement('canvas'); q.width = 4; q.height = 5; q.getContext('2d')!.drawImage(g.canvas, x, y, w, h, 0, 0, 4, 5); g.imageSmoothingEnabled = false; g.drawImage(q, x, y, w, h); g.imageSmoothingEnabled = true; };
export function LapView({ lap, english, close }: { lap: Lap; english: boolean; close: () => void }) {
  const t = (es: string, en: string) => (english ? en : es), found = countLabels(lap.boxes);
  return <section className="tv-lap" aria-label={lap.title}><header><h3>{lap.title}</h3><button type="button" onClick={close}>{t('Quitar', 'Dismiss')}</button></header>
    <div className="tv-lap-roll" tabIndex={0} role="group" aria-label={t('Imagen de la vuelta. Se desplaza hacia los lados.', 'Picture of the lap. It scrolls sideways.')}><div style={{ aspectRatio: String(lap.ratio) }}><img src={lap.image} alt="" />{lap.boxes.flatMap((b, i) => (b.x + b.w > 1 ? [b.x, b.x - 1] : [b.x]).map(x => <i key={`${i}${x}`} style={{ left: `${x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` }}><span>{b.label} {Math.round(b.score * 100)} %</span></i>))}</div></div>
    <p role="status"><b>{lap.done !== undefined ? lap.note : found.length ? found.join(', ') : t('Nada que conozca en toda la imagen', 'Nothing it knows in the whole picture')}</b>{lap.done === undefined && <> {lap.note}</>}</p></section>;
}

export function OwnPanorama({ from, english, close }: { from: Blob | string; english: boolean; close: () => void }) {
  const t = (es: string, en: string) => (english ? en : es), [lap, setLap] = useState<Lap | null>(null), [bad, setBad] = useState(''), live = useRef(0);
  useEffect(() => {
    const mine = ++live.current, ok = () => mine === live.current; setLap(null); setBad('');
    void (async () => {
      let blob: Blob; try { if (typeof from === 'string') { const r = await fetch(from, { credentials: 'omit', referrerPolicy: 'no-referrer' }); if (!r.ok) throw new Error(); blob = await r.blob(); } else blob = from; } catch { if (ok()) setBad(t('Esa página no permite leer su foto desde aquí. Descárgala, si tienes permiso, y ábrela como archivo.', 'That site does not allow reading its picture from here. Download it, if you may, and open it as a file.')); return; }
      let bitmap: ImageBitmap; try { bitmap = await createImageBitmap(blob); } catch { if (ok()) setBad(t('Ese archivo no es una foto que se pueda abrir.', 'That file is not a picture that can be opened.')); return; }
      const k = Math.min(1, 4096 / bitmap.width), c = document.createElement('canvas'); c.width = Math.round(bitmap.width * k); c.height = Math.round(bitmap.height * k); const g = c.getContext('2d', { willReadFrequently: true })!; g.drawImage(bitmap, 0, 0, c.width, c.height); bitmap.close(); const base: Lap = { image: c.toDataURL('image/jpeg', .85), ratio: c.width / c.height, boxes: [], title: t('Tu foto', 'Your picture'), note: t('Preparando el modelo…', 'Preparing the model…'), done: 0 }; if (!ok()) return; setLap(base);
      try { const look = await loadPolarEye(p => ok() && setLap({ ...base, note: `${t('Bajando el modelo', 'Downloading the model')}: ${p} %` })), people: Box[] = [], boxes = await look(c, { step: (i, n) => ok() && setLap({ ...base, note: `${t('Leyendo la vista', 'Reading view')} ${i + 1} ${t('de', 'of')} ${n}` }), cover: b => people.push(b) }); if (!ok()) return;
        for (const b of people) coverPerson(g, b.x * c.width, b.y * c.height, b.w * c.width, b.h * c.height); setLap({ ...base, image: people.length ? c.toDataURL('image/jpeg', .85) : base.image, boxes, done: undefined, note: t('Candidatos sin confirmar. La foto no salió de tu equipo.', 'Unconfirmed candidates. The picture never left your device.') + (look.small ? simpleNote(english) : '') }); } catch { if (ok()) setBad(t('El modelo no cargó en este equipo.', 'The model did not load on this device.')); }
    })(); return () => { live.current++; };
  }, [from]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="tv-own">{bad ? <section className="tv-lap"><header><h3>{t('No se pudo', 'Not possible')}</h3><button type="button" onClick={close}>{t('Quitar', 'Dismiss')}</button></header><p role="alert">{bad}</p></section> : lap ? <LapView lap={lap} english={english} close={close} /> : <p role="status" className="tv-wait">{t('Abriendo la foto…', 'Opening the picture…')}</p>}</div>;
}
