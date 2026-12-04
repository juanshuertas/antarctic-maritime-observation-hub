// SPDX-License-Identifier: AGPL-3.0-or-later
import type { Cartesian3, CesiumWidget, TerrainProvider } from 'cesium';
import type { VisionMode } from './tactical-vision';
import { installFlightHeat } from './world-flight-heat';
import { installPolarTwin } from './world-polar-twin';
import './world-explorer.css';

export interface TrafficObservation {
  label: string;
  position: Cartesian3;
  observedAt: number;
  expiresAt: number;
  range: number;
}

export function installWorldExplorer(
  widget: CesiumWidget,
  Cesium: typeof import('cesium'),
  icons: Record<'vessel' | 'aircraft' | 'satellite', string>,
  vision: { setMode: (mode: VisionMode) => void; mode: () => VisionMode },
  overlay: HTMLElement,
  getBaseTerrain: () => TerrainProvider,
) {
  const { camera, scene } = widget;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const easingFunction = Cesium.EasingFunction.SINUSOIDAL_IN_OUT;
  const panel = document.createElement('details');
  panel.className = 'olea-world-explorer';
  panel.innerHTML = `
    <summary>Explorar la Tierra</summary>
    <div class="olea-world-controls">
      <output aria-label="Posición de la cámara"></output>
      <button type="button" class="olea-world-follow" hidden>Seguir</button>
      <small class="olea-world-traffic" role="status"></small>
      <form id="olea-world-coordinates">
        <label>Latitud <input name="lat" type="number" min="-90" max="90" step="any" required></label>
        <label>Longitud <input name="lon" type="number" min="-180" max="180" step="any" required></label>
        <button type="submit">Ir</button>
      </form>
      <div class="olea-world-movement" role="group" aria-label="Movimiento de la cámara">
        <button type="button" data-move="KeyA" aria-label="Izquierda">←</button>
        <button type="button" data-move="KeyW" aria-label="Avanzar">↑</button>
        <button type="button" data-move="KeyS" aria-label="Retroceder">↓</button>
        <button type="button" data-move="KeyD" aria-label="Derecha">→</button>
        <button type="button" data-move="KeyQ" aria-label="Descender">−</button>
        <button type="button" data-move="KeyE" aria-label="Ascender">+</button>
      </div>
      <div class="olea-world-view">
        <button type="submit" form="olea-world-coordinates" value="oblique">Vista oblicua</button>
        <label><input type="checkbox" checked> Luz solar</label>
      </div>
      <details class="olea-world-flight">
        <summary>Vista dron</summary>
        <div class="olea-world-view">
          <button type="button" data-flight="oblique">Oblicua</button>
          <button type="button" data-flight="nadir">Cenital</button>
        </div>
        <label>Visión
          <select data-vision>
            <option value="NONE">Natural</option>
            <option value="FLIR">FLIR · color simulado</option>
            <option value="NVG">Nocturna · simulada</option>
          </select>
        </label>
        <label>Mapa de calor científico
          <select data-flight-heat><option value="">Desactivado</option></select>
        </label>
        <small role="status" data-heat-status></small>
      </details>
      <details class="olea-world-twin">
        <summary>Gemelo 3D polar</summary>
        <div class="olea-twin" data-polar-twin></div>
      </details>
      <details class="olea-world-legend">
        <summary>Símbolos del mapa</summary>
        <ul>
          <li><img data-icon="vessel" alt=""> <span><b>Buque · AIS</b> — última posición reportada.</span></li>
          <li><img data-icon="aircraft" alt=""> <span><b>Avión · ADS-B</b> — posición transmitida por la aeronave.</span></li>
          <li><img data-icon="satellite" alt=""> <span><b>Satélite</b> — posición calculada a partir de elementos orbitales.</span></li>
          <li><span aria-hidden="true">⌒</span> <span><b>Corredor RAATD</b> — recorrido entre posiciones de fauna marcadas.</span></li>
          <li><span aria-hidden="true">▦</span> <span><b>Mapa de calor</b> — observaciones agregadas por celda.</span></li>
        </ul>
        <small>Imágenes y relieve: Esri y colaboradores. Vista global de respaldo: NASA Blue Marble.</small>
      </details>
      <small>W A S D para moverte · Q E para bajar y subir · arrastra para orientar la vista</small>
    </div>`;
  document.body.append(panel);

  for (const [type, icon] of Object.entries(icons)) {
    panel.querySelector<HTMLImageElement>(`[data-icon="${type}"]`)!.src = icon;
  }
  const form = panel.querySelector('form')!;
  const sunlight = panel.querySelector<HTMLInputElement>('.olea-world-view input')!;
  const lat = form.querySelector<HTMLInputElement>('[name=lat]')!;
  const lon = form.querySelector<HTMLInputElement>('[name=lon]')!;
  const output = panel.querySelector('output')!;
  const followButton = panel.querySelector<HTMLButtonElement>('.olea-world-follow')!;
  const trafficStatus = panel.querySelector('.olea-world-traffic')!;
  let readObservation: (() => TrafficObservation | undefined) | undefined;
  let followTimer: number | undefined;
  let lastPosition: Cartesian3 | undefined;

  function endFollow(message = '') {
    if (followTimer !== undefined) {
      window.clearInterval(followTimer);
      camera.lookAtTransform(Cesium.Matrix4.IDENTITY);
      scene.requestRender();
    }
    followTimer = undefined;
    lastPosition = undefined;
    followButton.textContent = 'Seguir';
    trafficStatus.textContent = message;
  }

  function updateFollow() {
    const observation = readObservation?.();
    followButton.hidden = !observation || observation.expiresAt <= Date.now();
    if (!observation || observation.expiresAt <= Date.now()) {
      endFollow('Sin reporte reciente');
      return;
    }
    if (!Cesium.Cartesian3.equals(lastPosition, observation.position)) {
      camera.lookAt(observation.position, new Cesium.HeadingPitchRange(camera.heading, -Math.PI / 4, observation.range));
      lastPosition = observation.position;
      scene.requestRender();
    }
    const status = `${observation.label} · reporte de las ${new Date(observation.observedAt).toLocaleTimeString('es')}`;
    if (trafficStatus.textContent !== status) trafficStatus.textContent = status;
  }

  const movement = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE']);
  const pressed = new Set<string>();
  const pointers = new Map<number, string>();
  const listeners = new AbortController();
  const { signal } = listeners;
  const visionSelect = panel.querySelector<HTMLSelectElement>('[data-vision]')!;
  visionSelect.value = vision.mode();
  visionSelect.addEventListener('change', () => vision.setMode(visionSelect.value as VisionMode), { signal });
  const flightHeat = installFlightHeat(scene, Cesium, panel, () => vision.setMode('NONE'), signal);
  const polarTwin = installPolarTwin(scene, Cesium, panel, signal, getBaseTerrain);
  overlay.addEventListener('olea-vision-change', () => {
    visionSelect.value = vision.mode();
    if (visionSelect.value !== 'NONE') flightHeat.reset();
  }, { signal });
  panel.querySelectorAll<HTMLButtonElement>('[data-flight]').forEach(button => {
    button.addEventListener('click', () => {
      endFollow();
      stop();
      camera.cancelFlight();
      const center = new Cesium.Cartesian2(scene.canvas.clientWidth / 2, scene.canvas.clientHeight / 2);
      const ray = camera.getPickRay(center);
      const current = camera.positionCartographic;
      const target = (ray && scene.globe.pick(ray, scene)) ??
        Cesium.Cartesian3.fromRadians(current.longitude, current.latitude);
      camera.flyToBoundingSphere(new Cesium.BoundingSphere(target, 1), {
        duration: reducedMotion.matches ? 0 : 1.2,
        easingFunction,
        offset: new Cesium.HeadingPitchRange(
          camera.heading,
          button.dataset.flight === 'nadir' ? -Cesium.Math.PI_OVER_TWO : Cesium.Math.toRadians(-50),
          Cesium.Math.clamp(Cesium.Cartesian3.distance(camera.positionWC, target), 1_000, 240_000),
        ),
      });
    }, { signal });
  });
  const locale = new Intl.NumberFormat('es', { maximumFractionDigits: 0 });
  const horizontal = new Cesium.Cartesian3();
  let frame = 0;
  let previousTime = 0;

  function showPosition() {
    const position = camera.positionCartographic;
    const coordinates = [position.latitude, position.longitude]
      .map(value => Cesium.Math.toDegrees(value).toFixed(3));
    const text = `${coordinates.join('°, ')}° · ${locale.format(position.height)} m elipsoidales`;
    if (output.textContent !== text) output.textContent = text;
  }

  function stop() {
    pressed.clear();
    pointers.clear();
    cancelAnimationFrame(frame);
    frame = 0;
    previousTime = 0;
  }

  function move(keys: ReadonlySet<string>, dt: number) {
    const forward = Number(keys.has('KeyW')) - Number(keys.has('KeyS'));
    const right = Number(keys.has('KeyD')) - Number(keys.has('KeyA'));
    const up = Number(keys.has('KeyE')) - Number(keys.has('KeyQ'));
    const current = camera.positionCartographic;
    const heading = camera.heading;
    const step = Cesium.Math.clamp(current.height * 0.7, 150, 2_000_000) * dt;
    if (forward || right || up) {
      const distance = Math.hypot(forward, right);
      const localFrame = Cesium.Transforms.eastNorthUpToFixedFrame(camera.positionWC);
      Cesium.Cartesian3.fromElements(
        (Math.sin(heading) * forward + Math.cos(heading) * right) * step / Math.max(1, distance),
        (Math.cos(heading) * forward - Math.sin(heading) * right) * step / Math.max(1, distance),
        0, horizontal,
      );
      const candidate = Cesium.Ellipsoid.WGS84.cartesianToCartographic(
        Cesium.Matrix4.multiplyByPoint(localFrame, horizontal, horizontal),
      );
      const minimum = Math.max(0, scene.globe.getHeight(candidate) ?? 0) + 100;
      const height = Cesium.Math.clamp(current.height + up * step, minimum, 35_000_000);
      camera.setView({
        destination: Cesium.Cartesian3.fromRadians(candidate.longitude, candidate.latitude, height),
        orientation: { heading, pitch: camera.pitch, roll: camera.roll },
      });
      scene.requestRender();
    }
  }

  function tick(time: number) {
    frame = 0;
    const dt = previousTime ? Math.min((time - previousTime) / 1000, 0.05) : 0;
    previousTime = time;
    const keys = new Set([...pressed, ...pointers.values()]);
    move(keys, dt);
    if (keys.size) frame = requestAnimationFrame(tick);
    else previousTime = 0;
  }

  function start() {
    endFollow();
    camera.cancelFlight();
    if (!frame) {
      previousTime = performance.now() - 16;
      tick(performance.now());
    }
  }

  panel.addEventListener('toggle', () => {
    if (panel.open) showPosition();
    else {
      stop();
      endFollow();
    }
  }, { signal });
  sunlight.checked = scene.globe.enableLighting;
  sunlight.addEventListener('change', () => {
    scene.globe.enableLighting = sunlight.checked;
    scene.requestRender();
  }, { signal });
  form.addEventListener('submit', event => {
    event.preventDefault();
    endFollow();
    stop();
    const duration = reducedMotion.matches ? 0 : 2.5;
    if (event.submitter instanceof HTMLButtonElement && event.submitter.value === 'oblique') {
      const target = Cesium.Cartographic.fromDegrees(lon.valueAsNumber, lat.valueAsNumber);
      target.height = Math.max(0, scene.globe.getHeight(target) ?? 0);
      camera.flyToBoundingSphere(new Cesium.BoundingSphere(Cesium.Cartographic.toCartesian(target), 1), {
        duration,
        easingFunction,
        offset: new Cesium.HeadingPitchRange(0, Cesium.Math.toRadians(-38), 24_000),
      });
      scene.requestRender();
      return;
    }
    camera.flyTo({
      destination: Cesium.Cartesian3.fromDegrees(lon.valueAsNumber, lat.valueAsNumber, 30_000),
      orientation: { heading: 0, pitch: -Cesium.Math.PI_OVER_TWO, roll: 0 },
      duration,
      easingFunction,
    });
    scene.requestRender();
  }, { signal });
  followButton.addEventListener('click', () => {
    if (followTimer !== undefined) {
      endFollow();
      return;
    }
    stop();
    camera.cancelFlight();
    followTimer = window.setInterval(updateFollow, 1000);
    followButton.textContent = 'Dejar de seguir';
    updateFollow();
  }, { signal });
  scene.canvas.addEventListener('pointerdown', () => {
    if (followTimer !== undefined) endFollow();
  }, { signal });
  scene.canvas.addEventListener('wheel', () => {
    if (followTimer !== undefined) endFollow();
  }, { signal });
  panel.addEventListener('pointerdown', event => {
    const button = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-move]');
    if (!button || event.button !== 0) return;
    button.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, button.dataset.move!);
    start();
  }, { signal });
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    panel.addEventListener(name, event => pointers.delete(event.pointerId), { signal });
  }
  panel.addEventListener('click', event => {
    const key = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-move]')?.dataset.move;
    if (!key || event.detail !== 0) return;
    endFollow();
    camera.cancelFlight();
    move(new Set([key]), 0.016);
  }, { signal });
  window.addEventListener('keydown', event => {
    if (!panel.open || panel.hidden || event.altKey || event.ctrlKey || event.metaKey ||
        !movement.has(event.code) || (event.target instanceof HTMLElement &&
        event.target.closest('input, textarea, select, [contenteditable]'))) return;
    event.preventDefault();
    if (pressed.has(event.code)) return;
    pressed.add(event.code);
    start();
  }, { signal });
  window.addEventListener('keyup', event => pressed.delete(event.code), { signal });
  window.addEventListener('blur', stop, { signal });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
  }, { signal });
  const detach = scene.postRender.addEventListener(() => {
    if (panel.open && !panel.hidden) showPosition();
  });
  panel.hidden = true;
  return {
    selectTraffic(read?: () => TrafficObservation | undefined) {
      if (panel.hidden) return;
      endFollow();
      readObservation = read;
      const observation = read?.();
      followButton.hidden = !observation || observation.expiresAt <= Date.now();
      if (!followButton.hidden) {
        followButton.textContent = `Seguir ${observation?.label}`;
        panel.open = true;
      }
    },
    setVisible(visible: boolean) {
      panel.hidden = !visible;
      flightHeat.setVisible(visible);
      polarTwin.setVisible(visible);
      if (!visible) {
        endFollow();
        readObservation = undefined;
        followButton.hidden = true;
        stop();
        panel.open = false;
        camera.cancelFlight();
      }
    },
    destroy() {
      endFollow();
      stop();
      detach();
      listeners.abort();
      flightHeat.destroy();
      polarTwin.destroy();
      panel.remove();
    },
  };
}
