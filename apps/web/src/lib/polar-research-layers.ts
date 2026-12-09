import type { LeafLayerItem } from './hierarchical-layers';
import type { LayerDefinition } from './layer-registry';
import products from './polar-research-products.json';

export const polarRepositories = products.repositories;
export const polarBaseline = products.baseline;
export const polarScalarLayerIds = products.layers
  .filter(({ palette }) => palette.length > 0)
  .map(({ id }) => id);

export function findPolarRepositories(query: string) {
  return polarRepositories.filter(({ name, role, status }) =>
    [name, role, status].some((text) => text.toLowerCase().includes(query)),
  );
}

const layersById = new Map(products.layers.map((layer) => [layer.id, layer]));

function provider(id: string) {
  if (id.startsWith('polar_osi438_')) return 'EUMETSAT OSI SAF';
  if (id === 'polar_sentinel1_footprints') return 'ASF DAAC / Copernicus Sentinel-1';
  return 'Copernicus C3S / ARCO-ERA5 vía Earth2Studio';
}

export const polarResearchTreeItems: LeafLayerItem[] = products.layers.map((layer) => ({
  id: layer.id,
  label: layer.label,
  subdomain: layer.group,
  domain: 'ENVIRONMENT',
  description: layer.description,
  provider: provider(layer.id),
  dataset: layer.label,
  variable: layer.unit,
  unit: layer.unit,
  enabled: false,
  opacity: 0.85,
  health: 'BLUE',
  healthLabel: 'ARCHIVO HISTÓRICO',
  hasDataInView: false,
  recordCount: layer.count,
  license: layer.credit,
}));

export const polarResearchRegistry: Record<string, LayerDefinition> = Object.fromEntries(
  products.layers.map((layer): [string, LayerDefinition] => {
    const [low, middle, high] = layer.palette;
    return [layer.id, {
      id: layer.id,
      name: layer.label,
      category: 'AMBIENTE',
      type: 'geojson',
      sdg: 13,
      sdgColor: '#3F7E44',
      source: {
        type: 'geojson',
        url: `${import.meta.env.BASE_URL}data/science/${layer.id}.geojson`,
        attribution: layer.credit,
      },
      paint: layer.palette.length ? {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 2, 2, 7, 5],
        'circle-color': [
          'interpolate', ['linear'], ['get', 'value'],
          low, '#312e81', middle, '#0ea5e9', high, '#faf089',
        ],
        'circle-stroke-width': 0.3,
        'circle-stroke-color': '#cbd5e1',
      } : {
        'line-color': '#fbbf24',
        'line-width': 2,
      },
    }];
  }),
);

export function describePolarResearchFeature(id: string, props: Record<string, unknown>) {
  const layer = layersById.get(id);
  if (!layer) return null;
  return {
    name: typeof props.value === 'number'
      ? `${layer.label} · ${props.value} ${layer.unit}`
      : String(props.name ?? layer.label),
    description: [props.date, layer.description, layer.credit].filter(Boolean).join(' · '),
  };
}
