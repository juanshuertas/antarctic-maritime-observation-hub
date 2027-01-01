// Resultados de IBM Quantum en el observatorio polar (MapLibre).
// Lee data/science/quantum_kernel_layers.geojson (scripts/build_quantum_map_layers.py, SHA-256 en
// scientific_products.json): un punto por muestra con lo observado, la predicción del modelo con núcleo
// cuántico, la del modelo clásico RBF y quién acertó. Corridas reales en ibm_kingston e ibm_fez (31 dic 2026).
// Es un experimento: ninguna otra capa del mapa cambia por él.
import type { LeafLayerItem } from './hierarchical-layers';
import type { LayerDefinition } from './layer-registry';

export const QUANTUM_KERNEL_LAYER_ID = 'quantum_kernel_ibm';

const CREDIT = 'IBM Quantum (ibm_kingston, ibm_fez) · núcleo de fidelidad ZZ vs RBF · OLEA';

export const quantumKernelTreeItem: LeafLayerItem = {
  id: QUANTUM_KERNEL_LAYER_ID,
  label: 'Núcleo cuántico IBM · quién acierta (experimento)',
  subdomain: 'quantum_ml',
  domain: 'ENVIRONMENT',
  description:
    'Seis preguntas resueltas con un modelo de núcleo cuántico en una QPU real de IBM y con un modelo clásico: ' +
    'hielo marino desde la atmósfera (navegación), pausas de señal AIS (seguridad marítima), pingüinos u otra fauna ' +
    '(conservación), densidad de krill (pesca) y plancton en estaciones 4D y 5D. Verde: acierta solo el cuántico; ' +
    'naranja: solo el clásico; azul: los dos; gris: ninguno. Predicciones fuera de pliegue. Empatan en hielo, AIS y fauna; ' +
    'el clásico gana en krill y estaciones.',
  provider: 'IBM Quantum / OLEA',
  dataset: 'quantum_kernel_layers.geojson',
  variable: 'acierta',
  enabled: false,
  opacity: 0.95,
  health: 'AMBER',
  healthLabel: 'EXPERIMENTO CUÁNTICO',
  recordCount: 272,
  hasDataInView: false,
  unit: 'puntos',
  license: 'Datos de origen con sus licencias; GFW CC BY-NC 4.0',
};

export const quantumKernelRegistry: Record<string, LayerDefinition> = {
  [QUANTUM_KERNEL_LAYER_ID]: {
    id: QUANTUM_KERNEL_LAYER_ID,
    name: quantumKernelTreeItem.label,
    category: 'AMBIENTE',
    type: 'geojson',
    sdg: 14,
    sdgColor: '#0A97D9',
    source: {
      type: 'geojson',
      url: `${import.meta.env.BASE_URL}data/science/quantum_kernel_layers.geojson`,
      attribution: CREDIT,
    },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 3.5, 5, 6, 8, 9],
      'circle-color': ['match', ['get', 'acierta'],
        'solo_cuantico', '#34d399', 'solo_clasico', '#fb923c', 'ambos', '#60a5fa', '#94a3b8'],
      'circle-stroke-width': 1,
      'circle-stroke-color': '#0f172a',
    },
  },
};

const WHO: Record<string, string> = {
  solo_cuantico: 'acierta solo el modelo cuántico',
  solo_clasico: 'acierta solo el modelo clásico',
  ambos: 'aciertan los dos modelos',
  ninguno: 'no acierta ninguno',
};

function value(task: unknown, v: unknown): string {
  if (typeof v !== 'number') return '—';
  return task === 'classification' ? (v >= 0.5 ? 'sí' : 'no') : v.toFixed(2);
}

export function describeQuantumKernelFeature(id: string, props: Record<string, unknown>) {
  if (id !== QUANTUM_KERNEL_LAYER_ID) return null;
  const extras = Object.entries(props)
    .filter(([k, v]) => k.startsWith('x_') && typeof v === 'number')
    .map(([k, v]) => `${k.slice(2).replace(/_/g, ' ')}: ${Number(v).toFixed(2)}`);
  const parts = [
    String(props.pregunta ?? ''),
    `Observado: ${value(props.tarea, props.observado)} · cuántico: ${value(props.tarea, props.cuantico)} · clásico: ${value(props.tarea, props.clasico)}`,
    WHO[String(props.acierta)] ?? null,
    extras.length ? extras.join(' · ') : null,
    `QPU ${String(props.equipo ?? '?')}, ${String(props.disparos ?? '?')} disparos por circuito, job ${String(props.job ?? '?')}`,
    'Experimento: predicción fuera de pliegue, no un producto operativo',
    CREDIT,
  ];
  return { name: `${String(props.sector ?? 'Cuántico')} · núcleo cuántico IBM`, description: parts.filter(Boolean).join(' · ') };
}
