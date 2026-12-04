// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Scene } from 'cesium';
import type { FeatureCollection, Point } from 'geojson';

const products = new Map([
  ['krill_density_heatmap', { label: 'Densidad de krill', source: 'KRILLBASE', field: 'density', countLabel: 'celdas', unit: 'ind/m²' }],
  ['cetaceans_heatmap', { label: 'Registros de cetáceos', source: 'RAATD', field: 'count', countLabel: 'celdas', unit: 'posiciones' }],
  ['microplastics_southern_ocean_heatmap', { label: 'Microplásticos', source: 'NOAA NCEI', field: 'concentration', countLabel: 'muestras', unit: 'piezas/m³' }],
]);

export function installFlightHeat(
  scene: Scene,
  Cesium: typeof import('cesium'),
  panel: HTMLElement,
  resetVision: () => void,
  signal: AbortSignal,
) {
  const select = panel.querySelector<HTMLSelectElement>('[data-flight-heat]')!;
  const status = panel.querySelector<HTMLElement>('[data-heat-status]')!;
  const disk = document.createElement('canvas');
  disk.width = disk.height = 24;
  const context = disk.getContext('2d')!;
  context.fillStyle = 'white';
  context.beginPath();
  context.arc(12, 12, 11, 0, 2 * Math.PI);
  context.fill();
  const image = disk.toDataURL();
  let active: AbortController | undefined;
  let markers: import('cesium').BillboardCollection | undefined;
  let visible = false;

  for (const [id, product] of products) select.add(new Option(product.label, id));

  function clear() {
    active?.abort();
    active = undefined;
    if (markers) scene.primitives.remove(markers);
    markers = undefined;
    scene.requestRender();
  }

  select.addEventListener('change', async () => {
    clear();
    const id = select.value;
    const product = products.get(id);
    status.textContent = '';
    if (!product) return;
    resetVision();
    const request = new AbortController();
    active = request;
    status.textContent = 'Cargando observaciones…';
    try {
      const response = await fetch(import.meta.env.BASE_URL + 'data/heatmaps/' + id + '.json', { signal: request.signal });
      if (!response.ok) throw new Error('Producto no disponible');
      const data: FeatureCollection<Point, Record<string, unknown>> = await response.json();
      if (request.signal.aborted) return;
      const points = data.features.flatMap(({ geometry, properties }) => {
        if (geometry?.type !== 'Point') return [];
        const [lon, lat] = geometry.coordinates;
        const value = properties?.[product.field];
        if (!Number.isFinite(lon) || Math.abs(lon) > 180 || !Number.isFinite(lat) || Math.abs(lat) > 90 ||
            typeof value !== 'number' || !Number.isFinite(value) || value < 0) return [];
        return [{ lon, lat, value }];
      });
      if (!points.length) throw new Error('Producto sin observaciones disponibles');
      const maximum = points.reduce((max, point) => Math.max(max, point.value), 0);
      const low = Cesium.Color.fromCssColorString('#35c9ea');
      const high = Cesium.Color.fromCssColorString('#ff692f');
      const collection = new Cesium.BillboardCollection({ scene, blendOption: Cesium.BlendOption.TRANSLUCENT });
      markers = collection;
      scene.primitives.add(collection);
      collection.show = visible;
      for (const { lon, lat, value } of points) {
        const intensity = maximum ? Math.log1p(value) / Math.log1p(maximum) : 0;
        collection.add({
          position: Cesium.Cartesian3.fromDegrees(lon, lat, 30),
          image,
          color: Cesium.Color.lerp(low, high, intensity, new Cesium.Color()).withAlpha(0.85),
          scale: 0.35 + intensity * 0.45,
        });
      }
      const maxText = new Intl.NumberFormat('es', { maximumSignificantDigits: 4 }).format(maximum);
      status.textContent = product.source + ' · ' + points.length + ' ' + product.countLabel + ' · azul → naranja: 0–' + maxText +
        ' ' + product.unit + ' (escala logarítmica)';
      scene.requestRender();
    } catch (error) {
      if (!request.signal.aborted) {
        console.warn('No se pudo cargar la capa de calor del globo', error);
        clear();
        status.textContent = 'Capa no disponible.';
      }
    }
  }, { signal });

  return {
    setVisible(next: boolean) {
      visible = next;
      if (markers) {
        markers.show = next;
        scene.requestRender();
      }
    },
    reset() {
      if (!select.value) return;
      select.value = '';
      status.textContent = '';
      clear();
    },
    destroy: clear,
  };
}
