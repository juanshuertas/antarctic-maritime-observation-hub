// SPDX-License-Identifier: AGPL-3.0-or-later
// De una idea escrita a un reporte: entiende tema, lugar, formato y título en el propio equipo. No inventa: solo elige
// entre las capas y las zonas que existen, y dice qué entendió.
import type { Area } from './build';
import type { Vision } from './magazine';

export type Format = 'revista' | 'auditoria' | 'datos' | 'semanal';
export interface Plan { format: Format; vision?: Vision; areaId?: string; near?: string; layerId?: string; title?: string; layers: string[]; changed: string[] }
export interface LayerName { id: string; es: string; note?: string }
const plain = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Palabras que la gente usa, y las capas del mapa que responden. */
const WORDS: [RegExp, string[], string][] = [
  [/pingui|emperador|adelia|papua|barbijo/, ['penguins', 'emperor', 'migrations'], '¿Quién vive en el hielo?'], [/ballen|cetaceo|jorobada|\borcas?\b/, ['obis_cetaceans', 'obis_whale_pods', 'migrations'], 'Las que vienen de lejos'], [/foca|lobo marino|elefante marino/, ['obis_pinnipeds', 'seals_meop'], 'Las que duermen encima'], [/\bkril|krill/, ['obis_krill', 'heat_krill_density', 'krill_units'], 'Lo más pequeño sostiene todo'],
  [/\baves?\b|albatros|petrel|pajaro/, ['obis_seabirds', 'iba'], 'Las que no aterrizan'], [/\bpez|peces|merluza/, ['obis_fish', 'obis_schools_fish'], 'Peces con anticongelante'], [/coral|esponja|bentos|fondo vivo/, ['hexacorals', 'stylasterids', 'obis_benthos', 'vme'], 'El jardín de abajo'], [/pesca|pesquer/, ['ccamlr_areas', 'krill_units', 'krill_closures', 'mpa'], 'El mar también tiene lotes'],
  [/plastic|basura|contamin/, ['heat_microplastics_southern_ocean', 'fronts'], 'Lo que no debería estar'], [/hielo|banquisa|deshielo|derret/, ['osi438_20250808', 'ice_edge', 'ice_shelves', 'ice_median'], 'La orilla que se mueve'], [/clima|calent|temperatura|calor/, ['gistemp', 'cm_sst', 'era5_t2m', 'weather'], 'El termómetro no opina'], [/ozono/, ['ozone'], 'El hueco de arriba'],
  [/corriente|circulacion|\bmar\b|ocean(?!opol)/, ['currents', 'fronts', 'argo', 'cm_sst'], 'El agua no se queda quieta'], [/viento|\bolas?\b|oleaje|tormenta|meteorolog/, ['weather', 'era5_swh', 'era5_wind10m'], 'El que manda es el tiempo'], [/barco|buque|naveg|trafico|\brutas?\b/, ['vessels', 'cruises', 'routes'], '¿Quién anda por ahí?'], [/avion|vuelo|aereo/, ['aircraft', 'air_routes'], 'Lo que pasa por encima'], [/turis|crucero|visita/, ['visited', 'cruises', 'aspa', 'hsm'], 'Todos quieren la misma foto'],
  [/base|estacion cient|quien trabaja/, ['bases', 'oldbases', 'treaty_presence'], '¿Y quién trabaja allí?'], [/tratado|geopol|oceanopol|reclam|soberan|zonas? gris/, ['claims', 'treaty_presence', 'treaty_inspections', 'grey_zones'], 'Líneas en pausa'], [/rescate|\bsar\b|emergencia/, ['sar_regions', 'bases'], '¿A quién llamas?'], [/proteg|conserv|santuario/, ['mpa', 'aspa', 'asma', 'vme'], 'Aquí no, por favor'], [/histori|explorador|monumento|shackleton|scott/, ['routes', 'hsm', 'oldbases'], 'Los que llegaron primero'],
  [/sismo|terremoto|temblor|placa|falla/, ['quakes', 'plates', 'faults'], 'La Tierra no está quieta'], [/volcan|hidroterm/, ['vents', 'quakes'], 'Agua que hierve bajo el hielo'], [/sedimento|perfor|testigo|nucleo/, ['sediment', 'drilling'], 'Un archivo de barro'], [/mineral|roca|geolog/, ['minerals', 'geochem', 'rock'], 'Piedras que hablan'], [/batimetr|profund|fondo marino|relieve/, ['isobaths', 'names', 'name_lines'], 'Montañas que nadie sube'], [/gravedad|magnet/, ['gravity', 'bouguer', 'magnetic_b'], 'Lo que pesa y lo que atrae'],
  [/satelit|radar|sentinel/, ['s1', 'orbits', 'coverage', 'radar'], 'Vigilado desde arriba'], [/colombia/, ['colombia', 'bases'], 'Doce viajes al sur'], [/planta|musgo|liquen|flora/, ['flora', 'icefree', 'acbr'], 'Verde, contra todo pronóstico'], [/fitoplanct|clorofila|productiv/, ['chla', 'wap'], 'El mar respira'], [/\bcables?\b|internet/, ['cables'], 'Sin cable hasta aquí'], [/red social|redes|foto/, ['photos', 'recent_media', 'social'], 'Lo que la gente vio']];
const TONE: [RegExp, string][] = [[/nino|nina|colegio|clase|escuela|divulg|publico|curios/, 'divulgacion'], [/\bscar\b|resumen|poster|cientific|congreso/, 'scar'], [/clima|calent|derret|deshielo|hielo/, 'clima'], [/turis|crucero/, 'turismo'], [/pesca|kril|krill|economia azul/, 'pesca'], [/tratado|geopol|oceanopol|reclam|soberan|zonas? gris/, 'oceanopolitica'], [/conserv|proteg|pingui|ballen|foca|especie|coral|animal|fauna/, 'conservacion'], [/batimetr|sismo|sedimento|geofis|mineral|volcan|fondo/, 'geofisica'], [/barco|buque|avion|trafico|operaci|naveg|rescate/, 'operacion'], [/colombia/, 'colombia']];
const PLACES: [RegExp, string][] = [[/ross|mcmurdo/, 'ross'], [/weddell/, 'weddell'], [/peninsula|livingston|shetland|gerlache|bransfield|decepcion|palmer/, 'peninsula'], [/toda la antartida|todo el continente|continente completo|todo al sur|\bantartida\b/, 'treaty']];

export function understand(idea: string, visions: Vision[], areas: Area[], layers: LayerName[], bases: string[] = []): Plan {
  const s = plain(idea), plan: Plan = { format: 'revista', layers: [], changed: [] }, have = new Set(layers.map(l => l.id));
  const named = /[«"“']([^»"”']{4,70})[»"”']/.exec(idea)?.[1] ?? /(?:titul[oa]|que se llame|llamal[oa])[:\s]+(.{4,70}?)(?:[.;\n]|$)/i.exec(idea)?.[1];
  if (/seman/.test(s)) { plan.format = 'semanal'; plan.changed.push('formato'); } else if (/auditor|huella|trazab|de donde sal|verific/.test(s)) { plan.format = 'auditoria'; plan.changed.push('formato'); } else if (!/revista|magazin/.test(s) && /\bdatos (de|sobre|en)|\btabla|\bcsv|\bexcel|fila por fila|\blista de|registros de/.test(s)) { plan.format = 'datos'; plan.changed.push('formato'); } else if (/revista|articulo|magazin/.test(s)) plan.changed.push('formato');
  const area = PLACES.find(([re, id]) => re.test(s) && areas.some(a => a.id === id)); if (area) { plan.areaId = area[1]; plan.changed.push('zona'); }
  const base = bases.filter(b => b.length > 4 && new RegExp(`\\b${plain(b).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(s)).sort((a, b) => b.length - a.length)[0]; if (base && /cerca|alrededor|junto|en torno|base|estacion/.test(s)) { plan.near = base; plan.changed.push('zona'); }
  // «Mar de Ross» es un lugar, no un tema: no debe traer corrientes.
  const about = s.replace(/\bmar(es)? (de |del )?(ross|weddell|bellingshausen|amundsen|scotia)/g, m => ' '.repeat(m.length)), hits = WORDS.map(([re, ids, name]) => ({ name, at: about.search(re), ids: ids.filter(i => have.has(i)) })).filter(h => h.at >= 0 && h.ids.length && !(plan.near && h.ids[0] === 'bases')).sort((a, b) => a.at - b.at).slice(0, 4);
  // Si nombra una capa por su título, también cuenta.
  const exact = layers.filter(l => { const w = plain(l.es).split(/[,·(]/)[0].trim(); return w.length > 6 && !(plan.near && l.id === 'bases') && s.includes(w); }).map(l => l.id); plan.layers = [...new Set([...exact, ...hits.flatMap(h => h.ids)])];
  if (plan.layers.length) plan.changed.push('tema'); plan.layerId = plan.layers[0];
  const tone = TONE.find(([re]) => re.test(s))?.[1], from = visions.find(v => v.id === tone) ?? (hits.length ? visions[0] : undefined);
  if (from) { const taken = new Set<string>(), own = hits.map(h => ({ ...h, ids: h.ids.filter(i => !taken.has(i) && taken.add(i)) })).filter(h => h.ids.length).map(h => ({ title: h.name, lead: '', layers: h.ids })), used = new Set(own.flatMap(p => p.layers)), rest = from.parts.map(p => ({ ...p, layers: p.layers.filter(i => !used.has(i)) })).filter(p => p.layers.length && own.length < 3).slice(0, Math.max(0, 3 - own.length)), parts = own.length ? [...own, ...rest] : from.parts; plan.vision = { ...from, parts, layers: [...new Set(parts.flatMap(p => p.layers))] }; if (!plan.changed.includes('tema')) plan.changed.push('tema'); }
  if (named) { plan.title = named.trim(); plan.changed.push('título'); }
  else if (plan.changed.includes('tema')) plan.title = headline(idea);
  return plan;
}
/** Título corto sacado de la idea: sin «haz un reporte de». */
export function headline(idea: string): string {
  const kids = /\s*\b(para)\s+(ni[ñn]os|ni[ñn]as|(la\s+)?clase|(el\s+)?colegio|redes|todo p[úu]blico|una exposici[oó]n)\b/i; let v = idea.trim().split(/[.\n;]/)[0].replace(kids, '').replace(/^(hola|por favor|oye)[,\s]+/i, '').replace(/^(quiero|necesito|haz(me)?|hacer|crea(me)?|dame|arma(me)?|prepara(me)?|me gustar[ií]a)\s+(un[ao]?s?\s+)?/i, '')
    .replace(/^(un|una|el|la|los|las)\s+(?=reporte|revista|informe|art|audit|tabla|datos)/i, '').replace(/^(reporte|revista|informe|art[ií]culo|auditor[ií]a|tabla|datos|algo)\s*/i, '').replace(/^(que\s+(hable|trate|cuente|muestre)\s+)?(sobre|acerca de|del|de|con|en)\s+/i, '').trim();
  if (v.length > 58) v = v.slice(0, 58).replace(/\s+\S*$/, ''); v = v.replace(/[,\s]+$/, '').replace(/\s+(de|del|la|el|y|en|con|los|las)$/i, ''); return v.length < 4 ? '' : v[0].toUpperCase() + v.slice(1);
}
