import type { LeafLayerItem } from './hierarchical-layers';
import type { LayerDefinition } from './layer-registry';

const id = 'olea_visual_coverage';

export const visualCoverageTreeItem: LeafLayerItem = {
  id,
  label: 'Avance de revisión visual antártica',
  domain: 'OBSERVATIONS_EVIDENCE',
  subdomain: 'field_observations',
  description: '114 instalaciones COMNAP (cian) y tres destinos aéreos documentados (ámbar). ' +
    'Avance al 9 de diciembre de 2026: cuatro medios de Instagram revisados, dos con témpanos ' +
    'y ubicación regional, cero aptos para entrenamiento. Los puntos representan instalaciones y destinos.',
  provider: 'COMNAP / operadores aéreos / OLEA',
  dataset: 'olea_visual_coverage.geojson',
  variable: 'kind',
  license: 'Metadatos de fuentes citadas',
  enabled: false,
  opacity: 0.95,
  health: 'AMBER',
  healthLabel: 'REVISIÓN EN CURSO',
  recordCount: 117,
  hasDataInView: false,
  unit: 'puntos de referencia',
};

export const visualCoverageRegistry: Record<string, LayerDefinition> = {
  [id]: {
    id,
    name: visualCoverageTreeItem.label,
    category: 'AMBIENTE',
    type: 'geojson',
    sdg: 14,
    sdgColor: '#0A97D9',
    source: {
      type: 'geojson',
      url: `${import.meta.env.BASE_URL}data/science/olea_visual_coverage.geojson`,
      attribution: visualCoverageTreeItem.provider,
    },
    paint: {
      'circle-radius': ['case', ['==', ['get', 'kind'], 'logistica'], 8, 4],
      'circle-color': ['case', ['==', ['get', 'kind'], 'logistica'], '#fbbf24', '#67e8f9'],
      'circle-stroke-color': '#0f172a',
      'circle-stroke-width': 1.5,
    },
  },
};
