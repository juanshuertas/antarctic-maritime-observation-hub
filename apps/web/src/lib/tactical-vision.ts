// Visión táctica para los modos 3D de Cesium (GLOBE / SAT / SURTE): post-proceso FLIR (paleta
// "ironbow" sobre la luminancia renderizada) y NVG (fósforo verde con grano y viñeta), más un
// roster de contactos a ≤250 km del punto seleccionado.
//
// Honestidad: FLIR/NVG son *estilos de visualización* sobre la imagen renderizada; no son datos
// térmicos ni de intensificación de luz. El roster usa los mismos feeds abiertos del mapa
// (Open Waters AIS, ADS-B observado, SGP4) y mide distancia geodésica a la posición pulsada.

import type { Feature, Point } from 'geojson';
import { fetchOpenVessels } from './open-vessel-feed';
import { fetchOpenAircraft } from './observatory-traffic';
import { getActiveSatellitePositions } from './observatory-orbits';
import { haversineKm } from './live-spatial-feeds';

export type VisionMode = 'NONE' | 'FLIR' | 'NVG';
export const ROSTER_RADIUS_KM = 250;

const FLIR_SHADER = `
uniform sampler2D colorTexture;
in vec2 v_textureCoordinates;
vec3 ironbow(float t) {
  t = clamp(t, 0.0, 1.0);
  vec3 c0 = vec3(0.0, 0.0, 0.05), c1 = vec3(0.35, 0.0, 0.55), c2 = vec3(0.85, 0.15, 0.25);
  vec3 c3 = vec3(1.0, 0.6, 0.0), c4 = vec3(1.0, 1.0, 0.85);
  if (t < 0.25) return mix(c0, c1, t / 0.25);
  if (t < 0.5) return mix(c1, c2, (t - 0.25) / 0.25);
  if (t < 0.75) return mix(c2, c3, (t - 0.5) / 0.25);
  return mix(c3, c4, (t - 0.75) / 0.25);
}
void main() {
  vec3 rgb = texture(colorTexture, v_textureCoordinates).rgb;
  float lum = czm_luminance(rgb);
  out_FragColor = vec4(ironbow(pow(lum, 0.8)), 1.0);
}`;

const NVG_SHADER = `
uniform sampler2D colorTexture;
uniform float time;
in vec2 v_textureCoordinates;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
void main() {
  vec3 rgb = texture(colorTexture, v_textureCoordinates).rgb;
  float lum = clamp(czm_luminance(rgb) * 1.8, 0.0, 1.0);
  float grain = (hash(v_textureCoordinates * 900.0) - 0.5) * 0.12;
  vec2 d = v_textureCoordinates - 0.5;
  float vignette = smoothstep(0.75, 0.25, length(d));
  float lines = 0.92 + 0.08 * sin(v_textureCoordinates.y * 1400.0);
  out_FragColor = vec4(vec3(0.15, 1.0, 0.35) * (lum + grain) * vignette * lines, 1.0);
}`;

export interface RosterContact {
  kind: 'Buque AIS' | 'Aeronave ADS-B' | 'Satélite (SGP4)';
  name: string;
  distanceKm: number;
  source: string;
}

export async function contactsWithin(lat: number, lon: number, radiusKm = ROSTER_RADIUS_KM): Promise<RosterContact[]> {
  const settled = await Promise.allSettled([fetchOpenVessels(), fetchOpenAircraft(), getActiveSatellitePositions()]);
  const contacts: RosterContact[] = [];
  const add = (features: Feature[], kind: RosterContact['kind'], name: (p: any) => string, source: string) => {
    for (const feature of features) {
      if (feature.geometry?.type !== 'Point') continue;
      const [flon, flat] = (feature.geometry as Point).coordinates;
      const km = haversineKm(lon, lat, flon, flat);
      if (km <= radiusKm) contacts.push({ kind, name: name(feature.properties ?? {}), distanceKm: Math.round(km), source });
    }
  };
  if (settled[0].status === 'fulfilled') add(settled[0].value.data.features, 'Buque AIS',
    p => String(p.ship_name || p.name || p.mmsi || 'Buque'), 'Open Waters AIS (ODbL)');
  if (settled[1].status === 'fulfilled') add(settled[1].value.data.features, 'Aeronave ADS-B',
    p => String(p.callsign || p.flight || p.icao24 || 'Aeronave'), 'ADS-B observado');
  // Satellite sub-points: distance is measured on the ground track, not slant range.
  if (settled[2].status === 'fulfilled') add(settled[2].value.data.features, 'Satélite (SGP4)',
    p => String(p.name || p.norad_id), 'SatNOGS/CelesTrak · SGP4');
  return contacts.sort((a, b) => a.distanceKm - b.distanceKm);
}

/** Installs the vision toggle and roster panel over a CesiumWidget. Shares the vision controls with the flight panel. */
export function installTacticalVision(widget: any, Cesium: any, container: HTMLElement) {
  let stage: any = null;
  let mode: VisionMode = 'NONE';
  const start = performance.now();
  // El contenedor `overlay` de Cesium (cesium-sat-orbital-v16.ts, makeOverlay()) fija su
  // propio zIndex:'8' en su stacking context: cualquier descendiente, por alto que sea su
  // propio z-index, queda tapado por la UI de React de MapPage (bottom nav z-[450],
  // selector de modo z-[220], botón de cabecera z-[235]) -- confirmado con
  // document.elementFromPoint() en Playwright a 390×844. Igual que el panel multiespecie en
  // cesium-sat-orbital-v16.ts, este panel se añade directamente a document.body con
  // position:fixed y un z-index muy alto para escapar ese stacking context, y se sincroniza
  // su visibilidad con un MutationObserver sobre el estilo de `overlay` ya que deja de ser
  // descendiente suyo.
  const mobileNav = window.matchMedia('(max-width: 767px)').matches;
  const panel = document.createElement('div');
  panel.setAttribute('data-testid', 'tactical-vision');
  panel.style.cssText = `position:fixed;right:12px;bottom:${mobileNav ? 76 : 12}px;z-index:2147483000;max-width:min(320px,calc(100vw - 32px));`
    + 'background:rgba(2,10,20,.82);border:1px solid rgba(88,213,227,.35);border-radius:10px;padding:8px;'
    + 'font:11px system-ui;color:#dff7ff;pointer-events:auto';
  const buttons = document.createElement('div');
  buttons.style.cssText = 'display:flex;gap:6px;margin-bottom:4px';
  const roster = document.createElement('div');
  roster.setAttribute('data-testid', 'contact-roster');
  roster.textContent = `Pulsa el globo: contactos a ≤${ROSTER_RADIUS_KM} km`;
  const note = document.createElement('small');
  note.style.opacity = '.65';
  note.textContent = 'FLIR/NVG: estilos sobre la imagen renderizada, no datos térmicos.';
  const setMode = (next: VisionMode) => {
    if (mode === next && container.dataset.visionMode === next) return;
    mode = next;
    if (stage) { widget.scene.postProcessStages.remove(stage); stage = null; }
    if (next !== 'NONE') {
      stage = new Cesium.PostProcessStage({
        fragmentShader: next === 'FLIR' ? FLIR_SHADER : NVG_SHADER,
        uniforms: next === 'NVG' ? { time: () => (performance.now() - start) / 1000 } : {},
      });
      widget.scene.postProcessStages.add(stage);
    }
    container.dataset.visionMode = next;
    for (const child of Array.from(buttons.children) as HTMLButtonElement[]) {
      child.setAttribute('aria-pressed', String(child.dataset.mode === next));
      child.style.background = child.dataset.mode === next ? '#0e7490' : 'transparent';
    }
    container.dispatchEvent(new Event('olea-vision-change'));
    widget.scene.requestRender();
  };
  for (const [value, label] of [['NONE', 'Normal'], ['FLIR', 'FLIR / térmico'], ['NVG', 'NVG']] as const) {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.mode = value;
    button.textContent = label;
    button.style.cssText = 'border:1px solid rgba(88,213,227,.4);border-radius:6px;padding:2px 6px;color:inherit';
    button.addEventListener('click', () => setMode(value));
    buttons.appendChild(button);
  }
  panel.append(buttons, roster, note);
  document.body.appendChild(panel);
  const syncPanelVisibility = () => { panel.style.display = container.style.display === 'none' ? 'none' : ''; };
  syncPanelVisibility();
  const overlayObserver = new MutationObserver(syncPanelVisibility);
  overlayObserver.observe(container, { attributes: true, attributeFilter: ['style'] });
  setMode('NONE');

  let request = 0;
  const handler = new Cesium.ScreenSpaceEventHandler(widget.scene.canvas);
  handler.setInputAction(async (click: { position: unknown }) => {
    const cartesian = widget.camera.pickEllipsoid(click.position, widget.scene.globe.ellipsoid);
    if (!cartesian) return;
    const carto = Cesium.Cartographic.fromCartesian(cartesian);
    const lat = Cesium.Math.toDegrees(carto.latitude), lon = Cesium.Math.toDegrees(carto.longitude);
    const id = ++request;
    roster.textContent = `Buscando contactos a ≤${ROSTER_RADIUS_KM} km de ${lat.toFixed(2)}°, ${lon.toFixed(2)}°…`;
    const contacts = await contactsWithin(lat, lon);
    if (id !== request) return;
    (window as any).__oleaContactRoster = { lat, lon, radiusKm: ROSTER_RADIUS_KM, contacts };
    roster.replaceChildren();
    const title = document.createElement('strong');
    title.textContent = `${contacts.length} contactos a ≤${ROSTER_RADIUS_KM} km · ${lat.toFixed(2)}°, ${lon.toFixed(2)}°`;
    roster.appendChild(title);
    const list = document.createElement('ul');
    list.style.cssText = 'max-height:140px;overflow:auto;margin:4px 0;padding-left:14px';
    for (const contact of contacts.slice(0, 25)) {
      const item = document.createElement('li');
      item.textContent = `${contact.kind} · ${contact.name} · ${contact.distanceKm} km`;
      item.title = contact.source;
      list.appendChild(item);
    }
    roster.appendChild(list);
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);

  (window as any).__oleaTacticalVision = { setMode, mode: () => mode };
  return { setMode, mode: () => mode, destroy() {
    handler.destroy();
    if (stage) widget.scene.postProcessStages.remove(stage);
    overlayObserver.disconnect();
    panel.remove();
  } };
}
