import type { LeafLayerItem } from './hierarchical-layers';
import type { LayerDefinition } from './layer-registry';

import { observationDataPath, observationLayerId as id } from './olea-observation-atlas';

export const visualCoverageTreeItem: LeafLayerItem = {
  id,
  label: 'Avance de revisión visual antártica',
  domain: 'OBSERVATIONS_EVIDENCE',
  subdomain: 'field_observations',
  description: '83 estaciones y 31 instalaciones de apoyo COMNAP, tres referencias aéreas y un piloto. ' +
    'Verde: original visual pendiente de fecha/licencia; azul: etiqueta reconocida; violeta: enlace candidato; ' +
    'cian: catálogo sin enlace identificado o apoyo; ámbar: logística; rosa: piloto cámara–satélite. ' +
    '31 de 83 estaciones tienen un ID candidato; ninguna pieza social ingresó a ML. ' +
    'Los puntos de estación representan el catálogo y no la ubicación exacta de una toma.',
  provider: 'COMNAP / operadores aéreos / PERMATHERMAL / NASA POWER / OLEA',
  dataset: 'olea_visual_coverage.geojson',
  variable: 'kind',
  license: 'Metadatos de fuentes citadas',
  enabled: false,
  opacity: 0.95,
  health: 'AMBER',
  healthLabel: 'REVISIÓN EN CURSO',
  recordCount: 118,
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
      url: `${import.meta.env.BASE_URL}${observationDataPath}`,
      attribution: visualCoverageTreeItem.provider,
    },
    paint: {
      'circle-radius': ['match', ['get', 'kind'], 'logistica', 8, 'piloto', 8,
        ['match', ['get', 'review_status'], 'evidencia_pendiente', 7, 'etiqueta_reconocida', 6, 4]],
      'circle-color': ['match', ['get', 'kind'], 'logistica', '#fbbf24', 'piloto', '#f472b6',
        ['match', ['get', 'review_status'], 'evidencia_pendiente', '#4ade80',
          'etiqueta_reconocida', '#60a5fa', 'enlace_candidato', '#c4b5fd', '#67e8f9']],
      'circle-stroke-color': '#0f172a',
      'circle-stroke-width': 1.5,
    },
  },
};
