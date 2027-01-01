// SPDX-License-Identifier: AGPL-3.0-or-later
// Polar digital twin for the Cesium globe: IBCSO v2 relief as terrain and BedMachine v4.1
// occupancy sections (rock / water / ice / air). Both grids are measured or compiled products
// published with SHA-256 in data/science (see scripts/build_polar_twin.py); nothing is inferred.
import type { Cartographic, Scene, TerrainProvider } from 'cesium';

interface GridMeta {
  grid: Record<string, number | string>;
  arrays: { name: string; dtype: 'int16' | 'int8'; encoding: 'row-delta' | 'raw' }[];
  nodata: number;
  payload: { file: string; bytes: number; sha256: string };
}
interface Grid { meta: GridMeta; rows: number; cols: number; arrays: Record<string, Int16Array | Int8Array> }

const BASE = import.meta.env.BASE_URL + 'data/science/';
const NORTH_EDGE = -50;
const SEAM_DEGREES = 1;
const SAMPLES = 360;
const cache = new Map<string, Promise<Grid>>();

const hex = (buffer: ArrayBuffer) => [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, '0')).join('');

async function fetchGrid(stem: string): Promise<Grid> {
  const metaResponse = await fetch(BASE + stem + '.json');
  if (!metaResponse.ok) throw new Error(stem + ': metadata unavailable');
  const meta: GridMeta = await metaResponse.json();
  const response = await fetch(BASE + meta.payload.file);
  if (!response.ok) throw new Error(stem + ': grid unavailable');
  const payload = await response.arrayBuffer();
  const header = new Uint8Array(payload);
  if (payload.byteLength !== meta.payload.bytes || header[0] !== 0x1f || header[1] !== 0x8b) {
    throw new Error(stem + ': unexpected gzip payload');
  }
  if (hex(await crypto.subtle.digest('SHA-256', payload)) !== meta.payload.sha256) {
    throw new Error(stem + ': SHA-256 mismatch');
  }
  const stream = new Blob([payload]).stream().pipeThrough(new DecompressionStream('gzip'));
  const bytes = await new Response(stream).arrayBuffer();
  const rows = Number(meta.grid.rows);
  const cols = Number(meta.grid.cols);
  const count = rows * cols;
  const arrays: Grid['arrays'] = {};
  let offset = 0;
  for (const spec of meta.arrays) {
    if (spec.dtype === 'int8') {
      arrays[spec.name] = new Int8Array(bytes.slice(offset, offset + count));
      offset += count;
      continue;
    }
    const values = new Int16Array(bytes.slice(offset, offset + count * 2));
    offset += count * 2;
    if (spec.encoding === 'row-delta') {
      for (let row = 0; row < rows; row++) {
        let acc = 0;
        for (let col = row * cols, end = col + cols; col < end; col++) {
          acc = (acc + values[col]) << 16 >> 16;
          values[col] = acc;
        }
      }
    }
    arrays[spec.name] = values;
  }
  if (offset !== bytes.byteLength) throw new Error(stem + ': unexpected payload size');
  return { meta, rows, cols, arrays };
}

function loadGrid(stem: string) {
  let pending = cache.get(stem);
  if (!pending) {
    pending = fetchGrid(stem).catch(error => {
      cache.delete(stem);
      throw error;
    });
    cache.set(stem, pending);
  }
  return pending;
}

/** Bilinear IBCSO elevation (m) for a WGS84 position, 0 north of the grid. */
function ibcsoSampler(grid: Grid) {
  const { origin_lon, origin_lat, step_lon, step_lat } = grid.meta.grid as Record<string, number>;
  const values = grid.arrays.elevation_m as Int16Array;
  const { rows, cols, meta: { nodata } } = grid;
  const at = (row: number, col: number) => {
    const value = values[row * cols + ((col % cols) + cols) % cols];
    return value === nodata ? 0 : value;
  };
  return (lonDeg: number, latDeg: number) => {
    if (latDeg > NORTH_EDGE) return 0;
    const fx = (lonDeg - origin_lon) / step_lon - 0.5;
    const fy = Math.min(rows - 1, Math.max(0, (latDeg - origin_lat) / step_lat - 0.5));
    const c0 = Math.floor(fx);
    const r0 = Math.floor(fy);
    const r1 = Math.min(rows - 1, r0 + 1);
    const tx = fx - c0;
    const ty = fy - r0;
    const top = at(r0, c0) * (1 - tx) + at(r0, c0 + 1) * tx;
    const bottom = at(r1, c0) * (1 - tx) + at(r1, c0 + 1) * tx;
    const height = top * (1 - ty) + bottom * ty;
    // Visual seam only: the last degree before the grid's northern edge eases to sea level.
    const seam = Math.min(1, (NORTH_EDGE - latDeg) / SEAM_DEGREES);
    return height * seam;
  };
}

/** La rejilla IBCSO v2 tal cual (metros, SHA-256 verificado), para el relieve en WebAssembly. */
export async function loadIbcsoGrid() {
  const grid = await loadGrid('polar_twin_ibcso_surface'), g = grid.meta.grid as Record<string, number>;
  return { values: grid.arrays.elevation_m as Int16Array, originLon: g.origin_lon, originLat: g.origin_lat, stepLon: g.step_lon, stepLat: g.step_lat, rows: grid.rows, cols: grid.cols, nodata: grid.meta.nodata };
}

/** Muestreador IBCSO v2 (metros, SHA-256 verificado) para otros visores, como el visor 3D de OLEA. */
export async function loadIbcsoElevation() {
  return ibcsoSampler(await loadGrid('polar_twin_ibcso_surface'));
}

/** Nearest BedMachine column for a WGS84 position (EPSG:3031, standard parallel 71° S). */
function bedmachineSampler(grid: Grid) {
  const { x0_m, y0_m, dx_m, dy_m } = grid.meta.grid as Record<string, number>;
  const e = Math.sqrt(0.0066943799901413165);
  const rad = Math.PI / 180;
  const t = (angle: number) => Math.tan(Math.PI / 4 - angle / 2) /
    (((1 - e * Math.sin(angle)) / (1 + e * Math.sin(angle))) ** (e / 2));
  const standard = 71 * rad;
  const scale = 6378137 * Math.cos(standard) / Math.sqrt(1 - (e * Math.sin(standard)) ** 2) / t(standard);
  const { surface_m, thickness_m, bed_m, mask } = grid.arrays;
  return (lonDeg: number, latDeg: number) => {
    if (latDeg > -55) return undefined;
    const radius = scale * t(-latDeg * rad);
    const col = Math.round((radius * Math.sin(lonDeg * rad) - x0_m) / dx_m);
    const row = Math.round((radius * Math.cos(lonDeg * rad) - y0_m) / dy_m);
    if (row < 0 || col < 0 || row >= grid.rows || col >= grid.cols) return undefined;
    const i = row * grid.cols + col;
    const bed = bed_m[i];
    if (bed === grid.meta.nodata) return undefined;
    return { surface: surface_m[i], thickness: thickness_m[i], bed, mask: mask[i] };
  };
}

/** Columna de hielo y lecho BedMachine v4.1 (SHA-256 verificado), para otros visores. */
export async function loadBedMachine() {
  return bedmachineSampler(await loadGrid('polar_twin_bedmachine'));
}

type Column = NonNullable<ReturnType<ReturnType<typeof bedmachineSampler>>>;
const COLORS = { rock: '#8a6a48', water: '#2a77b8', grounded: '#eef4f8', floating: '#9fd6ee', air: '#0d2a35', noData: '#555366' };
const PRESETS: Record<string, { label: string; a: [number, number]; b: [number, number] }> = {
  ross: { label: 'Mar de Ross → plataforma de Ross', a: [-75.0, 178.0], b: [-86.0, -160.0] },
  larsen: { label: 'Mar de Weddell → plataforma Larsen C', a: [-67.0, -57.0], b: [-67.2, -66.0] },
  pine: { label: 'Bahía de Pine Island → glaciar', a: [-74.0, -104.5], b: [-75.6, -97.0] },
  vostok: { label: 'Lago subglacial Vostok', a: [-76.0, 103.0], b: [-79.0, 107.5] },
};

export function installPolarTwin(
  scene: Scene,
  Cesium: typeof import('cesium'),
  panel: HTMLElement,
  signal: AbortSignal,
  getBaseTerrain: () => TerrainProvider,
) {
  const root = panel.querySelector<HTMLElement>('[data-polar-twin]')!;
  root.innerHTML = `
    <label class="olea-twin-row"><input type="checkbox" data-twin-relief> Relieve IBCSO v2 (fondo marino y hielo)</label>
    <label>Exageración vertical <output data-twin-exag-value>×6</output>
      <input type="range" min="1" max="25" step="1" value="6" data-twin-exag disabled>
    </label>
    <small role="status" data-twin-relief-status></small>
    <label>Sección de ocupación · BedMachine v4.1
      <select data-twin-preset>
        <option value="">Elige un corte o trázalo en el globo…</option>
        ${Object.entries(PRESETS).map(([id, p]) => `<option value="${id}">${p.label}</option>`).join('')}
      </select>
    </label>
    <div class="olea-world-view"><button type="button" data-twin-draw>Trazar sección (2 clics)</button><button type="button" data-twin-clear hidden>Borrar</button></div>
    <small role="status" data-twin-section-status></small>
    <figure class="olea-twin-figure" hidden>
      <canvas width="560" height="260" role="img" data-twin-canvas></canvas>
      <figcaption data-twin-caption></figcaption>
      <ul class="olea-twin-key">
        <li><i style="background:${COLORS.rock}"></i>Roca</li><li><i style="background:${COLORS.water}"></i>Agua</li>
        <li><i style="background:${COLORS.grounded}"></i>Hielo apoyado</li><li><i style="background:${COLORS.floating}"></i>Hielo flotante</li>
        <li><i style="background:${COLORS.air}"></i>Aire</li><li><i style="background:${COLORS.noData}"></i>Sin datos</li>
      </ul>
    </figure>
    <small>Datos medidos y compilados, no inferidos: IBCSO v2 (doi:10.1594/PANGAEA.937574) y BedMachine Antarctica v4.1 (NSIDC-0756; Morlighem et al. 2020). Altitudes sobre el nivel medio del mar.</small>`;
  const relief = root.querySelector<HTMLInputElement>('[data-twin-relief]')!;
  const exag = root.querySelector<HTMLInputElement>('[data-twin-exag]')!;
  const exagValue = root.querySelector<HTMLOutputElement>('[data-twin-exag-value]')!;
  const reliefStatus = root.querySelector<HTMLElement>('[data-twin-relief-status]')!;
  const preset = root.querySelector<HTMLSelectElement>('[data-twin-preset]')!;
  const draw = root.querySelector<HTMLButtonElement>('[data-twin-draw]')!;
  const clearButton = root.querySelector<HTMLButtonElement>('[data-twin-clear]')!;
  const sectionStatus = root.querySelector<HTMLElement>('[data-twin-section-status]')!;
  const figure = root.querySelector<HTMLElement>('.olea-twin-figure')!;
  const canvas = root.querySelector<HTMLCanvasElement>('[data-twin-canvas]')!;
  const caption = root.querySelector<HTMLElement>('[data-twin-caption]')!;
  const { globe } = scene;
  let previousExaggeration = 1;
  let twinTerrain: TerrainProvider | undefined;
  let visible = false;
  let picking: Cartographic[] | undefined;
  let line: import('cesium').GroundPolylinePrimitive | undefined;
  let ends: import('cesium').BillboardCollection | undefined;
  let sectionRequest = 0;

  async function enableRelief() {
    reliefStatus.textContent = 'Cargando IBCSO v2 (3,2 MB, verificado por SHA-256)…';
    try {
      const sample = ibcsoSampler(await loadGrid('polar_twin_ibcso_surface'));
      if (!relief.checked || signal.aborted) return;
      const size = 33;
      const tilingScheme = new Cesium.GeographicTilingScheme();
      twinTerrain ??= new Cesium.CustomHeightmapTerrainProvider({
        width: size,
        height: size,
        tilingScheme,
        credit: 'IBCSO v2 (doi:10.1594/PANGAEA.937574)',
        callback: (x, y, level) => {
          const rect = tilingScheme.tileXYToRectangle(x, y, level);
          const heights = new Float32Array(size * size);
          if (Cesium.Math.toDegrees(rect.south) > NORTH_EDGE) return heights;
          const west = Cesium.Math.toDegrees(rect.west);
          const north = Cesium.Math.toDegrees(rect.north);
          const dLon = (Cesium.Math.toDegrees(rect.east) - west) / (size - 1);
          const dLat = (north - Cesium.Math.toDegrees(rect.south)) / (size - 1);
          for (let j = 0; j < size; j++) {
            for (let i = 0; i < size; i++) heights[j * size + i] = sample(west + i * dLon, north - j * dLat);
          }
          return heights;
        },
      });
      if (globe.terrainProvider !== twinTerrain) {
        previousExaggeration = scene.verticalExaggeration;
      }
      globe.terrainProvider = twinTerrain;
      scene.verticalExaggeration = exag.valueAsNumber;
      exag.disabled = false;
      reliefStatus.textContent = 'Relieve medido al sur de 50° S; al norte el globo queda al nivel del mar mientras este modo está activo.';
      scene.requestRender();
    } catch (error) {
      console.warn('[OLEA] IBCSO relief unavailable', error);
      relief.checked = false;
      reliefStatus.textContent = 'Relieve IBCSO no disponible.';
    }
  }

  function disableRelief() {
    if (twinTerrain && globe.terrainProvider === twinTerrain) {
      globe.terrainProvider = getBaseTerrain();
      scene.verticalExaggeration = previousExaggeration;
    }
    exag.disabled = true;
    reliefStatus.textContent = '';
    scene.requestRender();
  }

  relief.addEventListener('change', () => (relief.checked ? void enableRelief() : disableRelief()), { signal });
  exag.addEventListener('input', () => {
    exagValue.textContent = '×' + exag.value;
    if (relief.checked) {
      scene.verticalExaggeration = exag.valueAsNumber;
      scene.requestRender();
    }
  }, { signal });

  function resetSectionDisplay() {
    if (line) scene.groundPrimitives.remove(line);
    if (ends) scene.primitives.remove(ends);
    line = undefined;
    ends = undefined;
    figure.hidden = true;
    clearButton.hidden = true;
    scene.requestRender();
  }

  function clearSection() {
    sectionRequest++;
    picking = undefined;
    draw.textContent = 'Trazar sección (2 clics)';
    sectionStatus.textContent = '';
    resetSectionDisplay();
  }

  function drawSection(points: (Column | undefined)[], kms: number[], total: number) {
    const ctx = canvas.getContext('2d')!;
    const { width, height } = canvas;
    const pad = { left: 72, right: 10, top: 14, bottom: 26 };
    const known = points.filter(p => p !== undefined);
    const lo = Math.min(-200, ...known.map(p => p.bed));
    const hi = Math.max(200, ...known.map(p => p.surface));
    const span = hi - lo;
    const Y = (value: number) => pad.top + (hi - value) / span * (height - pad.top - pad.bottom);
    const X = (km: number) => pad.left + km / total * (width - pad.left - pad.right);
    ctx.fillStyle = COLORS.air;
    ctx.fillRect(0, 0, width, height);
    const band = (x0: number, x1: number, from: number, to: number, color: string) => {
      if (to <= from) return;
      ctx.fillStyle = color;
      ctx.fillRect(x0, Y(to), x1 - x0 + 0.6, Y(from) - Y(to));
    };
    points.forEach((p, i) => {
      const x0 = X(i ? (kms[i - 1] + kms[i]) / 2 : 0);
      const x1 = X(i < kms.length - 1 ? (kms[i] + kms[i + 1]) / 2 : total);
      if (!p) {
        band(x0, x1, lo, hi, COLORS.noData);
        return;
      }
      const base = p.thickness > 0 ? p.surface - p.thickness : p.surface;
      band(x0, x1, lo, p.bed, COLORS.rock);
      if (p.mask === 0) band(x0, x1, p.bed, 0, COLORS.water);
      if (p.thickness > 0) {
        if (base > p.bed + 1) band(x0, x1, p.bed, base, COLORS.water);
        band(x0, x1, Math.max(base, p.bed), p.surface, p.mask === 3 ? COLORS.floating : COLORS.grounded);
      }
    });
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#ffffffaa';
    ctx.beginPath();
    ctx.moveTo(pad.left, Y(0));
    ctx.lineTo(width - pad.right, Y(0));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#d9eef0';
    ctx.font = '16px system-ui, sans-serif';
    ctx.textAlign = 'right';
    const metres = new Intl.NumberFormat('es', { maximumFractionDigits: 0 });
    for (const value of [hi, 0, lo]) ctx.fillText(metres.format(value) + ' m', pad.left - 6, Y(value) + 5);
    ctx.textAlign = 'left';
    ctx.fillText('A', pad.left, height - 6);
    ctx.textAlign = 'right';
    ctx.fillText(metres.format(total) + ' km · B', width - pad.right, height - 6);
  }

  async function runSection(a: Cartographic, b: Cartographic) {
    const request = ++sectionRequest;
    resetSectionDisplay();
    sectionStatus.textContent = 'Cargando BedMachine v4.1 (3,9 MB, verificado por SHA-256)…';
    try {
      const sample = bedmachineSampler(await loadGrid('polar_twin_bedmachine'));
      if (request !== sectionRequest || signal.aborted) return;
      const geodesic = new Cesium.EllipsoidGeodesic(a, b);
      const total = geodesic.surfaceDistance / 1000;
      const kms: number[] = [];
      const columns: (Column | undefined)[] = [];
      const scratch = new Cesium.Cartographic();
      for (let i = 0; i < SAMPLES; i++) {
        const f = i / (SAMPLES - 1);
        const p = geodesic.interpolateUsingFraction(f, scratch);
        kms.push(f * total);
        columns.push(sample(Cesium.Math.toDegrees(p.longitude), Cesium.Math.toDegrees(p.latitude)));
      }
      const known = columns.filter(c => c !== undefined);
      if (known.length < SAMPLES / 4) {
        sectionStatus.textContent = 'La sección queda fuera de la malla de BedMachine (Antártida y su plataforma, al sur de ~60° S).';
        return;
      }
      const step = total / (SAMPLES - 1);
      const km = (test: (c: Column) => boolean) => step * columns.reduce((weight, column, index) => {
        if (!column || !test(column)) return weight;
        return weight + (index === 0 || index === columns.length - 1 ? 0.5 : 1);
      }, 0);
      const maxIce = Math.max(0, ...known.map(c => c.thickness));
      const cavity = Math.max(0, ...known.map(c => (c.thickness > 0 ? c.surface - c.thickness - c.bed : 0)));
      const deepest = Math.min(...known.map(c => c.bed));
      const n = new Intl.NumberFormat('es', { maximumFractionDigits: 0 });
      const summary = `${n.format(total)} km · océano abierto ${n.format(km(c => c.mask === 0))} km · hielo flotante ` +
        `${n.format(km(c => c.mask === 3))} km · hielo apoyado ${n.format(km(c => c.mask === 2 || c.mask === 4))} km. ` +
        `Espesor máximo de hielo ${n.format(maxIce)} m; mayor columna de agua bajo el hielo ${n.format(cavity)} m; ` +
        `lecho más profundo ${n.format(deepest)} m.` + (known.length < SAMPLES ? ' Los tramos sin cobertura se muestran como «Sin datos».' : '');
      drawSection(columns, kms, total);
      canvas.setAttribute('aria-label', 'Sección de ocupación roca, agua y hielo. ' + summary);
      caption.textContent = summary;
      figure.hidden = false;
      const spacing = new Intl.NumberFormat('es', { maximumSignificantDigits: 3 }).format(step);
      sectionStatus.textContent = `Muestras cada ${spacing} km en este corte · malla BedMachine de 5 km · vecino más cercano, sin interpolación.`;

      const positions = [a, b].map(c => Cesium.Cartographic.toCartesian(c));
      line = scene.groundPrimitives.add(new Cesium.GroundPolylinePrimitive({
        geometryInstances: new Cesium.GeometryInstance({
          geometry: new Cesium.GroundPolylineGeometry({ positions, width: 4 }),
          attributes: { color: Cesium.ColorGeometryInstanceAttribute.fromColor(Cesium.Color.fromCssColorString('#ffd166')) },
        }),
        appearance: new Cesium.PolylineColorAppearance(),
      }));
      ends = scene.primitives.add(new Cesium.BillboardCollection({ scene }));
      positions.forEach((position, i) => ends!.add({
        position,
        image: endpointImage(i ? 'B' : 'A'),
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
      }));
      line.show = visible;
      ends.show = visible;
      clearButton.hidden = false;
      scene.requestRender();
    } catch (error) {
      if (request !== sectionRequest || signal.aborted) return;
      resetSectionDisplay();
      console.warn('[OLEA] BedMachine section unavailable', error);
      sectionStatus.textContent = 'Sección BedMachine no disponible.';
    }
  }

  function endpointImage(letter: string) {
    const c = document.createElement('canvas');
    c.width = c.height = 28;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffd166';
    g.beginPath();
    g.arc(14, 14, 12, 0, 2 * Math.PI);
    g.fill();
    g.fillStyle = '#071c25';
    g.font = 'bold 15px system-ui, sans-serif';
    g.textAlign = 'center';
    g.fillText(letter, 14, 19);
    return c.toDataURL();
  }

  preset.addEventListener('change', () => {
    const chosen = PRESETS[preset.value];
    if (!chosen) return;
    picking = undefined;
    draw.textContent = 'Trazar sección (2 clics)';
    const [a, b] = [chosen.a, chosen.b].map(([lat, lon]) => Cesium.Cartographic.fromDegrees(lon, lat));
    void runSection(a, b);
    const mid = new Cesium.EllipsoidGeodesic(a, b).interpolateUsingFraction(0.5);
    scene.camera.flyTo({
      destination: Cesium.Cartesian3.fromRadians(mid.longitude, mid.latitude, 1_600_000),
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 2,
    });
  }, { signal });
  draw.addEventListener('click', () => {
    if (picking) {
      picking = undefined;
      draw.textContent = 'Trazar sección (2 clics)';
      sectionStatus.textContent = '';
      return;
    }
    picking = [];
    preset.value = '';
    draw.textContent = 'Cancelar trazado';
    sectionStatus.textContent = 'Haz clic en el punto A del globo.';
  }, { signal });
  clearButton.addEventListener('click', () => {
    preset.value = '';
    clearSection();
  }, { signal });

  const handler = new Cesium.ScreenSpaceEventHandler(scene.canvas);
  handler.setInputAction((event: { position: import('cesium').Cartesian2 }) => {
    if (!picking || !visible) return;
    const ray = scene.camera.getPickRay(event.position);
    const hit = ray && scene.globe.pick(ray, scene);
    if (!hit) return;
    const point = Cesium.Cartographic.fromCartesian(hit);
    point.height = 0;
    picking.push(point);
    if (picking.length === 1) {
      sectionStatus.textContent = 'Ahora haz clic en el punto B.';
      return;
    }
    const [a, b] = picking;
    picking = undefined;
    draw.textContent = 'Trazar sección (2 clics)';
    void runSection(a, b);
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  return {
    setVisible(next: boolean) {
      visible = next;
      if (line) line.show = next;
      if (ends) ends.show = next;
      if (!next) {
        picking = undefined;
        draw.textContent = 'Trazar sección (2 clics)';
        if (relief.checked) {
          relief.checked = false;
          disableRelief();
        }
      }
    },
    destroy() {
      handler.destroy();
      if (relief.checked) disableRelief();
      clearSection();
    },
  };
}
