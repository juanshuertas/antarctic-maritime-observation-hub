// SPDX-License-Identifier: AGPL-3.0-or-later
// Pistas antárticas y eventos de Global Fishing Watch: capas que se suman al catálogo, y los enlaces para seguir un avión.
import type { CatalogLayer } from './catalog';
import type { Props } from './store';

export const EXTRA_LAYERS: CatalogLayer[] = [
  { id: 'airfields', group: 'human', es: 'Pistas antárticas', en: 'Antarctic airfields', file: 'science/antarctic_airfields.json', kind: 'referencia', how: 'glyph', glyph: 'runway', color: '#8be0ff', status: 'disponible', name: 'nombre',
    time: '2026-12-28', source: 'OurAirports y Wikipedia', license: 'Dominio público y CC BY-SA 4.0', note: 'IATA solo confirma TNM y UGL. Los demás códigos están marcados. No sirve para navegar.' },
  { id: 'gfw_events', group: 'human', es: 'Eventos de barcos (GFW)', en: 'Vessel events (GFW)', file: 'live/gfw_events.geojson', kind: 'modelo', how: 'glyph', glyph: 'ring', color: '#ffc30c', status: 'disponible', live: true, name: 'evento',
    source: 'Powered by Global Fishing Watch', license: 'CC BY-NC 4.0', reference: 'https://globalfishingwatch.org/', note: 'Estimación de un modelo sobre señales AIS, con unos 4 días de retraso. Describe movimiento, no conducta.' },
];

/** Una frase, la misma en la ficha y en la leyenda. */
export const WHY_UNSEEN: [string, string] = [
  '¿Falta un avión? Aquí hay poquísimas antenas ADS-B abiertas; Flightradar24 suma su propia red y satélites.',
  'Missing an aircraft? There are very few open ADS-B antennas here; Flightradar24 adds its own network and satellites.',
];

/** Solo enlaza: de Flightradar24 no se toma ningún dato. */
export function flightradar(layer: string, p: Props): string | null {
  if (layer === 'airfields') return /^[A-Z]{3}$/.test(String(p.codigo ?? '')) ? `https://www.flightradar24.com/data/airports/${String(p.codigo).toLowerCase()}` : null;
  const plate = String(p.matricula ?? p.registration ?? '');
  return layer === 'aircraft' && /^[A-Z0-9-]{3,10}$/i.test(plate) ? `https://www.flightradar24.com/data/aircraft/${plate.toLowerCase()}` : null;
}
