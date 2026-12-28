// SPDX-License-Identifier: AGPL-3.0-or-later
// De los archivos del sitio salen las cifras, y de las cifras los guiones. Si falta el archivo, el tema no se ofrece.
export type Lang = 'es' | 'en';
type Two = [string, string];
export interface Fact { source: Two; url: string; date: string }
export interface Facts {
  ice?: Fact & { gt: number; perSecond: number };
  sea?: Fact & { value: number; day: string; mean: number; from: number; to: number; years: Record<string, [number, number][]> };
  krill?: Fact & { last: number; season: string; limit: number };
  seal?: Fact & { before: number; now: number; y0: number; y1: number };
  visits?: Fact & { last: number; first: number; season: string; since: string };
  currents?: Fact & { max: number; half: number; n: number; step: number; nodata: number; values: Int16Array };
  bases?: Fact & { all: number; countries: number; winter: number; at: [number, number, boolean][] };
  sites?: { at: [number, number, number][]; total: number; top: number };
  night?: Fact & { days: number; dark: number; winter: number };
  treaty?: Fact & { parties: number; vote: number };
  colombia?: Fact & { trips: number };
}
const COLOMBIA_KM2 = 1.141748; // superficie continental, millones de km² (IGAC)
const YEAR = 365.25 * 86400;
const day = (n: number, y: string) => `${y}-${String(Math.floor(n / 100)).padStart(2, '0')}-${String(n % 100).padStart(2, '0')}`;
const order = (n: number) => Date.UTC(2001, Math.floor(n / 100) - 1, n % 100) / 864e5;

/** Media de una fecha entre dos años. Hasta 1987 se medía un día sí y otro no: vale el día vecino. */
export function seaMean(years: Record<string, [number, number][]>, md: number, from: number, to: number) {
  let sum = 0, n = 0; for (let y = from; y <= to; y++) { const near = (years[y] ?? []).filter(p => Math.abs(order(p[0]) - order(md)) <= 1); if (near.length) { sum += near.reduce((a, p) => a + p[1], 0) / near.length; n++; } }
  return n >= (to - from) * .8 ? sum / n : NaN;
}
/** Declinación del sol en grados para un día del año (Spencer, 1971). */
export const declination = (doy: number) => { const g = 2 * Math.PI * (doy - 1) / 365; return (.006918 - .399912 * Math.cos(g) + .070257 * Math.sin(g) - .006758 * Math.cos(2 * g) + .000907 * Math.sin(2 * g) - .002697 * Math.cos(3 * g) + .00148 * Math.sin(3 * g)) * 180 / Math.PI; };
/** Días del año en que el sol no asoma: ni al mediodía pasa de −0,833° (refracción y borde del disco). */
export const darkDays = (lat: number) => { let n = 0; for (let d = 1; d <= 365; d++) if (90 - Math.abs(lat - declination(d)) < -.833) n++; return n; };

export async function loadFacts(base: string): Promise<Facts> {
  const get = async (f: string) => { const r = await fetch(`${base}data/${f}`); if (!r.ok) throw new Error(f); return r.json(); }, out: Facts = {}, safe = (p: Promise<void>) => p.catch(() => undefined);
  await Promise.all([
    safe(get('science/sector_trends.json').then(d => {
      const f = d.facts, s = (id: string) => d.series.find((q: { id: string }) => q.id === id), full = (id: string): [string, number][] => s(id).points.filter((p: [string, number | null]) => p[1] !== null);
      out.ice = { gt: f.hielo.value, perSecond: f.hielo.value * 1e9 / YEAR, source: ['NASA, satélites GRACE y GRACE-FO. Promedio de 2002 a 2025', 'NASA, GRACE and GRACE-FO satellites. 2002 to 2025 average'], url: f.hielo.url, date: '2025' };
      out.seal = { before: f.lobo.y1999, now: f.lobo.y2025, y0: 1999, y1: 2025, source: ['UICN, Lista Roja, 9 de abril de 2026', 'IUCN Red List, 9 April 2026'], url: f.lobo.url, date: '2026-04-09' };
      out.treaty = { parties: f.tratado.parties, vote: f.tratado.consultative, source: ['Secretaría del Tratado Antártico, diciembre de 2026', 'Antarctic Treaty Secretariat, December 2026'], url: 'https://www.ats.aq/devAS/Parties?lang=e', date: '2026-12-27' };
      const k = full('kril'), [season, last] = k[k.length - 1]; out.krill = { last, season, limit: s('kril').limit, source: ['CCRVMA, informe de pesquería 2025. Cierres: The Fish Site', 'CCAMLR fishery report 2025. Closures: The Fish Site'], url: s('kril').url, date: s('kril').as_of };
      const v = full('turismo_desembarco'); out.visits = { last: v[v.length - 1][1], season: v[v.length - 1][0], first: v[0][1], since: v[0][0], source: ['IAATO, IP 200, reunión 48 del Tratado, 2026. Cifra preliminar', 'IAATO, IP 200, 48th Treaty meeting, 2026. Preliminary figure'], url: s('turismo_desembarco').url, date: s('turismo_desembarco').as_of };
    })),
    safe(get('science/sea_ice_daily.json').then(d => {
      const y = String(d.last).slice(0, 4), md = d.last % 10000, value = d.years[y].at(-1)[1], mean = seaMean(d.years, md, 1981, 2010); if (!Number.isFinite(mean)) return;
      out.sea = { value, mean, from: 1981, to: 2010, day: day(md, y), years: d.years, source: ['NSIDC, Sea Ice Index v4. Comparado con 1981-2010', 'NSIDC, Sea Ice Index v4. Compared with 1981-2010'], url: `https://doi.org/${d.doi}`, date: day(md, y) };
    })),
    safe(get('science/polar_smoc_currents.json').then(d => {
      const bytes = Uint8Array.from(atob(d.data), c => c.charCodeAt(0)), values = new Int16Array(bytes.buffer), size = d.n * d.n; let max = 0; for (let k = 0; k < size; k++) if (values[k] !== d.nodata) max = Math.max(max, Math.hypot(values[k], values[size + k]) / 1000);
      out.currents = { max, half: d.half, n: d.n, step: d.step, nodata: d.nodata, values, source: ['Modelo SMOC, Météo-France y Copernicus, vía Open-Meteo. Una sola hora', 'SMOC model, Météo-France and Copernicus, via Open-Meteo. A single hour'], url: 'https://open-meteo.com/en/docs/marine-weather-api', date: d.valid_time_utc };
    })),
    safe(get('bases_antarticas_olea.geojson').then(d => {
      const f = d.features as { geometry: { coordinates: [number, number] }; properties: { pais: string; temporada: string } }[], open = f.filter(q => q.properties.temporada === 'Todo el año'), dark = open.filter(q => darkDays(q.geometry.coordinates[1]) > 0).length;
      out.bases = { all: f.length, countries: new Set(f.flatMap(q => q.properties.pais.split(' / '))).size, winter: open.length, at: f.map(q => [...q.geometry.coordinates, q.properties.temporada === 'Todo el año'] as [number, number, boolean]), source: ['COMNAP, lista de instalaciones 2024, revisada por OLEA', 'COMNAP facilities list 2024, checked by OLEA'], url: 'https://www.comnap.aq/antarctic-facilities-information', date: d.metadata.calibrated_utc };
      out.night = { days: darkDays(-90), dark, winter: open.length, source: ['Cálculo solar de OLEA. Bases: COMNAP 2024', 'OLEA solar calculation. Stations: COMNAP 2024'], url: 'https://gml.noaa.gov/grad/solcalc/', date: d.metadata.calibrated_utc };
    })),
    safe(get('verified_layers/iaato_visited_sites.geojson').then(d => { const n: number[] = d.features.map((f: { properties: { visitas: number } }) => f.properties.visitas).sort((a: number, b: number) => b - a), sum = (q: number[]) => q.reduce((a, b) => a + b, 0); out.sites = { total: n.length, top: sum(n.slice(0, 10)) / sum(n), at: d.features.filter((f: { properties: { visitas: number } }) => f.properties.visitas > 0).sort((a: { properties: { visitas: number } }, b: { properties: { visitas: number } }) => b.properties.visitas - a.properties.visitas).slice(0, 150).map((f: { geometry: { coordinates: number[] }; properties: { visitas: number } }) => [f.geometry.coordinates[0], f.geometry.coordinates[1], f.properties.visitas]) }; })),
    safe(get('verified_layers/colombia_expeditions.geojson').then(d => {
      const names = new Set(d.features.map((f: { properties: { expedicion: string } }) => f.properties.expedicion.split(' ')[0])); // I, II, III…
      const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV']; out.colombia = { trips: Math.max(...[...names].map(n => ROMAN.indexOf(n as string) + 1)), source: ['Comisión Colombiana del Océano. Solicitud: informe final de la ATCM 48', 'Colombian Ocean Commission. Request: ATCM 48 final report'], url: d.reference, date: d.retrieved };
    })),
  ]);
  return out;
}

export type Kind = 'gancho' | 'dato' | 'cuerpo' | 'remate';
/** `live` crece por segundo desde que empieza el reel: así la cifra depende del tiempo que alguien miró. */
export interface Figure { value: number; digits: number; unit: string; live?: number }
export interface Beat { id: string; kind: Kind; scene: string; text: string; figure?: Figure }
export interface Pile { mode: 'lluvia' | 'faltan'; rate: number; count: number; gone: number; note: Two }
export interface Story { beats: Beat[]; fact: Fact; tags: Two; pile?: Pile }
export interface Topic { id: string; name: Two; palette: string; need: (keyof Facts)[]; make: (f: Facts, l: Lang) => Story }

export const fmt = (v: number, l: Lang, digits = 0) => v.toLocaleString(l === 'es' ? 'de-DE' : 'en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const MONTHS: Two[] = [['enero', 'January'], ['febrero', 'February'], ['marzo', 'March'], ['abril', 'April'], ['mayo', 'May'], ['junio', 'June'], ['julio', 'July'], ['agosto', 'August'], ['septiembre', 'September'], ['octubre', 'October'], ['noviembre', 'November'], ['diciembre', 'December']];
export const longDate = (iso: string, l: Lang) => { const [y, m, d] = iso.slice(0, 10).split('-'); if (!d) return y; const month = MONTHS[+m - 1][l === 'es' ? 0 : 1]; return l === 'es' ? `${+d} de ${month} de ${y}` : `${+d} ${month} ${y}`; };
type Line = [Kind, string, string, string, ([number, number, string, string, number?])?];
const beats = (l: Lang, lines: Line[]): Beat[] => lines.map(([kind, scene, es, en, fig], i) => ({ id: `${kind}${i}`, kind, scene, text: l === 'es' ? es : en, figure: fig && { value: fig[0], digits: fig[1], unit: l === 'es' ? fig[2] : fig[3], live: fig[4] } }));

export const TOPICS: Topic[] = [
  { id: 'hielo', name: ['Hielo que se va', 'Ice on its way out'], palette: 'noche', need: ['ice'], make: (f, l) => { const i = f.ice!; return { fact: i, tags: ['#Antártida #hielo #NASA', '#Antarctica #ice #NASA'], pile: { mode: 'lluvia', rate: i.perSecond / 1000, count: 400, gone: 0, note: ['1 bloque = 1.000 toneladas. Tiempo real', '1 block = 1,000 tonnes. Real time'] }, beats: beats(l, [
    ['gancho', 'tempano', 'Mira este hielo un momento.', 'Look at this ice for a moment.'],
    ['dato', 'bloques', 'Eso perdió la Antártida desde que empezaste a mirar.', 'That is what Antarctica lost since you started looking.', [0, 0, 'toneladas de hielo', 'tonnes of ice', i.perSecond]],
    ['cuerpo', 'foto:uv_tempano', `Son ${fmt(i.gt * 1000, 'es')} millones de toneladas al año.`, `That is ${fmt(i.gt, 'en')} billion tonnes a year.`],
    ['cuerpo', 'tempano', 'Y casi todo el hielo que flota va por debajo.', 'And most of the ice that floats stays below.'],
    ['remate', 'foto:uv_montana', 'El hielo no lleva bandera. El mar que sube, tampoco.', 'Ice carries no flag. Neither does the rising sea.']]) }; } },
  { id: 'mar', name: ['Mar congelado', 'Frozen sea'], palette: 'hielo', need: ['sea'], make: (f, l) => { const s = f.sea!, gap = s.mean - s.value, less = gap >= 0, many = Math.abs(gap) / COLOMBIA_KM2; return { fact: s, tags: ['#hielomarino #clima', '#seaice #climate'], beats: beats(l, [
    ['gancho', 'foto:uv_barrera', less ? 'A la Antártida se le perdió un pedazo de mar.' : 'A la Antártida le sobra mar congelado.', less ? 'Antarctica has lost a piece of sea.' : 'Antarctica has frozen sea to spare.'],
    ['dato', 'curva', less ? `Falta hielo como para cubrir ${many >= 1.1 ? 'a Colombia, y todavía sobra' : 'un buen pedazo de Colombia'}.` : 'Es hielo de más, medido en Colombias.', less ? `Enough missing ice to cover ${many >= 1.1 ? 'Colombia, with some left over' : 'a good part of Colombia'}.` : 'Extra ice, measured in Colombias.', [many, 1, 'veces Colombia', 'times Colombia']],
    ['cuerpo', 'curva', `El ${longDate(s.day, 'es')} había ${fmt(s.value, 'es', 1)} millones de kilómetros cuadrados. Lo normal eran ${fmt(s.mean, 'es', 1)}.`, `On ${longDate(s.day, 'en')} there were ${fmt(s.value, 'en', 1)} million square kilometres. The norm was ${fmt(s.mean, 'en', 1)}.`],
    ['cuerpo', 'tempano', 'Los satélites lo miden desde 1978. Nunca piden vacaciones.', 'Satellites have measured it since 1978. They never ask for holidays.'],
    ['remate', 'foto:uv_montana', 'Medir juntos es la forma más tranquila de discutir.', 'Measuring together is the calmest way to argue.']]) }; } },
  { id: 'corrientes', name: ['Corrientes', 'Currents'], palette: 'noche', need: ['currents'], make: (f, l) => { const c = f.currents!; return { fact: c, tags: ['#corrientes #océano', '#currents #ocean'], beats: beats(l, [
    ['gancho', 'corriente', 'Este mar no se queda quieto ni para la foto.', 'This sea will not hold still for a photo.'],
    ['dato', 'corriente', 'La corriente más rápida de esa hora iba al paso de alguien que llega tarde.', 'The fastest current that hour moved like someone running late.', [c.max * 3.6, 1, 'kilómetros por hora', 'kilometres per hour']],
    ['cuerpo', 'corriente', 'La corriente circumpolar le da la vuelta entera a la Antártida.', 'The circumpolar current goes all the way around Antarctica.'],
    ['cuerpo', 'tempano', 'Lleva témpanos, calor y kril de un océano a otro.', 'It carries icebergs, heat and krill from ocean to ocean.'],
    ['remate', 'corriente', 'El agua no pide visa.', 'Water asks for no visa.']]) }; } },
  { id: 'kril', name: ['Kril', 'Krill'], palette: 'kril', need: ['krill'], make: (f, l) => { const k = f.krill!; return { fact: k, tags: ['#kril #ballenas #pesca', '#krill #whales #fishing'], beats: beats(l, [
    ['gancho', 'kril', 'Este bicho cabe en tu mano y alimenta ballenas.', 'This thing fits in your hand and feeds whales.'],
    ['dato', 'kril', `Eso se pescó cerca de la Península en la temporada ${k.season}.`, `That is the catch near the Peninsula in the ${k.season} season.`, [k.last, 0, 'toneladas de kril', 'tonnes of krill']],
    ['cuerpo', 'bloques', `El límite son ${fmt(k.limit, 'es')}. La pesca cerró el 1 de agosto de 2025.`, `The limit is ${fmt(k.limit, 'en')}. Fishing closed on 1 August 2025.`],
    ['cuerpo', 'foto:uv_cola', 'En 2026 volvió a llegar al límite: cerró el 12 de agosto.', 'In 2026 it hit the limit again and closed on 12 August.'],
    ['remate', 'kril', 'Una mesa, muchos invitados. Toca ponerse de acuerdo.', 'One table, many guests. Time to agree.']]), pile: { mode: 'lluvia', rate: 9, count: Math.round(k.last / 1e4), gone: 0, note: ['1 bloque = 10.000 toneladas', '1 block = 10,000 tonnes'] } }; } },
  { id: 'fauna', name: ['Lobos finos', 'Fur seals'], palette: 'mora', need: ['seal'], make: (f, l) => { const s = f.seal!, left = Math.round(s.now / s.before * 100); return { fact: s, tags: ['#fauna #conservación', '#wildlife #conservation'], pile: { mode: 'faltan', rate: 0, count: 100, gone: 100 - left, note: ['1 bloque = 1 de cada 100 lobos finos', '1 block = 1 in every 100 fur seals'] }, beats: beats(l, [
    ['gancho', 'bloques', `Eran cien. Quedan ${left}.`, `There were a hundred. ${left} are left.`],
    ['dato', 'bloques', `Lobos finos antárticos adultos en ${s.y1}. En ${s.y0} eran ${fmt(s.before, 'es')}.`, `Adult Antarctic fur seals in ${s.y1}. In ${s.y0} there were ${fmt(s.before, 'en')}.`, [s.now, 0, 'lobos finos', 'fur seals']],
    ['cuerpo', 'kril', 'El agua se calienta y su comida, el kril, baja a lo hondo.', 'The water warms and their food, krill, goes deeper.'],
    ['cuerpo', 'foto:uv_ladera', 'Las crías son las primeras en notarlo.', 'The pups are the first to notice.'],
    ['remate', 'foto:uv_barrera', 'No son de ningún país. Por eso nos tocan a todos.', 'They belong to no country. So they are everyone’s job.']]) }; } },
  { id: 'visitas', name: ['Barcos y visitas', 'Ships and visitors'], palette: 'esmeralda', need: ['visits', 'sites'], make: (f, l) => { const v = f.visits!, g = f.sites!; return { fact: v, tags: ['#turismo #cruceros', '#tourism #cruises'], pile: { mode: 'lluvia', rate: 16, count: Math.round(v.last / 1000), gone: 0, note: ['1 bloque = 1.000 personas', '1 block = 1,000 people'] }, beats: beats(l, [
    ['gancho', 'foto:uv_montana', 'El lugar más solo del mundo tiene fila.', 'The loneliest place on Earth has a queue.'],
    ['dato', 'bloques', `Personas que pisaron la Antártida en ${v.season}.`, `People who set foot in Antarctica in ${v.season}.`, [v.last, 0, 'visitantes en tierra', 'visitors ashore']],
    ['cuerpo', 'mapa:visitas', `Son ${fmt(v.last / v.first, 'es', 1)} veces las de ${v.since}.`, `That is ${fmt(v.last / v.first, 'en', 1)} times the ${v.since} figure.`],
    ['cuerpo', 'foto:uv_colonia', `De ${g.total} sitios, diez se llevan ${Math.round(g.top * 10)} de cada 10 visitas.`, `Of ${g.total} sites, ten take ${Math.round(g.top * 10)} in every 10 visits.`],
    ['remate', 'foto:uv_cola', 'Si vas, deja solo huellas. Y pocas.', 'If you go, leave only footprints. Just a few.']]) }; } },
  { id: 'bases', name: ['Bases', 'Stations'], palette: 'hielo', need: ['bases'], make: (f, l) => { const b = f.bases!; return { fact: b, tags: ['#ciencia #basesantárticas', '#science #antarcticstations'], beats: beats(l, [
    ['gancho', 'mapa:bases', '¿Quién vive en la Antártida?', 'Who lives in Antarctica?'],
    ['dato', 'mapa:bases', `Bases, refugios y campamentos de ${b.countries} países.`, `Stations, refuges and camps from ${b.countries} countries.`, [b.all, 0, 'instalaciones', 'facilities']],
    ['cuerpo', 'mapa:noche', `Solo ${b.winter} abren todo el año. El resto cierra en invierno.`, `Only ${b.winter} open all year. The rest close for winter.`],
    ['cuerpo', 'bandera', 'Lo que miden se comparte. Lo dice el Tratado, artículo tercero.', 'What they measure is shared. Article three of the Treaty says so.'],
    ['remate', 'foto:uv_pinguino', 'Vecinos sin cerca. Funciona desde 1961.', 'Neighbours without fences. It has worked since 1961.']]) }; } },
  { id: 'noche', name: ['Noche polar', 'Polar night'], palette: 'noche', need: ['night'], make: (f, l) => { const n = f.night!; return { fact: n, tags: ['#nochepolar #aurora', '#polarnight #aurora'], beats: beats(l, [
    ['gancho', 'sol', 'Buenas noches. Nos vemos en septiembre.', 'Good night. See you in September.'],
    ['dato', 'sol', 'Eso pasa el Polo Sur sin ver salir el sol.', 'That is how long the South Pole goes without a sunrise.', [n.days, 0, 'días sin sol', 'days without sun']],
    ['cuerpo', 'mapa:noche', `${n.dark} de las ${n.winter} bases de invierno tienen al menos un día sin sol.`, `${n.dark} of the ${n.winter} winter stations get at least one day without sun.`],
    ['cuerpo', 'sol', 'Adentro alguien mide el cielo, con café y mucha paciencia.', 'Inside, someone measures the sky with coffee and patience.'],
    ['remate', 'foto:uv_montana', 'La ciencia también trabaja de noche. De una muy larga.', 'Science works nights too. Very long ones.']]) }; } },
  { id: 'tratado', name: ['El Tratado', 'The Treaty'], palette: 'esmeralda', need: ['treaty'], make: (f, l) => { const t = f.treaty!; return { fact: t, tags: ['#TratadoAntártico #paz', '#AntarcticTreaty #peace'], beats: beats(l, [
    ['gancho', 'bandera', 'Un continente solo para la paz.', 'A continent for peace only.'],
    ['dato', 'bandera', 'Son parte del Tratado Antártico. Empezaron doce, en 1959.', 'Are party to the Antarctic Treaty. Twelve began it in 1959.', [t.parties, 0, 'países', 'countries']],
    ['cuerpo', 'mapa:bases', `${t.vote} deciden por consenso. Los otros ${t.parties - t.vote} acompañan.`, `${t.vote} decide by consensus. The other ${t.parties - t.vote} attend.`],
    ['cuerpo', 'foto:uv_colonia', 'Lo que se mide allí se comparte. Artículo tercero.', 'What is measured there is shared. Article three.'],
    ['remate', 'bandera', 'La ciencia también da la mano.', 'Science shakes hands too.']]) }; } },
  { id: 'colombia', name: ['Colombia en el hielo', 'Colombia on the ice'], palette: 'noche', need: ['colombia'], make: (f, l) => { const c = f.colombia!; return { fact: c, tags: ['#Colombia #DiplomaciaCientífica', '#Colombia #ScienceDiplomacy'], beats: beats(l, [
    ['gancho', 'obra:exp', 'Colombia tiene Caribe, Pacífico y hielo.', 'Colombia has the Caribbean, the Pacific and ice.'],
    ['dato', 'obra:exp', 'De Colombia a la Antártida, desde el verano de 2014.', 'From Colombia to Antarctica, since the summer of 2014.', [c.trips, 0, 'expediciones', 'expeditions']],
    ['cuerpo', 'mapa:bases', 'En diciembre de 2025 el país pidió tener voto en el Tratado.', 'In December 2025 the country asked for a vote in the Treaty.'],
    ['cuerpo', 'foto:uv_cola', 'La solicitud sigue en estudio. Las ballenas ya hicieron el viaje.', 'The request is still under review. The whales already made the trip.'],
    ['remate', 'obra:exp-todas', 'Del trópico al hielo hay un solo océano.', 'From the tropics to the ice there is one ocean.']]) }; } },
];
export const SCENES: [string, Two][] = [['tempano', ['Témpano que flota', 'Floating iceberg']], ['bloques', ['Bloques que caen', 'Falling blocks']], ['kril', ['Cardumen de kril', 'Krill swarm']], ['corriente', ['Corrientes reales', 'Real currents']], ['bandera', ['Bandera al viento', 'Flag in the wind']], ['sol', ['Sol del Polo Sur', 'South Pole sun']], ['curva', ['Hielo marino, 48 años', 'Sea ice, 48 years']], ['mapa:bases', ['Mapa de bases', 'Station map']], ['mapa:visitas', ['Mapa de visitas', 'Visitor map']], ['mapa:noche', ['Bases en invierno', 'Winter stations']],
  ['foto:uv_tempano', ['Foto: témpano', 'Photo: iceberg']], ['foto:uv_montana', ['Foto: montaña', 'Photo: mountain']], ['foto:uv_barrera', ['Foto: barrera', 'Photo: ice cliff']], ['foto:uv_cola', ['Foto: cola de ballena', 'Photo: whale tail']], ['foto:uv_ballena', ['Foto: ballena', 'Photo: whale']], ['foto:uv_colonia', ['Foto: colonia', 'Photo: colony']], ['foto:uv_pinguino', ['Foto: pingüino', 'Photo: penguin']], ['foto:uv_ladera', ['Foto: ladera', 'Photo: hillside']], ['obra:exp', ['Obras: doce expediciones', 'Works: twelve expeditions']], ['obra:exp-todas', ['Obra: doce veranos', 'Work: twelve summers']]];
