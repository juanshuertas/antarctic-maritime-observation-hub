// SPDX-License-Identifier: AGPL-3.0-or-later
// Quién responde en un punto: reclamaciones, rescate, pesca y observación. Solo lee textos citados.
import { DATA } from './store';

export interface Fact { es: string; en: string; url: string; source: string }
export interface Governance {
  retrieved: string; facts: Fact[]; claims: [number, number, string][]; sar: [number, number, string][]; sar_source: string; krill: string[]; krill_source: string;
  grid: { lon0: number; lat0: number; dlon: number; dlat: number; cols: number; codes: string[]; cells: [number, number, number | null][] };
}
let once: Promise<Governance> | null = null;
export const loadGovernance = () => once ??= fetch(`${DATA}science/polar_governance.json`).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() as Promise<Governance>; }).catch(e => { once = null; throw e; });

const between = (lon: number, w: number, e: number) => w <= e ? lon >= w && lon < e : lon >= w || lon < e;
/** open: la pregunta tiene varias respuestas o ninguna. null: no hay con qué responderla. */
export interface Answer { ask: [string, string]; say: [string, string]; open: boolean | null; url?: string }
export function answersAt(g: Governance, lon: number, lat: number): Answer[] {
  const x = ((lon + 180) % 360 + 360) % 360 - 180, claims = g.claims.filter(([w, e]) => between(x, w, e)).map(c => c[2]), sar = g.sar.filter(([w, e]) => between(x, w, e)).map(s => s[2]);
  const i = Math.min(g.grid.cols - 1, Math.floor((x - g.grid.lon0) / g.grid.dlon)), j = Math.floor((lat - g.grid.lat0) / g.grid.dlat), cell = g.grid.cells[j * g.grid.cols + i], code = cell && cell[0] >= 0 ? g.grid.codes[cell[0]] : '', krill = g.krill.includes(code);
  return [
    { ask: ['Quién lo reclama', 'Who claims it'], open: claims.length !== 1, say: claims.length ? [`${claims.join(', ')}. Congelado por el artículo IV.`, `${claims.join(', ')}. Frozen by Article IV.`] : ['Ningún país.', 'No country.'], url: 'https://www.ats.aq/e/antarctictreaty.html' },
    { ask: ['Quién rescata', 'Who rescues'], open: sar.length ? sar.length > 1 : null, url: g.sar_source, say: sar.length > 1 ? [`${sar.join(' y ')} lo declaran a la vez.`, `Declared by both ${sar.join(' and ')}.`] : sar.length ? [`${sar[0]}, según el plan de la OMI.`, `${sar[0]}, per the IMO plan.`] : ['Sin texto oficial leído para esta longitud.', 'No official text read for this longitude.'] },
    ...(code ? [{ ask: ['Quién reparte la pesca', 'Who shares out the fishing'] as [string, string], url: krill ? g.krill_source : undefined, open: cell[1] ? false : krill ? true : null, say: (cell[1] ? [`CCRVMA, ${code}. Área marina protegida.`, `CCAMLR, ${code}. Marine protected area.`]
      : krill ? [`CCRVMA, subárea ${code}. El reparto del kril por subárea venció en 2024.`, `CCAMLR, subarea ${code}. The krill split by subarea lapsed in 2024.`] : [`CCRVMA, ${code}.`, `CCAMLR, ${code}.`]) as [string, string] }] : []),
    { ask: ['Quién mira', 'Who watches'], open: cell?.[2] == null ? null : cell[2] > .5, say: cell?.[2] == null ? ['Sin medir aquí. Solo se midió el mar de la Península.', 'Not measured here. Only the Peninsula’s sea was measured.'] : cell[2] < .005 ? ['Sentinel-1 pasó por toda esta celda en el verano 2023-24.', 'Sentinel-1 covered this whole cell in summer 2023-24.'] : [`Sentinel-1 no pasó por el ${Math.round(cell[2] * 100)} % de esta celda en el verano 2023-24.`, `Sentinel-1 never passed over ${Math.round(cell[2] * 100)}% of this cell in summer 2023-24.`] },
  ];
}
