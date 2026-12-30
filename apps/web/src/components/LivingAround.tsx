// SPDX-License-Identifier: AGPL-3.0-or-later
// Qué hay alrededor, de 25 a 1.000 km. Solo cuenta lo que está en las capas prendidas.
import { useEffect, useState } from 'react';
import { wind } from '../lib/living/live-planes';
import type { Hit } from './LivingCard';
import FeedTag from './FeedTag';
import { feedState } from '../lib/living/feed-state';
import type { NearCam } from '../lib/living/stations';
export interface Contact { key: string; km: number; bearing: number; x: number; y: number; hit: Hit }
const REACH = [25, 50, 100, 250, 500, 1000];
export default function LivingAround({ lon, lat, name, english, around, choose, camera }: { camera: (lon: number, lat: number) => NearCam | null; lon: number; lat: number; name: string; english: boolean; around: (lon: number, lat: number, km: number) => Contact[]; choose: (c: Contact) => void }) {
  const t = (es: string, en: string) => (english ? en : es), [km, setKm] = useState(0), [list, setList] = useState<Contact[]>([]);
  useEffect(() => { if (!km) return; const look = () => setList(around(lon, lat, km).filter(c => !(c.km < 60 && c.hit.title === name))); look(); const id = setInterval(look, 5000); return () => clearInterval(id); }, [km, lon, lat, name]); // eslint-disable-line react-hooks/exhaustive-deps
  return <section className="living-around"><h3>{t('Qué hay cerca', 'What is nearby')}</h3>
    <div className="living-buttons" role="group" aria-label={t('Distancia', 'Distance')}>{REACH.map(r => <button key={r} type="button" aria-pressed={km === r} onClick={() => setKm(km === r ? 0 : r)}>{r.toLocaleString(english ? 'en' : 'es-CO')} km</button>)}</div>
    {km > 0 && (list.length ? <ul>{list.slice(0, 40).map(c => <li key={c.key}><button type="button" onClick={() => choose(c)}><b>{c.hit.title}</b><small>{english ? c.hit.layer.en : c.hit.layer.es} · {c.km < 10 ? c.km.toFixed(1) : Math.round(c.km)} km {t('al', 'to the')} {wind(c.bearing, english)} <FeedTag state={feedState(c.hit.layer.id, c.hit.props, { kind: c.hit.layer.kind, time: c.hit.layer.time })} english={english} /></small></button>{c.hit.at && camera(...c.hit.at) && <a href={camera(...c.hit.at)!.url} target="_blank" rel="noreferrer">{t('Cámara', 'Camera')} {camera(...c.hit.at)!.station}, {Math.round(camera(...c.hit.at)!.km).toLocaleString(english ? 'en' : 'es-CO')} km</a>}</li>)}</ul> : <p>{t('Nada en las capas prendidas.', 'Nothing in the layers that are on.')}</p>)}
    {list.length > 40 && km > 0 && <p>{t(`Y ${list.length - 40} más.`, `And ${list.length - 40} more.`)}</p>}</section>;
}
