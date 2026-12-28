// SPDX-License-Identifier: AGPL-3.0-or-later
// Un solo mapa con dos planos: polar y Spilhaus. Mismas capas, misma ficha, mismos reportes.
import { useEffect, useState } from 'react';
import LivingMap, { type Start } from './LivingMap';
import { POLAR, loadSpilhaus, type Frame } from '../lib/living/frame';

export default function LivingAtlas({ plane, english, start, onStartClosed, onSea }: { plane: Frame['id']; english: boolean; start?: Start; onStartClosed?: () => void; onSea?: (lon: number, lat: number, open?: boolean) => void }) {
  const [frame, setFrame] = useState<Frame | null>(plane === 'polar' ? POLAR : null), [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    setFailed(false);
    if (plane === 'polar') setFrame(POLAR);
    else loadSpilhaus().then(f => { if (!gone) setFrame(f); }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [plane]);
  if (failed) return <p role="alert" className="living-alert">{english ? 'The Spilhaus projection could not be loaded.' : 'No se pudo cargar la proyección Spilhaus.'}</p>;
  if (frame?.id !== plane) return <p role="status" className="living-alert">{english ? 'Loading map…' : 'Cargando mapa…'}</p>;
  return <LivingMap key={plane} frame={frame} english={english} start={start} onStartClosed={onStartClosed} onSea={onSea} />;
}
