// SPDX-License-Identifier: AGPL-3.0-or-later
// Lista sincronizada con el mapa: lo que hay a la vista. Al elegir algo, el mapa se centra ahí.
import { useEffect, useMemo, useState } from 'react';
import { DATA, type Props } from '../lib/living/store';
import { ANY_BASE, ago, countryKey, type BaseFilter, type TrafficFilter } from '../lib/living/bases';
import { formatTime } from '../lib/living/catalog';
import type { Hit } from './LivingCard';

export interface FeedItem { key: string; kind: 'base' | 'traffic' | 'photo'; hit: Hit; x: number; y: number; time?: string }
export interface TrackStatus { run_utc: string; data_status: 'fresh' | 'stale' | 'empty'; data_generated_utc: string | null; coverage_note: string; providers: { provider: string; status: string; count: number; detail?: string }[] }
const STATUS: Record<string, [string, string]> = { ok: ['activo', 'active'], sin_clave: ['requiere clave en entorno', 'needs a key'], error: ['no respondió', 'did not respond'], sin_detecciones: ['activo, sin detecciones', 'active, nothing detected'] };

interface Flight { aeropuerto: string; sentido: 'llegada' | 'salida'; vuelo: string; aerolinea?: string; otro?: string; otro_iata?: string; hora_local: string; hora_estimada?: string; estado?: string }
interface Board { status: string; data_utc: string | null; places: Record<string, string>; flights: Flight[] }
const FLYING: Record<string, [string, string]> = { landed: ['aterrizó', 'landed'], cancelled: ['cancelado', 'cancelled'], incident: ['con novedad', 'incident'], diverted: ['desviado', 'diverted'] };
/** Vuelos de las dos ciudades desde donde se sale al hielo. La copia es diaria: solo se dicen estados que ya no cambian, nunca «en vuelo». */
function Gateways({ english }: { english: boolean }) {
  const [board, setBoard] = useState<Board | null>(null), t = (es: string, en: string) => (english ? en : es);
  useEffect(() => { let gone = false; fetch(DATA + 'live/flight_board.json').then(r => r.ok ? r.json() : null).then(d => { if (!gone && Array.isArray(d?.flights)) setBoard(d); }).catch(() => {}); return () => { gone = true; }; }, []);
  if (!board) return null;
  return <details><summary>{t('Vuelos en Punta Arenas y Ushuaia', 'Flights at Punta Arenas and Ushuaia')}</summary>
    {!board.flights.some(f => f.hora_local >= String(board.data_utc).slice(0, 10)) ? <p>{board.status === 'sin_clave' ? t('Falta la clave de Aviationstack.', 'The Aviationstack key is missing.') : t('Aviationstack no trajo vuelos en la última consulta.', 'Aviationstack returned no flights last time.')}</p>
      : <ul className="living-board">{board.flights.filter(f => f.hora_local >= String(board.data_utc).slice(0, 10)).map(f => <li key={f.aeropuerto + f.sentido + f.vuelo + f.hora_local}><b>{f.vuelo}</b> {f.sentido === 'llegada' ? `${f.otro ?? f.otro_iata ?? '?'} → ${board.places[f.aeropuerto]}` : `${board.places[f.aeropuerto]} → ${f.otro ?? f.otro_iata ?? '?'}`}<small>{[f.hora_local.slice(5).replace('T', ' '), f.hora_estimada && f.hora_estimada !== f.hora_local ? `${t('ajustada', 'revised')} ${f.hora_estimada.slice(11)}` : '', f.estado && FLYING[f.estado]?.[english ? 1 : 0], f.aerolinea].filter(Boolean).join(' · ')}</small></li>)}</ul>}
    {board.data_utc && <p className="living-source">{t('Copia del', 'Copy from')} {formatTime(board.data_utc)}. {t('Hora local de cada aeropuerto.', 'Local time at each airport.')} <a href="https://aviationstack.com/" target="_blank" rel="noreferrer">Aviationstack</a></p>}</details>;
}

export default function LivingFeed({ items, bases, base, traffic, status, english, setBase, setTraffic, choose, close }: {
  items: FeedItem[]; bases: Props[]; base: BaseFilter; traffic: TrafficFilter; status: TrackStatus | null; english: boolean;
  setBase: (f: BaseFilter) => void; setTraffic: (f: TrafficFilter) => void; choose: (item: FeedItem) => void; close: () => void;
}) {
  const t = (es: string, en: string) => (english ? en : es);
  const [kind, setKind] = useState<'all' | FeedItem['kind']>('all'), [connectors, setConnectors] = useState<{ name: string; status: string }[] | null>(null);
  useEffect(() => { let gone = false; fetch(DATA + 'live/media_status.json').then(r => r.ok ? r.json() : null).then(d => { if (!gone && d) setConnectors(d.connectors); }).catch(() => {}); return () => { gone = true; }; }, []);
  const options = (key: string, map = (v: unknown) => String(v ?? '')) => [...new Set(bases.map(p => map(p[key])))].filter(Boolean).sort((a, b) => a.localeCompare(b, 'es'));
  const countries = useMemo(() => options('pais', countryKey), [bases]); // eslint-disable-line react-hooks/exhaustive-deps
  const select = (label: string, value: string, list: string[], set: (v: string) => void) => <label>{label}<select value={value} onChange={e => set(e.target.value)}><option value="">{t('Todos', 'All')}</option>{list.map(v => <option key={v}>{v}</option>)}</select></label>;
  const check = (label: string, value: boolean, set: (v: boolean) => void) => <label className="living-check"><input type="checkbox" checked={value} onChange={e => set(e.target.checked)} />{label}</label>;
  const shown = items.filter(i => kind === 'all' || i.kind === kind), changed = JSON.stringify(base) !== JSON.stringify(ANY_BASE);
  return <aside className="living-feed ocean-glass" aria-label={t('A la vista', 'In view')}>
    <button type="button" className="living-close" onClick={close} aria-label={t('Cerrar', 'Close')}>×</button>
    <h2>{t('A la vista', 'In view')} <small>{shown.length}</small></h2>
    <div className="living-buttons">{([['all', 'Todo', 'All'], ['base', 'Bases', 'Stations'], ['traffic', 'Tráfico', 'Traffic'], ['photo', 'Fotos', 'Photos']] as const).map(([k, es, en]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)}>{english ? en : es}</button>)}</div>
    {(kind === 'all' || kind === 'base') && <details><summary>{t('Filtrar bases', 'Filter stations')}{changed ? ' ·' : ''}</summary><div className="living-filters">
      {select(t('País', 'Country'), base.country, countries, v => setBase({ ...base, country: v }))}{select(t('Tipo', 'Type'), base.type, options('tipo'), v => setBase({ ...base, type: v }))}
      {select(t('Temporada', 'Season'), base.season, options('temporada'), v => setBase({ ...base, season: v }))}{select(t('Estado', 'Status'), base.state, options('estado'), v => setBase({ ...base, state: v }))}
      {check(t('Solo con cámara', 'With camera only'), base.webcam, v => setBase({ ...base, webcam: v }))}{check(t('Con vecinas a 30 km o menos', 'With neighbours within 30 km'), base.neighbours, v => setBase({ ...base, neighbours: v }))}
      {check(t('Con ZAEP o pingüino emperador cerca', 'Near an ASPA or emperor penguins'), base.protected_, v => setBase({ ...base, protected_: v }))}
      {changed && <button type="button" className="living-all" onClick={() => setBase(ANY_BASE)}>{t('Quitar filtros', 'Clear filters')}</button>}</div></details>}
    {(kind === 'all' || kind === 'traffic') && <><div className="living-filters">{<label>{t('Tráfico', 'Traffic')}<select value={traffic} onChange={e => setTraffic(e.target.value as TrafficFilter)}>
      <option value="all">{t('Todos', 'All')}</option><option value="aircraft">{t('Aviones', 'Aircraft')}</option><option value="vessel">{t('Barcos', 'Vessels')}</option><option value="antarctic">{t('Solo al sur de 60° S', 'South of 60° S only')}</option><option value="gateway">{t('Corredor 50°–60° S', '50°–60° S corridor')}</option></select></label>}</div>
      <p className="living-source">{status ? <>{t('Última corrida', 'Last run')}: {formatTime(status.run_utc)}{status.data_status === 'stale' && status.data_generated_utc ? ` · ${t('sin detecciones nuevas; se muestran las de', 'nothing new; showing those from')} ${formatTime(status.data_generated_utc)}` : ''}<br />
        {status.providers.map(p => `${p.provider}: ${(STATUS[p.status] ?? [p.status, p.status])[english ? 1 : 0]}`).join(' · ')}</> : t('El colector de aviones y barcos aún no ha publicado datos.', 'The aircraft and vessel collector has not published data yet.')}<br />Data delivered by <a href="https://www.barentswatch.no" target="_blank" rel="noreferrer">BarentsWatch</a> · NLOD 2.0, Kystverket · <a href="https://openwaters.io/ais/" target="_blank" rel="noreferrer">Open Waters</a> · adsb.lol, ODbL 1.0 · <a href="https://adsb.fi/" target="_blank" rel="noreferrer">adsb.fi</a></p><Gateways english={english} /></>}
    <ul>{shown.slice(0, 80).map(i => <li key={i.key}><button type="button" onClick={() => choose(i)}>
      {i.hit.photo ? <img src={i.hit.photo.img.replace(/\/medium\./, '/square.').replace(/width=\d+/, 'width=120')} alt="" loading="lazy" referrerPolicy="no-referrer" onError={e => { e.currentTarget.style.visibility = 'hidden'; }} /> : <span aria-hidden="true" />}
      <span><b>{i.hit.title}</b><small>{i.kind === 'base' ? [i.hit.props.pais, i.hit.props.temporada, i.hit.props.webcam_url ? t('cámara', 'camera') : ''].filter(Boolean).join(' · ') : i.kind === 'traffic' ? [i.hit.props.source, ago(i.time, english)].filter(Boolean).join(' · ') : [i.hit.props.date ?? i.hit.props.taken, i.hit.photo?.by].filter(Boolean).join(' · ')}</small></span></button></li>)}</ul>
    {!shown.length && <p>{t('Nada en esta parte del mapa. Aleja o cambia el filtro.', 'Nothing in this part of the map. Zoom out or change the filter.')}</p>}
    <details><summary>{t('Qué no se puede ver', 'What cannot be seen')}</summary>
      <p>{t('Solo 15 bases tienen cámara, y dependen de la luz, el clima y el satélite.', 'Only 15 stations have a camera, and they depend on light, weather and satellite.')}</p>
      <p>{status?.coverage_note ?? t('Hay muy pocos receptores de aviones y barcos al sur de 60° S.', 'There are very few aircraft and vessel receivers south of 60° S.')}</p>
      <p>{t('Instagram y Snapchat no ofrecen búsqueda pública por ubicación.', 'Instagram and Snapchat offer no public location search.')}</p>
      <p>{t('Las bases salen del catálogo COMNAP de 2024, comparado con Wikidata.', 'Stations come from the 2024 COMNAP catalogue, checked against Wikidata.')}</p>
      {(connectors ?? [{ name: 'Windy Webcams', status: 'sin_clave' }, { name: 'YouTube', status: 'sin_clave' }, { name: 'Mapillary', status: 'sin_clave' }]).map(c => <p key={c.name}>{c.name}: {(STATUS[c.status] ?? [c.status, c.status])[english ? 1 : 0]}</p>)}</details>
  </aside>;
}
