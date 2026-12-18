// SPDX-License-Identifier: AGPL-3.0-or-later
// Visor 3D propio de OLEA: relieve IBCSO v2 (SHA-256 verificado) en proyección polar,
// satélites de observación con etiqueta a su altura real (SGP4 + estima, técnica adaptada
// de gods-eye-view, MIT) con clic para seguir, y carga local de modelos del ROV (.glb) o
// splats (.ply/.spz/.splat/.ksplat) exportados por el cuaderno OLEA_completo (sección 23).
// Splats con Spark (MIT, World Labs). Nada se inventa: sin archivo no hay modelo del ROV.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DObject, CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { FeatureCollection, Point } from 'geojson';

const R_KM = 6371;
const KM_PER_UNIT = 100;
const NORTH_EDGE = -50;
const RELIEF_EXAGGERATION = 25;
const GRID = 320;
const SAT_MAX_LAT = -45;

/** Proyección estereográfica polar sur, en unidades de 100 km (x este, z hacia el meridiano 180°). */
function project(lonDeg: number, latDeg: number) {
  const colat = ((90 + latDeg) * Math.PI) / 180;
  const r = (2 * R_KM * Math.tan(colat / 2)) / KM_PER_UNIT;
  const lon = (lonDeg * Math.PI) / 180;
  return { x: r * Math.sin(lon), z: r * Math.cos(lon) };
}

function unproject(x: number, z: number) {
  const r = Math.hypot(x, z) * KM_PER_UNIT;
  const lat = (2 * Math.atan(r / (2 * R_KM)) * 180) / Math.PI - 90;
  const lon = (Math.atan2(x, z) * 180) / Math.PI;
  return { lon, lat };
}

/** Paleta propia de OLEA para el relieve (no copia otros sitios). */
function reliefColor(elevationM: number, out: THREE.Color) {
  if (elevationM > 0) return out.setRGB(0.78 + Math.min(1, elevationM / 4000) * 0.2, 0.86 + Math.min(1, elevationM / 4000) * 0.12, 0.92);
  const t = Math.min(1, -elevationM / 6000);
  // somero → profundo: turquesa grisáceo → azul tinta
  return out.setRGB(0.36 - 0.33 * t, 0.62 - 0.52 * t, 0.66 - 0.48 * t);
}

async function buildRelief(): Promise<THREE.Mesh> {
  const { loadIbcsoElevation } = await import('../lib/world-polar-twin');
  const sample = await loadIbcsoElevation();
  const edge = project(0, NORTH_EDGE).z;
  const positions = new Float32Array((GRID + 1) * (GRID + 1) * 3);
  const colors = new Float32Array(positions.length);
  const inside = new Uint8Array((GRID + 1) * (GRID + 1));
  const color = new THREE.Color();
  for (let j = 0; j <= GRID; j++) {
    for (let i = 0; i <= GRID; i++) {
      const k = j * (GRID + 1) + i;
      const x = -edge + (2 * edge * i) / GRID;
      const z = -edge + (2 * edge * j) / GRID;
      const { lon, lat } = unproject(x, z);
      const ok = lat <= NORTH_EDGE;
      inside[k] = ok ? 1 : 0;
      const elevation = ok ? sample(lon, lat) : 0;
      positions[k * 3] = x;
      positions[k * 3 + 1] = ((elevation / 1000) / KM_PER_UNIT) * RELIEF_EXAGGERATION;
      positions[k * 3 + 2] = z;
      reliefColor(elevation, color);
      colors[k * 3] = color.r;
      colors[k * 3 + 1] = color.g;
      colors[k * 3 + 2] = color.b;
    }
  }
  const index: number[] = [];
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const a = j * (GRID + 1) + i;
      const b = a + 1;
      const c = a + GRID + 1;
      const d = c + 1;
      if (inside[a] && inside[b] && inside[c] && inside[d]) index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 }));
}

type SatProps = { norad_id: number; name: string; altitude_km: number; source: string };
type SatView = { group: THREE.Group; marker: THREE.Mesh; tether: THREE.Line; label: CSS2DObject; props: SatProps };

interface Props { english?: boolean; onClose: () => void }

export default function OleaVisor3D({ english = false, onClose }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<{
    loadFile: (file: File) => Promise<void>;
    showAntarctica: () => void;
    flip: () => void;
    stopFollowing: () => void;
  } | null>(null);
  const [status, setStatus] = useState(english ? 'Loading IBCSO v2 relief…' : 'Cargando relieve IBCSO v2…');
  const [satStatus, setSatStatus] = useState('');
  const [following, setFollowing] = useState<string | null>(null);
  const [mode, setMode] = useState<'antarctica' | 'rov'>('antarctica');
  const [rovInfo, setRovInfo] = useState('');

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let disposed = false;
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(host.clientWidth, host.clientHeight);
    host.appendChild(renderer.domElement);
    const labels = new CSS2DRenderer();
    labels.setSize(host.clientWidth, host.clientHeight);
    labels.domElement.style.position = 'absolute';
    labels.domElement.style.inset = '0';
    labels.domElement.style.pointerEvents = 'none';
    host.appendChild(labels.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#030b12');
    const camera = new THREE.PerspectiveCamera(50, host.clientWidth / host.clientHeight, 0.001, 2000);
    camera.position.set(0, 70, 55);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.maxDistance = 400;
    scene.add(new THREE.HemisphereLight('#dbe9f5', '#0b2233', 1.1));
    const sun = new THREE.DirectionalLight('#ffffff', 1.4);
    sun.position.set(40, 60, 20);
    scene.add(sun);

    const antarctica = new THREE.Group();
    const rov = new THREE.Group();
    rov.visible = false;
    scene.add(antarctica, rov);
    let needsRender = true;
    const invalidate = () => { needsRender = true; };
    controls.addEventListener('change', invalidate);

    // Relieve IBCSO
    buildRelief().then(mesh => {
      if (disposed) { mesh.geometry.dispose(); return; }
      antarctica.add(mesh);
      setStatus(english
        ? `IBCSO v2 relief (DOI 10.1594/PANGAEA.937574) · vertical ×${RELIEF_EXAGGERATION} · satellites at true height`
        : `Relieve IBCSO v2 (DOI 10.1594/PANGAEA.937574) · vertical ×${RELIEF_EXAGGERATION} · satélites a altura real`);
      invalidate();
    }).catch(error => setStatus((english ? 'IBCSO relief unavailable: ' : 'Relieve IBCSO no disponible: ') + String(error?.message ?? error)));

    // Satélites con etiqueta, seguibles con clic
    const satellites = new Map<number, SatView>();
    const satGeometry = new THREE.OctahedronGeometry(0.45);
    const satMaterial = new THREE.MeshBasicMaterial({ color: '#7ee6ff' });
    const satFollowMaterial = new THREE.MeshBasicMaterial({ color: '#ffd166' });
    const tetherMaterial = new THREE.LineBasicMaterial({ color: '#7ee6ff', transparent: true, opacity: 0.35 });
    let followId: number | null = null;
    const lastFollowed = new THREE.Vector3();

    function placeSatellites(points: FeatureCollection<Point>) {
      const seen = new Set<number>();
      for (const feature of points.features) {
        const props = feature.properties as SatProps | null;
        if (!props) continue;
        const [lon, lat] = feature.geometry.coordinates;
        if (lat > SAT_MAX_LAT) continue;
        seen.add(props.norad_id);
        let view = satellites.get(props.norad_id);
        if (!view) {
          const group = new THREE.Group();
          const marker = new THREE.Mesh(satGeometry, satMaterial);
          marker.userData.norad = props.norad_id;
          const tether = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), tetherMaterial);
          const tag = document.createElement('div');
          tag.className = 'rounded bg-[#030b12cc] px-1.5 py-0.5 font-mono text-[10px] text-[#bdefff] whitespace-nowrap';
          const label = new CSS2DObject(tag);
          label.position.set(0, 1.1, 0);
          marker.add(label);
          group.add(marker, tether);
          antarctica.add(group);
          view = { group, marker, tether, label, props };
          satellites.set(props.norad_id, view);
        }
        view.props = props;
        const { x, z } = project(lon, lat);
        const y = props.altitude_km / KM_PER_UNIT;
        view.marker.position.set(x, y, z);
        const line = view.tether.geometry.getAttribute('position') as THREE.BufferAttribute;
        line.setXYZ(0, x, 0, z);
        line.setXYZ(1, x, y, z);
        line.needsUpdate = true;
        view.label.element.textContent = `${props.name} · ${props.altitude_km} km`;
      }
      for (const [id, view] of satellites) {
        const visible = seen.has(id);
        view.group.visible = visible;
        if (!visible && id === followId) stopFollowing();
      }
      invalidate();
    }

    let satTimer = 0;
    import('../lib/observatory-orbits').then(async orbits => {
      const first = await orbits.getActiveSatellitePositions();
      if (disposed) return;
      setSatStatus(`${first.bundled ? (english ? 'Public snapshot' : 'Instantánea pública') : 'CelesTrak'} · TLE ${first.catalogDate ?? '—'} · SGP4 + ${english ? 'dead reckoning' : 'estima'}`);
      placeSatellites(first.data);
      satTimer = window.setInterval(() => {
        if (document.hidden || !antarctica.visible) return;
        const points = orbits.reckonedSatellitePositions();
        if (points) placeSatellites(points);
      }, 1000);
    }).catch(error => setSatStatus((english ? 'Satellites unavailable: ' : 'Satélites no disponibles: ') + String(error?.message ?? error)));

    function stopFollowing() {
      const view = followId !== null ? satellites.get(followId) : undefined;
      if (view) view.marker.material = satMaterial;
      followId = null;
      setFollowing(null);
      invalidate();
    }

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2();
    let downAt: { x: number; y: number } | null = null;
    const onDown = (event: PointerEvent) => { downAt = { x: event.clientX, y: event.clientY }; };
    const onUp = (event: PointerEvent) => {
      if (!downAt || Math.hypot(event.clientX - downAt.x, event.clientY - downAt.y) > 4 || !antarctica.visible) return;
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      raycaster.params.Line = { threshold: 0.3 };
      const markers = [...satellites.values()].filter(view => view.group.visible).map(view => view.marker);
      const hit = raycaster.intersectObjects(markers, false)[0];
      if (!hit) return;
      stopFollowing();
      followId = hit.object.userData.norad as number;
      const view = satellites.get(followId)!;
      view.marker.material = satFollowMaterial;
      lastFollowed.copy(view.marker.position);
      setFollowing(view.props.name);
      invalidate();
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') stopFollowing(); };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);
    window.addEventListener('keydown', onKey);

    // ROV: modelo (.glb/.gltf) o splat (.ply/.spz/.splat/.ksplat) desde un archivo local
    let spark: THREE.Object3D | null = null;
    let rovObject: THREE.Object3D | null = null;
    const grid = new THREE.GridHelper(20, 20, '#2b6f80', '#12323d');
    rov.add(grid);

    function fit(object: THREE.Object3D, box: THREE.Box3) {
      const size = box.getSize(new THREE.Vector3());
      const center = box.getCenter(new THREE.Vector3());
      const radius = Math.max(size.x, size.y, size.z, 0.5);
      object.position.sub(center);
      grid.position.y = -size.y / 2;
      grid.scale.setScalar(Math.max(1, radius / 10));
      controls.target.set(0, 0, 0);
      camera.position.set(radius * 1.2, radius * 0.8, radius * 1.2);
      camera.near = radius / 1000;
      camera.updateProjectionMatrix();
      return size;
    }

    async function loadFile(file: File) {
      const name = file.name.toLowerCase();
      const bytes = await file.arrayBuffer();
      if (rovObject) { rov.remove(rovObject); (rovObject as { dispose?: () => void }).dispose?.(); rovObject = null; }
      stopFollowing();
      if (/\.(ply|spz|splat|ksplat|sog)$/.test(name)) {
        const { SparkRenderer, SplatMesh } = await import('@sparkjsdev/spark');
        if (!spark) { spark = new SparkRenderer({ renderer }); scene.add(spark); }
        const splat = new SplatMesh({ fileBytes: new Uint8Array(bytes), fileName: file.name });
        await splat.initialized;
        if (disposed) return;
        const holder = new THREE.Group();
        holder.add(splat);
        const size = fit(splat, splat.getBoundingBox());
        rovObject = holder;
        rov.add(holder);
        setRovInfo(`${file.name} · splat · ${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} ${english ? 'units' : 'unidades'}`);
      } else if (/\.(glb|gltf)$/.test(name)) {
        const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
        const gltf = await new GLTFLoader().parseAsync(bytes, '');
        if (disposed) return;
        const holder = new THREE.Group();
        holder.add(gltf.scene);
        const size = fit(gltf.scene, new THREE.Box3().setFromObject(gltf.scene));
        rovObject = holder;
        rov.add(holder);
        setRovInfo(`${file.name} · ${english ? 'model' : 'modelo'} · ${size.x.toFixed(2)} × ${size.y.toFixed(2)} × ${size.z.toFixed(2)} m`);
      } else {
        setRovInfo(english ? 'Unsupported file: use .glb, .gltf, .ply, .spz, .splat or .ksplat' : 'Archivo no admitido: usa .glb, .gltf, .ply, .spz, .splat o .ksplat');
        return;
      }
      antarctica.visible = false;
      rov.visible = true;
      setMode('rov');
      invalidate();
    }

    function showAntarctica() {
      rov.visible = false;
      antarctica.visible = true;
      controls.target.set(0, 0, 0);
      camera.position.set(0, 70, 55);
      camera.near = 0.001;
      camera.updateProjectionMatrix();
      setMode('antarctica');
      invalidate();
    }

    function flip() {
      if (!rovObject) return;
      rovObject.rotation.x += Math.PI;
      invalidate();
    }
    apiRef.current = { loadFile, showAntarctica, flip, stopFollowing };

    const resize = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = host;
      if (!w || !h) return;
      renderer.setSize(w, h);
      labels.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      invalidate();
    });
    resize.observe(host);

    // Dibujo a demanda: solo cuando algo cambia, y nada con la pestaña oculta.
    let frame = 0;
    const loop = () => {
      frame = requestAnimationFrame(loop);
      if (document.hidden) return;
      if (followId !== null) {
        const view = satellites.get(followId);
        if (view) {
          const delta = view.marker.position.clone().sub(lastFollowed);
          if (delta.lengthSq() > 0) {
            camera.position.add(delta);
            controls.target.add(delta);
            lastFollowed.copy(view.marker.position);
            needsRender = true;
          }
          if (controls.target.distanceToSquared(view.marker.position) > 1e-4) {
            controls.target.lerp(view.marker.position, 0.08);
            needsRender = true;
          }
        }
      }
      const moved = controls.update();
      if (moved || needsRender || rov.visible) {
        needsRender = false;
        renderer.render(scene, camera);
        if (antarctica.visible) labels.render(scene, camera);
      }
    };
    loop();

    return () => {
      disposed = true;
      apiRef.current = null;
      cancelAnimationFrame(frame);
      window.clearInterval(satTimer);
      resize.disconnect();
      window.removeEventListener('keydown', onKey);
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      scene.traverse(object => {
        const mesh = object as THREE.Mesh;
        mesh.geometry?.dispose?.();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        (Array.isArray(material) ? material : material ? [material] : []).forEach(m => m.dispose());
        (object as { dispose?: () => void }).dispose?.();
      });
      renderer.dispose();
      host.replaceChildren();
    };
  }, [english]);

  const t = (es: string, en: string) => (english ? en : es);
  return (
    <div role="dialog" aria-modal="true" aria-label={t('Visor 3D de OLEA', 'OLEA 3D viewer')} className="fixed inset-0 z-[400] flex flex-col bg-[#030b12] text-white">
      <div className="flex flex-wrap items-center gap-2 border-b border-cyan-900 px-3 py-2 text-xs">
        <strong className="mr-2 text-[#7ee6ff]">{t('Visor 3D de OLEA', 'OLEA 3D viewer')}</strong>
        <button type="button" className={`rounded-full border px-3 py-1 ${mode === 'antarctica' ? 'border-cyan-400' : 'border-cyan-900'}`} onClick={() => apiRef.current?.showAntarctica()}>
          {t('Antártida y satélites', 'Antarctica and satellites')}
        </button>
        <label className="cursor-pointer rounded-full border border-cyan-900 px-3 py-1">
          {t('Abrir modelo o splat del ROV…', 'Open ROV model or splat…')}
          <input type="file" accept=".glb,.gltf,.ply,.spz,.splat,.ksplat" className="sr-only" onChange={event => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) void apiRef.current?.loadFile(file).catch(error => setRovInfo(String(error?.message ?? error)));
          }} />
        </label>
        {mode === 'rov' && <button type="button" className="rounded-full border border-cyan-900 px-3 py-1" onClick={() => apiRef.current?.flip()}>{t('Voltear', 'Flip')}</button>}
        {following && <button type="button" className="rounded-full border border-amber-400 px-3 py-1 text-amber-200" onClick={() => apiRef.current?.stopFollowing()}>{t(`Siguiendo ${following} · dejar de seguir`, `Following ${following} · stop`)}</button>}
        <button type="button" className="ml-auto rounded-full border border-cyan-900 px-3 py-1" onClick={onClose}>{t('Cerrar', 'Close')}</button>
      </div>
      <div ref={hostRef} className="relative min-h-0 flex-1" />
      <div className="flex flex-wrap gap-x-4 gap-y-1 border-t border-cyan-900 px-3 py-1.5 font-mono text-[10px] text-[#9fc9d6]" role="status">
        {mode === 'antarctica' ? <>
          <span>{status}</span>
          {satStatus && <span>{satStatus}</span>}
          <span>{t('Clic en un satélite para seguirlo · Esc para soltar', 'Click a satellite to follow it · Esc to release')}</span>
        </> : <span>{rovInfo || t('Sin archivo cargado', 'No file loaded')}</span>}
      </div>
    </div>
  );
}
