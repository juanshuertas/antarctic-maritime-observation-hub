// SPDX-License-Identifier: AGPL-3.0-or-later
// Los grupos de «Qué ver». Son los mismos en los cuatro mapas.
import type { Catalog } from './catalog';
import { BALANCED } from './hub';
export type Preset = 'live' | 'balanced' | 'all' | 'heat' | 'geo' | 'sky' | 'seabed' | 'geophysics' | 'social' | 'none';
export const HEAVY = 6_000_000;
export const PRESETS: Partial<Record<Preset, string[]>> = {
  balanced: BALANCED, live: ['currents', 'satellites', 'vessels', 'aircraft', 'bases', 'cameras', 'airfields', 'recent_media', 'social', 'weather', 'sealevel', 'cruises', 'mine', 'file_points', 'file_lines'],
  geo: ['grey_zones', 'ccamlr_areas', 'mpa', 'claims', 'treaty_presence', 'treaty_inspections', 'colombia'], sky: ['bases', 'airfields', 'orbits', 'vessels', 'aircraft', 'satellites'], seabed: ['isobaths', 'name_lines', 'coast', 'names'],
  social: ['social', 'recent_media', 'cameras', 'bases'], geophysics: ['sediment', 'gravity', 'plates', 'faults', 'vents', 'drilling', 'quakes'], none: [] };
/** El hielo medido queda arriba: es el campo que más ayuda a leer el resto. */
export const layersOf = (kind: Preset, catalog: Catalog): string[] => PRESETS[kind] ?? (kind === 'heat' ? ['currents', ...catalog.layers.filter(l => l.group === 'heat').map(l => l.id)] : [...catalog.layers.filter(l => (l.bytes ?? 0) < HEAVY && l.id !== 'osi438_20250808').map(l => l.id), 'osi438_20250808']);
