// SPDX-License-Identifier: AGPL-3.0-or-later
// Resultados de IBM Quantum en los cuatro mapas (plano One Ocean, globo 3D, Antártida 4D y reportes).
// Lee science/quantum_kernel_layers.geojson, que escribe scripts/build_quantum_map_layers.py desde las corridas reales
// en ibm_kingston e ibm_fez (31 dic 2026) con su SHA-256 en scientific_products.json. Cada punto dice qué se observó,
// qué predijo el modelo con núcleo cuántico, qué predijo el clásico y quién acertó. Es un experimento: no cambia
// ninguna otra capa del mapa.
import type { CatalogLayer } from './catalog';

const BASE: Omit<CatalogLayer, 'id' | 'es' | 'en' | 'glyph' | 'color' | 'only'> = {
  group: 'science', file: 'science/quantum_kernel_layers.geojson', kind: 'modelo', how: 'glyph', status: 'disponible',
  world: true, name: 'nombre', time: '2026-12-31', method: 'SVM y kernel ridge con núcleo cuántico de fidelidad ZZ frente a RBF clásico, validación cruzada',
  source: 'IBM Quantum (ibm_kingston, ibm_fez) sobre ERA5, Global Fishing Watch, OBIS/GBIF, KRILLBASE y estaciones WAP 2024',
  license: 'Datos de origen con sus licencias; GFW CC BY-NC 4.0', reference: 'docs/OLEA_QUANTUM_KERNEL.md',
  note: 'Experimento con 118 a 253 disparos por circuito. El cuántico empata con el clásico en hielo marino, pausas AIS y fauna, y pierde en krill y estaciones 4D/5D.',
};

export const QUANTUM_LAYERS: CatalogLayer[] = [
  { ...BASE, id: 'quantum_only', es: 'Cuántico: acierta solo el cuántico', en: 'Quantum: only the quantum model is right', glyph: 'star', color: '#34d399', only: { acierta: 'solo_cuantico' } },
  { ...BASE, id: 'quantum_classical_only', es: 'Cuántico: acierta solo el clásico', en: 'Quantum: only the classical model is right', glyph: 'triangle', color: '#fb923c', only: { acierta: 'solo_clasico' } },
  { ...BASE, id: 'quantum_both', es: 'Cuántico: aciertan los dos', en: 'Quantum: both models are right', glyph: 'circle', color: '#60a5fa', only: { acierta: 'ambos' } },
  { ...BASE, id: 'quantum_none', es: 'Cuántico: no acierta ninguno', en: 'Quantum: neither model is right', glyph: 'cross', color: '#94a3b8', only: { acierta: 'ninguno' } },
];
