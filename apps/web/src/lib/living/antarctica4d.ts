// SPDX-License-Identifier: AGPL-3.0-or-later
// Lo que se ve en la Antártida en 4D y de dónde sale. Aquí solo se leen productos publicados: nada se
// rellena. Lo que no trae posición no entra; lo que no trae fecha no late con el calendario.
import { toPolar } from '../polar-smoc-field';
import { fetchOpenVessels } from '../open-vessel-feed';
import { isoDayOfYear } from '../fluid-migration-engine';
import { MORE_CAMERAS } from './more-cameras';
import type { GlyphName } from './catalog';
import { feedState, type FeedState } from './feed-state';
import { slug } from './stations';
import type { Target } from './track';

export const DATA = `${import.meta.env.BASE_URL}data/`, SPAN = 4.524e6, M = 1e-6, RISE = 26e-6, QUAKE = 6e-6, RIM = 4.25;
const TRAFFIC = 'https://raw.githubusercontent.com/juanshuertas/antarctic-maritime-observation-hub/olea-traffic/aircraft.geojson';

/** Piso del mapa: 0 superficie, 1 fondo marino y lecho, 2 subsuelo. */
export type Floor = 0 | 1 | 2;
export type Kind = 'foto' | 'camara' | 'base' | 'turismo' | 'ciencia' | 'trafico' | 'animal' | 'pesca' | 'historia' | 'fondo' | 'roca' | 'sismo';
export interface Item { kind: Kind; id: string; title: string; lines: string[]; x: number; y: number; z: number; floor: Floor; glyph: GlyphName; size: number; beam: number; doy: number; rank: number; image?: string; page?: string; credit?: string; free?: boolean; cam?: string; tint?: string; /** contacto real que se puede seguir de cerca */ track?: Target }
/** Lo rastreado, lo catalogado y lo que es dibujo o modelo no se mezclan: cada ficha lo dice. */
export const stateOf = (s: Item): FeedState => s.track && s.track.kind !== 'site' ? feedState(s.track.layer, { ...s.track.props, timestamp_utc: s.track.time }) : { tag: 'FIXED', utc: s.lines.map(l => /\d{4}-\d\d-\d\d/.exec(l)?.[0]).find(Boolean) ?? '', ageS: null };
const num = (v: unknown) => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
export const KINDS: { id: Kind; es: string; en: string; tint: string; glyph: GlyphName }[] = [
  { id: 'base', es: 'Bases', en: 'Stations', tint: '#ffb03a', glyph: 'square' },
  { id: 'turismo', es: 'Turismo', en: 'Tourism', tint: '#ff7a4d', glyph: 'diamond' },
  { id: 'ciencia', es: 'Ciencia', en: 'Science', tint: '#4df0b4', glyph: 'cross' },
  { id: 'trafico', es: 'Barcos y aviones', en: 'Ships and aircraft', tint: '#ffffff', glyph: 'ship' },
  { id: 'camara', es: 'Cámaras', en: 'Cameras', tint: '#4fe3ff', glyph: 'camera' },
  { id: 'foto', es: 'Fotos', en: 'Photos', tint: '#ff9be0', glyph: 'circle' },
  { id: 'animal', es: 'Animales', en: 'Animals', tint: '#ffe14d', glyph: 'circle' },
  { id: 'pesca', es: 'Kril y pesca', en: 'Krill and fishing', tint: '#ff5f8f', glyph: 'drop' },
  { id: 'historia', es: 'Historia', en: 'History', tint: '#d8b98c', glyph: 'star' },
  { id: 'fondo', es: 'Vida del fondo', en: 'Seafloor life', tint: '#ff8c42', glyph: 'triangle' },
  { id: 'roca', es: 'Rocas y fallas', en: 'Rocks and faults', tint: '#c9a2ff', glyph: 'diamond' },
  { id: 'sismo', es: 'Sismos', en: 'Earthquakes', tint: '#ff4b3e', glyph: 'ring' },
];

type P = Record<string, unknown>;
interface Feature { geometry: { type: string; coordinates: never }; properties: P }
export interface Ink { kind: Kind; floor: Floor; tint: string; path: [number, number][] }
export interface Ground { surface: (x: number, y: number) => number; bed: (x: number, y: number) => number }

export async function gather(ground: Ground, t: (es: string, en: string) => string, signal: AbortSignal, put: (items: Item[], ink?: Ink[]) => void) {
  const get = (p: string) => fetch(p.startsWith('http') ? p : DATA + p, { signal }).then(r => r.ok ? r.json() : null).catch(() => null), n = (v: unknown) => Number(v).toLocaleString(t('es-CO', 'en')), text = (v: unknown) => v === null || v === undefined ? '' : String(v).trim();
  const features = async (p: string) => ((await get(p))?.features ?? []) as Feature[], known = new Set<string>();
  const make = (kind: Kind, floor: Floor, lon: number, lat: number, more: Partial<Item> & { id: string }): Item[] => {
    if (!(lat <= -50) || known.has(kind + more.id)) return []; known.add(kind + more.id);
    const [x, y] = toPolar(lon, lat), k = KINDS.find(q => q.id === kind)!; if (Math.hypot(x, y) * M > RIM) return [];
    return [{ kind, floor, title: '', lines: [], glyph: k.glyph, size: 8, beam: 0, doy: -1, rank: 0, x: x * M, z: -y * M, y: (floor ? ground.bed(x, y) : Math.max(0, ground.surface(x, y))) * RISE, ...more }];
  };
  const at = (f: Feature) => f.geometry.coordinates as unknown as [number, number, number?], lines = (f: Feature) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates) as unknown as [number, number][][];
  const day = (iso: string) => /^\d{4}-\d\d-\d\d/.test(iso) ? isoDayOfYear(iso) : -1, free = (l: string) => /^(cc0|public|pd)/i.test(l), limit = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
  const jobs: Promise<void>[] = [
    features('bases_antarticas_olea.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties, open = p.temporada === 'Todo el año'; return make('base', 0, at(f)[0], at(f)[1], { id: text(p.base), title: text(p.nombre_oficial ?? p.base), lines: [text(p.pais), [p.tipo, p.temporada].map(text).filter(Boolean).join(' · '), p.anio ? `${t('Desde', 'Since')} ${text(p.anio)}` : ''], credit: 'COMNAP', size: open ? 11 : 8, beam: open ? .2 : .09, rank: open ? 5 : 2, track: { key: `b-${slug(text(p.base))}`, kind: 'site', id: slug(text(p.base)), title: text(p.base), lon: at(f)[0], lat: at(f)[1], km: 0, heading: null, speedKt: null, time: '', layer: 'bases', props: p } }); }))),
    features('verified_layers/iaato_visited_sites.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties, v = Number(p.visitas) || 0; return make('turismo', 0, at(f)[0], at(f)[1], { id: text(p.nombre) + at(f), title: text(p.nombre), lines: [text(p.region), `${n(v)} ${t('visitas registradas', 'recorded visits')}`], credit: 'IAATO, Quantarctica 4', size: 3.5 + Math.min(6, Math.sqrt(v) / 26), beam: Math.min(.24, Math.sqrt(v) / 700), rank: Math.min(4, v / 9000) }); }))),
    features('verified_layers/cruise_stops_planned.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties; return make('turismo', 0, at(f)[0], at(f)[1], { id: 'c' + text(p.nombre), title: text(p.nombre), lines: [t('Escala anunciada de crucero', 'Announced cruise stop'), text(p.operador)], page: text(p.url), credit: t('Página del operador', 'Operator’s page'), glyph: 'ship', size: 8, rank: 1 }); }))),
    features('verified_layers/colombia_expeditions.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties; return make('ciencia', 0, at(f)[0], at(f)[1], { id: 'co' + text(p.nombre) + at(f), title: text(p.nombre), lines: [text(p.buque), `${t('Temporada', 'Season')} ${text(p.temporada)}`], page: text(p.source_url), credit: 'CCO, CIOH/DIMAR', glyph: 'star', size: 9, beam: .1, doy: day(text(p.fecha_local)), rank: 3, tint: '#ffd400' }); }))),
    features('verified_layers/scientific_drilling_iodp.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties; return make('ciencia', 1, at(f)[0], at(f)[1], { id: 'io' + text(p.name), title: `${t('Perforación', 'Drilling')} · ${text(p.name)}`, lines: [`${t('Expedición', 'Expedition')} ${text(p.expedicion)}`, p.penetracion_m ? `${n(p.penetracion_m)} m ${t('bajo el fondo', 'below the seafloor')}` : ''], page: text(p.url), credit: 'IODP', glyph: 'drill', size: 8, beam: -Number(p.penetracion_m || 0) * RISE, rank: 2 }); }))),
    get('science/argo_columns.json').then(d => put(((d?.columns ?? []) as { wmo: string; lat: number; lon: number; time_utc: string; levels: number[][] }[]).flatMap(c => { const deep = c.levels[c.levels.length - 1]?.[0] ?? 0; return make('ciencia', 0, c.lon, c.lat, { id: 'ar' + c.wmo, title: `${t('Boya Argo', 'Argo float')} ${c.wmo}`, lines: [`${c.time_utc.slice(0, 10)}`, `${t('Midió hasta', 'Measured down to')} ${n(Math.round(deep))} dbar`, `${t('Agua arriba', 'Water at the top')}: ${c.levels[0]?.[1].toLocaleString(t('es-CO', 'en'), { maximumFractionDigits: 1 })} °C`], page: 'https://doi.org/10.17882/42182', credit: 'Argo, CC BY 4.0', glyph: 'drop', size: 7, beam: -deep * RISE, doy: day(c.time_utc), rank: 1, tint: '#8fe8ff' }); }))),
    Promise.all([features('live/tracks.geojson'), fetchOpenVessels(86_400).then(q => q.data.features as unknown as Feature[]).catch(() => []), features(TRAFFIC)]).then(([mine, open, planes]) => {
      const fleet = [...mine.filter(f => f.properties.kind === 'vessel'), ...open], hour = Date.now() - 36e5, when = (p: P) => text(p.timestamp_utc ?? p.timestamp ?? p.observed_at), head = (v: unknown) => { const h = num(v); return h !== null && h <= 360 ? h : null; };
      put([...fleet.flatMap(f => { const p = f.properties; return make('trafico', 0, at(f)[0], at(f)[1], { id: text(p.id ?? p.mmsi), title: text(p.name) || `${t('Barco', 'Ship')} ${text(p.id ?? p.mmsi)}`, lines: [t('Barco, posición AIS', 'Ship, AIS position'), when(p).slice(0, 16).replace('T', ' ') + ' UTC', p.speed_kt ? `${n(p.speed_kt)} kt` : ''], credit: text(p.source), glyph: 'ship', size: 14, beam: .16, rank: 6, track: { key: `v${text(p.id ?? p.mmsi)}`, kind: 'ship', id: text(p.id ?? p.mmsi), title: text(p.name) || `MMSI ${text(p.id ?? p.mmsi)}`, lon: at(f)[0], lat: at(f)[1], km: 0, heading: head(p.heading_deg ?? p.heading ?? p.cog ?? p.course), speedKt: num(p.speed_kt ?? p.sog), time: when(p), layer: 'vessels', props: p } }); }),
        ...[...planes, ...mine.filter(f => f.properties.kind === 'aircraft')].filter(f => Date.parse(when(f.properties)) > hour).flatMap(f => { const p = f.properties; return make('trafico', 0, at(f)[0], at(f)[1], { id: text(p.icao24 ?? p.id), title: text(p.callsign ?? p.registration ?? p.id), lines: [t('Avión, posición ADS-B', 'Aircraft, ADS-B position'), when(p).slice(0, 16).replace('T', ' ') + ' UTC'], credit: 'adsb.lol, ODbL', glyph: 'plane', size: 14, beam: -.1, rank: 6, tint: '#67e8f9', track: { key: `p${text(p.icao24 ?? p.id)}`, kind: 'plane', id: text(p.icao24 ?? p.id), title: text(p.callsign ?? p.registration ?? p.id), lon: at(f)[0], lat: at(f)[1], km: (num(p.altitude_ft) ?? (num(p.alt_m) ?? 0) / .3048) * .0003048, heading: head(p.heading ?? p.heading_deg), speedKt: num(p.speed_kts ?? p.speed_kt), time: when(p), layer: 'aircraft', props: p } }).map(s => ({ ...s, y: s.y + .12 })); })]);
      put(MORE_CAMERAS.flatMap(q => { const v = q.ship && fleet.find(f => q.ship!.test(text(f.properties.name))), c = q.at ?? (v && at(v)); return c ? make('camara', 0, c[0], c[1], { id: q.name, cam: q.name, title: q.name, lines: [t(q.es, q.en)], page: q.url, credit: q.operator, size: 10, beam: .14, rank: 3 }) : []; }));
    }),
    get('live/ocean/cameras.json').then(d => put(((d?.cameras ?? []) as P[]).filter(q => q.lat !== null).flatMap(q => make('camara', 0, Number(q.lon), Number(q.lat), { id: text(q.key), cam: text(q.key), title: text(q.name), lines: [text(q.image_time_utc).slice(0, 10)], page: text(q.page), credit: text(q.operator), size: 10, beam: .14, rank: 4 })))),
    // Fotos: sin autor a la vista y con 24 horas de espera. El enlace de licencia va siempre.
    Promise.all([get('live/ocean/open_media.json'), features('science/people_photos.geojson')]).then(([recent, people]) => put([
      ...((recent?.items ?? []) as P[]).filter(q => q.lat !== null && q.taken && text(q.taken) <= limit).flatMap(q => make('foto', 0, Number(q.lon), Number(q.lat), { id: text(q.page), title: text(q.scientific_name) || t('Foto de este lugar', 'Photo of this place'), lines: [text(q.taken)], image: text(q.media_url), page: text(q.page), credit: text(q.licence), free: free(text(q.licence)), size: 4, doy: day(text(q.taken)) })),
      ...people.filter(f => !f.properties.approx && f.properties.date && text(f.properties.date) <= limit).flatMap(f => { const q = f.properties; return make('foto', 0, at(f)[0], at(f)[1], { id: text(q.source_url), title: q.origin === 'Wikimedia Commons' ? t('Foto de este lugar', 'Photo of this place') : text(q.title), lines: [text(q.date)], image: text(q.thumb_url), page: text(q.source_url), credit: text(q.license), free: free(text(q.license)), size: 4, doy: day(text(q.date)) }); })])),
    features('verified_layers/fauna_penguins.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties, c = Number(p.count) || 0; return make('animal', 0, at(f)[0], at(f)[1], { id: text(p.id), title: text(p.name), lines: [c ? `${n(c)} ${t(({ nests: 'nidos', chicks: 'pollos', adults: 'adultos' } as Record<string, string>)[text(p.count_type)] ?? '', text(p.count_type))} · ${text(p.season)}` : text(p.season)], credit: text(p.source), size: 3.5 + Math.min(6, Math.sqrt(c) / 60), rank: .5 }); }))),
    features('verified_layers/fauna_whale_pods.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties; return make('animal', 0, at(f)[0], at(f)[1], { id: text(p.id), title: text(p.name), lines: [`${n(p.individual_count)} ${t('juntas', 'together')} · ${text(p.event_date).slice(0, 10)}`], page: text(p.source_url), credit: 'OBIS', size: 4.5, doy: day(text(p.event_date)), tint: '#9f8cff' }); }))),
    features('verified_layers/fauna_krill_swarms.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties; return make('pesca', 0, at(f)[0], at(f)[1], { id: text(p.id), title: t('Kril, densidad alta', 'Krill, high density'), lines: [`${n(Math.round(Number(p.density_ind_m2)))} ${t('por m²', 'per m²')}`, text(p.date)], credit: 'KRILLBASE', size: 5, doy: day(text(p.date).split('/').reverse().join('-')) }); }))),
    features('verified_layers/ccamlr_krill_units.geojson').then(fs => put([], fs.flatMap(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates as unknown[]).flatMap(p => (p as [number, number][][]).map(path => ({ kind: 'pesca' as Kind, floor: 0 as Floor, tint: '#ff5f8f', path })))))),
    features('verified_layers/historic_sites_monuments.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties; return make('historia', 0, at(f)[0], at(f)[1], { id: text(p.numero) + at(f), title: text(p.nombre).replaceAll('"', ''), lines: [`${t('Sitio histórico', 'Historic site')} ${text(p.numero)}`, text(p.a_cargo_de)], credit: t('Secretaría del Tratado Antártico', 'Antarctic Treaty Secretariat'), size: 7, beam: .05, rank: 1 }); }))),
    features('web/geojson/historic_routes.geojson').then(fs => put([], fs.flatMap(f => lines(f).map(path => ({ kind: 'historia' as Kind, floor: 0 as Floor, tint: '#d8b98c', path }))))),
    features('verified_layers/hydrothermal_vents_interridge.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties; return make('fondo', 1, at(f)[0], at(f)[1], { id: text(p.name), title: text(p.name), lines: [t('Fuente hidrotermal', 'Hydrothermal vent'), text(p.region), p.profundidad_max_m ? `${n(p.profundidad_max_m)} m` : ''], credit: 'InterRidge 3.4', size: 11, beam: .1, rank: 4 }); }))),
    features('verified_layers/ccamlr_vme.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties; return make('fondo', 1, at(f)[0], at(f)[1], { id: text(p.nombre), title: text(p.nombre), lines: [t('Corales y esponjas protegidos', 'Protected corals and sponges'), p.profundidad_m ? `${n(p.profundidad_m)} m` : ''], credit: 'CCRVMA', glyph: 'star', size: 7, rank: 1, tint: '#ffc48a' }); }))),
    features('verified_layers/mineral_samples_prr.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties; return make('roca', 1, at(f)[0], at(f)[1], { id: text(p.id), title: text(p.name), lines: [text(p.lugar), text(p.descripcion).slice(0, 110)], page: text(p.url), credit: 'Polar Rock Repository', size: 5 }); }))),
    features('verified_layers/geological_faults_geomap.geojson').then(fs => put([], fs.flatMap(f => lines(f).map(path => ({ kind: 'roca' as Kind, floor: 1 as Floor, tint: '#c9a2ff', path }))))),
    features('verified_layers/tectonic_plate_boundaries.geojson').then(fs => put([], fs.flatMap(f => lines(f).map(path => ({ kind: 'sismo' as Kind, floor: 1 as Floor, tint: '#ff4b3e', path }))))),
    features('web/geojson/seismic_events.geojson').then(fs => put(fs.flatMap(f => { const p = f.properties, km = Number(at(f)[2]), mag = Number(p.mag); return make('sismo', 2, at(f)[0], at(f)[1], { id: text(p.url), title: `${t('Sismo', 'Earthquake')} M ${mag.toLocaleString(t('es-CO', 'en'), { minimumFractionDigits: 1 })}`, lines: [new Date(Number(p.time)).toISOString().slice(0, 10), `${n(Math.round(km))} km ${t('de profundidad', 'deep')}`], page: text(p.url), credit: 'USGS', size: 4 + 2 * Math.max(0, mag - 3), beam: Math.min(km, 200) * 1000 * QUAKE, doy: day(new Date(Number(p.time)).toISOString()), rank: mag > 6 ? 2 : 0 }).map(s => ({ ...s, y: s.y - s.beam })); }))),
  ];
  await Promise.all(jobs.map(j => j.catch(() => {})));
}

/** Celdas del subsuelo: espesor de sedimento (m) y anomalía magnética (nT), en el plano polar. */
export async function underground(signal: AbortSignal) {
  const read = (p: string, key: string) => fetch(DATA + p, { signal }).then(r => r.ok ? r.json() : null).then(d => ((d?.features ?? []) as Feature[]).filter(f => (f.geometry.coordinates as unknown as number[])[1] < -50).map(f => { const [lon, lat] = f.geometry.coordinates as unknown as [number, number]; return [...toPolar(lon, lat), Number(f.properties[key])] as [number, number, number]; })).catch(() => [] as [number, number, number][]);
  const [sediment, magnetic] = await Promise.all([read('web/geojson/lindeque_sediment_reference.geojson', 'thickness_m'), read('web/geojson/admap2b_magnetic_anomaly.geojson', 'magnetic_anomaly_nt')]);
  return { sediment, magnetic };
}
