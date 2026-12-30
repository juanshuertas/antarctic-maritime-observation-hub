// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { MORE_CAMERAS } from '../lib/living/more-cameras';
import { KIND_EN, formatTime, type CatalogLayer } from '../lib/living/catalog';
import { showKey, showValue, type Props } from '../lib/living/store';
import { ago } from '../lib/living/bases';
import LivingNearby from './LivingNearby';
import LivingLaw from './LivingLaw';
import { flightradar } from '../lib/living/airfields';
import LivingAround, { type Contact } from './LivingAround';
import FeedTag from './FeedTag';
import SatellitePasses from './SatellitePasses';
import { feedState } from '../lib/living/feed-state';
import type { NearCam } from '../lib/living/stations';

export interface Photo { img: string; by: string; lic: string; url: string }
export interface Hit { layer: CatalogLayer; title: string; props: Props; photo?: Photo; follow?: string; at?: [number, number] }
export interface Picked { lon: number; lat: number; lines: [string, string, string][]; hits: Hit[]; sea?: boolean }

const link = (hit: Hit) => {
  const direct = [hit.props.source_url, hit.props.url, hit.props.page].find(v => typeof v === 'string' && v.startsWith('https://'));
  return String(direct ?? (hit.layer.link?.replace('{i}', String(hit.props.i))) ?? (hit.layer.reference?.startsWith('https://') ? hit.layer.reference : '') ?? '');
};

function Body({ hit, english, times, following, follow }: { hit: Hit; english: boolean; times: Record<string, string>; following: string | null; follow: (id: string | null) => void }) {
  const { layer, props, photo } = hit, url = link(hit);
  const rows = Object.entries(props).filter(([k, v]) => !/^_|thumb_url|media_url|^url$|source_url|^page$|^webcam_url$/.test(k) && v !== null && v !== '' && v !== undefined && !(/^(aircraft|vessels)$/.test(layer.id) && /^(kind|zone|data_freshness|rumbo)$/.test(k)));
  return <>
    {photo && <figure><img key={photo.img} src={photo.img} alt={hit.title} referrerPolicy="no-referrer" onError={e => { e.currentTarget.parentElement!.hidden = true; }} />
      <figcaption>{photo.url.startsWith('https://') ? <a href={photo.url} target="_blank" rel="noreferrer">{photo.by || (english ? 'Author' : 'Autor')}</a> : photo.by} · {photo.lic}{layer.photo && !layer.photo.startsWith('@') || layer.id === 'migrations' ? (english ? ' · photo of the species' : ' · foto de la especie') : ''}</figcaption></figure>}
    <dl>{rows.map(([k, v]) => <div key={k}><dt>{showKey(k)}</dt><dd>{showValue(k, v)}{/timestamp|observed_at/.test(k) ? ` (${ago(v, english)})` : ''}{k === layer.value && layer.unit ? ` ${layer.unit}` : ''}</dd></div>)}
      {hit.at && <div><dt>WGS84</dt><dd>{hit.at[1].toFixed(4)}, {hit.at[0].toFixed(4)}</dd></div>}</dl>
    <p className="living-source"><em>{english ? KIND_EN[layer.kind] : layer.kind}</em> · {[layer.source, formatTime(times[layer.id] ?? layer.time), layer.license].filter(Boolean).join(' · ')}</p>
    {feedState(layer.id, props, { kind: layer.kind, time: layer.time }).utc && <p className="living-source">{english ? 'Data time' : 'Hora del dato'}: {feedState(layer.id, props, { kind: layer.kind, time: layer.time }).utc.replace(/(\d)T(\d.*)Z$/, "$1 $2 UTC")}</p>}
    {layer.note && <p className="living-source">{layer.note}</p>}
    {hit.follow && <button type="button" className="living-follow" aria-pressed={following === hit.follow} onClick={() => follow(following === hit.follow ? null : hit.follow!)}>
      {following === hit.follow ? (english ? 'Stop following' : 'Dejar de seguir') : (english ? 'Follow' : 'Seguir')}</button>}
    {layer.id === 'aircraft' && <><p className="living-source">{english ? 'Between reports the aircraft moves along its last heading and speed, up to 20 minutes. That stretch is estimated. If you follow it, it is checked every 10 seconds.' : 'Entre un reporte y otro, el avión avanza con su último rumbo y velocidad, hasta 20 minutos. Ese tramo es estimado. Si lo sigues, se pregunta por él cada 10 segundos.'}</p>{/^[0-9a-f]{6}$/i.test(String(props.id)) && <a href={`https://adsb.lol/?icao=${props.id}`} target="_blank" rel="noreferrer">{english ? 'Open in adsb.lol' : 'Abrir en adsb.lol'}</a>}</>}
    {flightradar(layer.id, props) && <a href={flightradar(layer.id, props)!} target="_blank" rel="noreferrer">{english ? 'Open in Flightradar24' : 'Abrir en Flightradar24'}</a>}
    {url && <a href={url} target="_blank" rel="noreferrer">{english ? 'See source' : 'Ver fuente'}</a>}
  </>;
}

export default function LivingCard({ picked, english, times, following, follow, close, openSea, openStudio, openCamera, openBridge, canTrack, openTrack, camera, around, choose }: {
  canTrack: (follow?: string) => boolean; openTrack: (follow: string) => void; camera: (lon: number, lat: number) => NearCam | null; around: (lon: number, lat: number, km: number) => Contact[]; choose: (c: Contact) => void;
  openBridge: (id: string) => void; picked: Picked; openSea?: () => void; openStudio: (id: string) => void; openCamera: (key: string) => void; english: boolean; times: Record<string, string>; following: string | null; follow: (id: string | null) => void; close: () => void;
}) {
  const [first, ...rest] = picked.hits, [limit, setLimit] = useState(12);
  const place = `${Math.abs(picked.lat).toFixed(3)}° ${picked.lat < 0 ? 'S' : 'N'}, ${Math.abs(picked.lon).toFixed(3)}° ${picked.lon < 0 ? (english ? 'W' : 'O') : 'E'}`;
  const station = first?.layer.id === 'bases', spot: [number, number] = first?.at ?? [picked.lon, picked.lat], eye = camera(...spot);
  const nearby = <LivingNearby lon={first?.at?.[0] ?? picked.lon} lat={first?.at?.[1] ?? picked.lat} base={station ? first.props : undefined} english={english} />;
  return <aside className="living-card ocean-glass" aria-live="polite">
    <button type="button" className="living-close" onClick={close} aria-label={english ? 'Close' : 'Cerrar'}>×</button>
    <h2>{first ? first.title : place}</h2>
    {first && <p className="living-layer"><FeedTag state={feedState(first.layer.id, first.props, { kind: first.layer.kind, time: first.layer.time })} english={english} /> {english ? first.layer.en : first.layer.es}</p>}
    {station && nearby}
    {first?.layer.id === 'vessels' && Number.isFinite(first.props.speed_kt) && <button type="button" className="living-follow" onClick={() => openBridge(String(first.props.id))}>{english ? 'See it from the bridge' : 'Ver desde el puente'}</button>}
    {first?.layer.id === 'vessels' && MORE_CAMERAS.filter(m => m.ship?.test(first.title)).map(m => <a key={m.name} href={m.url} target="_blank" rel="noreferrer">{english ? 'Live camera on this ship' : 'Cámara en vivo de este barco'}</a>)}
    {canTrack(first?.follow) && <button type="button" className="living-follow" onClick={() => openTrack(first.follow!)}>{english ? 'See it up close in 3D' : 'Verlo de cerca en 3D'}</button>}
    {first && <Body key={first.title + JSON.stringify(first.props).length} hit={first} english={english} times={times} following={following} follow={follow} />}
    {first?.layer.id === 'cameras' && <button type="button" className="living-follow" onClick={() => openCamera(String(first.props.key))}>{english ? 'Open the camera' : 'Abrir la cámara'}</button>}
    {first?.layer.id === 'colombia' && <button type="button" className="living-follow" onClick={() => openStudio(String(first.props.obra))}>{english ? 'See its 4D artwork' : 'Ver su obra 4D'}</button>}
    <LivingLaw lon={first?.at?.[0] ?? picked.lon} lat={first?.at?.[1] ?? picked.lat} english={english} />
    {!station && nearby}
    <LivingAround key={first?.title ?? place} lon={first?.at?.[0] ?? picked.lon} lat={first?.at?.[1] ?? picked.lat} name={first?.title ?? ''} english={english} around={around} choose={choose} camera={camera} />
    {eye && <p><a href={eye.url} target="_blank" rel="noreferrer">{english ? 'Nearest camera' : 'Cámara más cercana'}: {eye.station}</a>, {Math.round(eye.km).toLocaleString(english ? 'en' : 'es-CO')} km. {eye.third ? (english ? 'Published by a third party.' : 'La publica un tercero.') : eye.provider}</p>}
    <SatellitePasses lon={spot[0]} lat={spot[1]} english={english} />
    <h3>{english ? 'At this point' : 'En este punto'}</h3>
    <dl><div><dt>WGS84</dt><dd>{place}</dd></div>{picked.lines.map(([k, v, s]) => <div key={k}><dt>{k}</dt><dd>{v}<small>{s}</small></dd></div>)}</dl>
    {picked.sea && openSea && <button type="button" className="living-follow" onClick={openSea}>{english ? 'See the waves here' : 'Ver el oleaje aquí'}</button>}
    {rest.length > 0 && <><h3>{english ? `Also here (${rest.length})` : `También aquí (${rest.length})`}</h3>
      {rest.slice(0, limit).map((hit, i) => <details key={i} className="living-more"><summary><b>{hit.title}</b> <small>{english ? hit.layer.en : hit.layer.es}</small></summary>
        <Body hit={hit} english={english} times={times} following={following} follow={follow} /></details>)}
      {rest.length > limit && <button type="button" className="living-all" onClick={() => setLimit(limit + 24)}>{english ? 'Show more' : 'Mostrar más'}</button>}</>}
  </aside>;
}
