// Semanas con paso de Sentinel-1 por celda de 0,1° (Península, verano 2023-24). Resultado del cuaderno
// OLEA_completo convertido por scripts/build_radar_coverage_layer.py. Muestra huecos de observación,
// no buques: GFW no registró detecciones SAR en esta zona, así que no se compara AIS con radar.
import type { LeafLayerItem } from './hierarchical-layers';
import type { LayerDefinition } from './layer-registry';

export const RADAR_COVERAGE_LAYER_ID = 'radar_coverage_peninsula';

export const radarCoverageTreeItem: LeafLayerItem = {
  id: RADAR_COVERAGE_LAYER_ID,
  label: 'Dónde mira el radar · Sentinel-1 2023-24',
  domain: 'OBSERVATIONS_EVIDENCE',
  subdomain: 'field_observations',
  description:
    'De las 22 semanas del verano 2023-24, en cuántas pasó Sentinel-1 (IW GRDH) sobre cada celda marina ' +
    'de la Península. Rojo: ninguna; 71 % de las celdas. Sin paso no significa sin tráfico, y un paso ' +
    'no significa que se haya detectado un buque.',
  provider: 'Copernicus Sentinel-1 / OLEA',
  dataset: 'radar_coverage_peninsula.geojson',
  variable: 'weeks',
  license: 'Catálogo Copernicus Sentinel, acceso abierto con atribución',
  enabled: false,
  opacity: 0.55,
  health: 'BLUE',
  healthLabel: 'CALCULADO 2023-24',
  recordCount: 18643,
  hasDataInView: false,
  unit: 'celdas',
};

export const radarCoverageRegistry: Record<string, LayerDefinition> = {
  [RADAR_COVERAGE_LAYER_ID]: {
    id: RADAR_COVERAGE_LAYER_ID,
    name: radarCoverageTreeItem.label,
    category: 'AMBIENTE',
    type: 'geojson',
    sdg: 14,
    sdgColor: '#0A97D9',
    source: {
      type: 'geojson',
      url: `${import.meta.env.BASE_URL}data/science/radar_coverage_peninsula.geojson`,
      attribution: 'Contiene datos Copernicus Sentinel modificados (2023-2024) · OLEA',
    },
    paint: {
      'fill-color': ['step', ['get', 'weeks'], '#b91c1c', 1, '#f59e0b', 8, '#a3e635', 15, '#22d3ee'],
      'fill-antialias': false,
    },
  },
};

export function describeRadarCoverage(id: string, props: Record<string, unknown>) {
  if (id !== RADAR_COVERAGE_LAYER_ID) return null;
  return {
    country: 'Zona del Tratado Antártico (al sur de 60° S)',
    name: `Radar: ${props.weeks} de ${props.total} semanas`,
    description: `Sentinel-1 pasó en ${props.weeks} de ${props.total} semanas (nov 2023 a mar 2024). ` +
      (props.weeks === 0 ? 'Nadie miró aquí con este radar: no se sabe si hubo tráfico.' : 'Un paso no implica buque detectado.'),
  };
}
