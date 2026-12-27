// Fotos georreferenciadas que la gente subió con licencia abierta (iNaturalist/GBIF y Wikimedia
// Commons), al sur de 60° S. Producto: scripts/build_people_photos_layer.py.
import type { LeafLayerItem } from './hierarchical-layers';
import type { LayerDefinition } from './layer-registry';

export const PEOPLE_PHOTOS_LAYER_ID = 'people_photos_open';

export const peoplePhotosTreeItem: LeafLayerItem = {
  id: PEOPLE_PHOTOS_LAYER_ID,
  label: 'Fotos de personas · licencia abierta',
  domain: 'OBSERVATIONS_EVIDENCE',
  subdomain: 'field_observations',
  description:
    'Fotos con ubicación publicadas por viajeros y científicos en iNaturalist y Wikimedia Commons. ' +
    'Clic para ver la foto, el autor y la licencia. Verde: iNaturalist; ámbar: Commons. ' +
    'Muestra dónde se tomaron fotos, no cuántos animales ni visitantes hay.',
  provider: 'iNaturalist vía GBIF / Wikimedia Commons',
  dataset: 'people_photos.geojson',
  variable: 'photo',
  license: 'CC0, CC BY, CC BY-SA o dominio público, según cada foto',
  enabled: false,
  opacity: 0.95,
  health: 'BLUE',
  healthLabel: 'FOTOS CON LICENCIA',
  recordCount: 4604,
  hasDataInView: false,
  unit: 'fotos',
};

export const peoplePhotosRegistry: Record<string, LayerDefinition> = {
  [PEOPLE_PHOTOS_LAYER_ID]: {
    id: PEOPLE_PHOTOS_LAYER_ID,
    name: peoplePhotosTreeItem.label,
    category: 'AMBIENTE',
    type: 'geojson',
    sdg: 14,
    sdgColor: '#0A97D9',
    source: {
      type: 'geojson',
      url: `${import.meta.env.BASE_URL}data/science/people_photos.geojson`,
      attribution: peoplePhotosTreeItem.provider,
    },
    paint: {
      'circle-radius': ['interpolate', ['linear'], ['zoom'], 1, 3, 5, 6, 10, 9],
      'circle-color': ['match', ['get', 'origin'], 'Wikimedia Commons', '#fbbf24', '#4ade80'],
      'circle-stroke-color': '#0f172a',
      'circle-stroke-width': 1,
    },
  },
};

export function describePeoplePhoto(id: string, props: Record<string, unknown>) {
  if (id !== PEOPLE_PHOTOS_LAYER_ID) return null;
  return {
    country: 'Zona del Tratado Antártico (al sur de 60° S)',
    name: String(props.title ?? 'Foto'),
    description: [
      `Foto de ${props.author}`, props.date || 'sin fecha', props.license, props.origin,
      props.approx ? 'Ubicación aproximada: a menos de 10 km de este punto' : null,
    ].filter(Boolean).join(' · '),
  };
}
