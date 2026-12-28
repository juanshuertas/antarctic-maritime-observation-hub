// SPDX-License-Identifier: AGPL-3.0-or-later
/** Qué necesita la obra elegida, y cómo se explica en palabras. */
export function pick(doc, id) {
  if (!id || !doc) return null;
  if (id === 'todas') return { id, kind: 'todas', name: 'Doce veranos', season: '2014-2026', region: 'norte', list: doc.expeditions.map(({ id, name, season, projects, researchers, stations }) => ({ id, name, season, projects, researchers, stations: stations.map(({ lat, lon, time, depth_m }) => ({ lat, lon, time, depth_m })) })), wind: doc.twelve_wind, wind_source: doc.wind_source, sources: [...new Set(doc.expeditions.flatMap(e => e.sources))], note: doc.note };
  if (id === 'publicaciones') return { id, kind: 'publicaciones', name: `${doc.publications.length} publicaciones`, season: '1976-2026', region: 'cap', list: doc.publications, sources: ['Inventario OLEA de publicaciones antárticas colombianas (PAC, CCO y Armada). Títulos sin cotejar uno a uno.'] };
  const e = doc.expeditions.find(e => e.id === id); return e ? { ...e, kind: 'una', wind_source: doc.wind_source } : null;
}
export const knows = e => e.kind === 'todas' ? 'doce anillos' : e.kind === 'publicaciones' ? `${e.list.length} trazos` : e.stations?.length ? `${e.stations.length} estaciones` : e.places?.length ? `${e.places.length} ${e.places.length > 1 ? 'lugares' : 'lugar'}` : 'solo cifras';
export function explain(e) {
  if (!e) return ['El trazo sigue el relieve, la corriente y el viento. El color marca solo los valores más altos.'];
  if (e.kind === 'todas') return ['Cada anillo es una expedición, de abajo hacia arriba.', 'Trazos rojos: proyectos. Trazos oscuros: investigadores. Donde la CCO no publica la cifra, el anillo queda incompleto.', 'Las plomadas son las 106 estaciones con coordenada publicada.'];
  if (e.kind === 'publicaciones') return ['Cada trazo es una publicación. La espiral sube y se cierra con los años.', 'El color separa las áreas temáticas.'];
  const t = [];
  if (e.stations?.length) t.push(`Plomadas: ${e.stations.length} estaciones en su posición y su fecha. Bajan hasta el fondo.`, 'La línea une las estaciones por orden de trabajo; no es la derrota del buque.');
  if (e.places?.length && !e.stations?.length) t.push(`Columnas: ${e.places.map(p => p.name + (p.projects ? ` (${p.projects})` : '')).join(', ')}.`);
  if (e.kind === 'una') { t.push(`Anillo: ${[e.projects && `${e.projects} proyectos`, e.researchers && `${e.researchers} investigadores`, e.casts && `${e.casts} lances de roseta`].filter(Boolean).join(', ')}. Son cantidades, sin lugar.`); if (!e.stations.length) t.push('No hay estaciones con coordenada publicada para esta expedición.'); }
  if (e.wind) t.push(`Viento real de ERA5: 12 días entre ${e.wind[0].time.slice(0, 10)} y ${e.wind.at(-1).time.slice(0, 10)}${e.window_note ? ` (${e.window_note})` : ''}.`);
  return t;
}
/** Lee estaciones propias: CSV con lat, lon y, si hay, fecha, nombre y profundidad. */
export function readCsv(text, name) {
  const rows = text.replace(/^\ufeff/, '').split(/\r?\n/).filter(r => r.trim()), sep = [';', '\t', ','].find(s => rows[0]?.includes(s)); if (!sep) throw new Error('El archivo necesita columnas separadas por coma, punto y coma o tabulación.');
  const cells = r => r.split(sep).map(c => c.trim().replace(/^"|"$/g, '')), head = cells(rows[0]).map(h => h.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')), col = (...n) => head.findIndex(h => n.some(x => h === x || h.startsWith(x + '_') || h.startsWith(x + ' ')));
  const la = col('lat', 'latitud', 'latitude'), lo = col('lon', 'lng', 'longitud', 'longitude'), ti = col('fecha', 'time', 'date', 'hora', 'fecha_utc'), na = col('nombre', 'name', 'estacion', 'station', 'id'), de = col('profundidad', 'depth', 'prof'); if (la < 0 || lo < 0) throw new Error('Faltan las columnas lat y lon.');
  const number = v => Number(sep === ',' ? v : v?.replace(',', '.')), when = v => { const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(.*)$/.exec(v ?? ''), d = m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}${m[4].trim() ? 'T' + m[4].trim().padStart(5, '0') : ''}` : (v ?? '').replace(' ', 'T').replace(/Z$/, ''); return Number.isNaN(Date.parse(d)) ? '' : d; };
  const out = rows.slice(1).map(cells).map((c, i) => ({ name: na < 0 ? String(i + 1) : c[na], lat: c[la] === '' ? NaN : number(c[la]), lon: c[lo] === '' ? NaN : number(c[lo]), time: ti < 0 ? '' : when(c[ti]), depth_m: de < 0 || !c[de] || !Number.isFinite(number(c[de])) ? null : -Math.abs(number(c[de])) })), good = out.filter(s => s.lat <= -55 && s.lat >= -90 && Math.abs(s.lon) <= 180);
  if (!good.length) throw new Error('Ninguna fila cae al sur de 55° S. Revisa que lat y lon no estén cambiadas.'); if (good.length > 1500) throw new Error('Máximo 1.500 estaciones por obra.');
  if (good.every(s => s.time)) good.sort((a, b) => a.time < b.time ? -1 : 1);
  return { id: 'propia', kind: 'propia', name: name.replace(/\.[^.]+$/, '').slice(0, 60), season: '', stations: good, skipped: out.length - good.length, sources: [`Archivo propio: ${name}`] };
}
