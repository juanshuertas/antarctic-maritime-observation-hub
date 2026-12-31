// SPDX-License-Identifier: AGPL-3.0-or-later
// La Tierra en 3D vista desde el sur: satélites a su altura real con su órbita, aviones, barcos,
// bases y rutas. Relieve trazado con Blender a partir de IBCSO v2 (art/render/relief.py) y ETOPO 2022.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import './one-ocean.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { fromPolar, loadPolarSmoc, samplePolarSmoc, toPolar } from '../lib/polar-smoc-field';
import { buildFluidCorridor, streakAlpha, streakAt, streakTailDays, type FluidCorridor, type MultispeciesDoc } from '../lib/fluid-migration-engine';
import { advect, planeField, samplePlane, type PlaneField } from '../lib/living/flow';
import { Resolution } from '../lib/living/resolution';
import { loadEtopo } from '../lib/living/frame';
import { GROUPS_LIVE, placeSatellites, useHub, type Group } from '../lib/living/hub';
import { Layers3D } from '../lib/living/layers3d';
import { apart, readShare, writeShare, type Look } from '../lib/living/live-planes';
import { Lens } from '../lib/living/sensor-looks';
import type { Mode, Target } from '../lib/living/track';
import SceneHud, { type SceneTools, type Tapped } from './SceneHud';

const DATA = import.meta.env.BASE_URL + 'data/', R_KM = 6371, HALF = 4_524_000, RAD = Math.PI / 180, SMALL = typeof innerWidth === 'number' && innerWidth < 768;
const TrackView = lazy(() => import('./TrackView'));
/** Radio de la Tierra = 1. `km` es la altura real. */
const place = (lon: number, lat: number, km = 0, out = new THREE.Vector3()) => { const r = 1 + km / R_KM, a = lon * RAD, b = lat * RAD; return out.set(r * Math.cos(b) * Math.sin(a), r * Math.sin(b), r * Math.cos(b) * Math.cos(a)); };

function glyph(kind: Group) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; g.translate(32, 32); g.fillStyle = GROUPS_LIVE.find(q => q.id === kind)!.tint; g.strokeStyle = 'rgba(2,8,16,.9)'; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath();
  if (kind === 'satellite') { g.rect(-7, -8, 14, 16); g.rect(-28, -6, 16, 12); g.rect(12, -6, 16, 12); } else if (kind === 'plane') { for (const [i, [x, y]] of [[0, -27], [5, -9], [26, 6], [26, 12], [5, 5], [3, 19], [10, 25], [10, 28], [0, 25], [-10, 28], [-10, 25], [-3, 19], [-5, 5], [-26, 12], [-26, 6], [-5, -9]].entries()) if (i) g.lineTo(x, y); else g.moveTo(x, y); g.closePath(); }
  else if (kind === 'ship') { g.moveTo(0, -26); g.lineTo(13, 20); g.lineTo(0, 12); g.lineTo(-13, 20); g.closePath(); } else g.rect(-13, -13, 26, 26);
  g.stroke(); g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export default function LivingGlobe({ english, onModels, go }: { english: boolean; onModels: () => void; go: (q: Record<string, string>) => void }) {
  const host = useRef<HTMLDivElement>(null), labels = useRef<HTMLDivElement>(null), t = (es: string, en: string) => (english ? en : es);
  const sent = useRef(readShare(new URLSearchParams(location.search))), [rings_, setRings] = useState(true), [names, setNames] = useState(true), [bare, setBare] = useState(false), [relief, setRelief] = useState(12), [tapped, setTapped] = useState<Tapped | null>(null), [note, setNote] = useState(''), [mira, setMira] = useState<Look>(sent.current.look), [ready, setReady] = useState(0), [playing, setPlaying] = useState(() => !matchMedia('(prefers-reduced-motion: reduce)').matches);
  const pick = useHub(s => s.pick), live = useRef({ rings: rings_, names, bare, relief, pick, mira, playing }); live.current = { rings: rings_, names, bare, relief, pick, mira, playing };
  const engine = useRef({ relief: () => {}, face: () => {} }), layers = useRef<Layers3D | null>(null), tools = useRef<SceneTools | null>(null), [near, setNear] = useState<{ target: Target; mode?: Mode } | null>(null), rest = useRef(false); rest.current = !!near;
  const native = useRef<Record<string, string>>({}); if (!Object.keys(native.current).length) native.current = { satellites: t('a su altura real', 'at true height'), vessels: '', aircraft: '', bases: '', currents: t('modelo SMOC, acelerado', 'SMOC model, sped up'), migrations: '' };
  const seek = useRef((_d: number) => {});
  useEffect(() => { engine.current.relief(); }, [relief]); useEffect(() => { engine.current.face(); }, [bare]);

  useEffect(() => {
    const box = host.current!, over = labels.current!, abort = new AbortController(); let gone = false, frame = 0, eager = 0;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); } catch { setNote(t('Este equipo no puede mostrar gráficos 3D.', 'This device cannot show 3D graphics.')); return; }
    const sharpness = new Resolution(Math.min(2, devicePixelRatio), Math.min(1, devicePixelRatio) * .75); renderer.setPixelRatio(sharpness.value); box.appendChild(renderer.domElement);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, .01, 60), controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.enablePan = false; controls.minDistance = 1.12; controls.maxDistance = 9; controls.rotateSpeed = .5;
    const home = () => { camera.position.copy(place(-40, -69, R_KM * (box.clientWidth < box.clientHeight ? 2.6 : 1.75))); controls.target.set(0, 0, 0); }; const spot = sent.current.at ?? useHub.getState().spot, fly = (lon: number, lat: number, far = Math.min(1.7, camera.position.length())) => { flight = { to: place(lon, Math.max(-89.5, Math.min(89.5, lat))), far }; };
    let flight: { to: THREE.Vector3; far: number } | null = null; home(); if (spot) camera.position.copy(place(spot[0], Math.max(-89.5, spot[1]))).multiplyScalar(Math.max(1.22, 1 + 1.6 / Math.max(1, spot[2]))); controls.addEventListener('start', () => { flight = null; });
    tools.current = { zoom: f => { flight = { to: camera.position.clone().normalize(), far: Math.max(1.14, Math.min(8.8, 1 + (camera.position.length() - 1) / f)) }; }, fly, home: () => { flight = null; home(); }, center: () => { const p = camera.position, d = p.length(); return { lon: Math.atan2(p.x, p.z) / RAD, lat: Math.asin(p.y / d) / RAD, near: d < 1.55 }; } };
    // Cielo sin adornos: el fondo es liso porque OLEA no tiene un catálogo de estrellas.
    scene.background = new THREE.Color('#02060d');
    const loader = new THREE.TextureLoader(), map = (name: string) => loader.loadAsync(DATA + 'science/' + name).then(x => { x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; });

    // --- Casquete polar: malla en el plano del dato, llevada a la esfera
    const N = innerWidth < 768 ? 320 : 512, cap = new THREE.BufferGeometry(), flat = new Float32Array((N + 1) ** 2 * 3), pos = new Float32Array(flat.length), uv = new Float32Array((N + 1) ** 2 * 2), z = [new Float32Array((N + 1) ** 2), new Float32Array((N + 1) ** 2)], index: number[] = [], EDGE = -50.2;
    const inside = new Uint8Array((N + 1) ** 2), v = new THREE.Vector3();
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const k = j * (N + 1) + i, x = -HALF + 2 * HALF * i / N, y = HALF - 2 * HALF * j / N, [lon, lat] = fromPolar(x, y); inside[k] = lat < EDGE ? 1 : 0; place(lon, lat, 0, v).toArray(flat, k * 3); uv[k * 2] = i / N; uv[k * 2 + 1] = 1 - j / N; }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, c = a + N + 1, d = c + 1; if (inside[a] && inside[b] && inside[c] && inside[d]) index.push(a, c, b, b, c, d); }
    pos.set(flat); cap.setAttribute('position', new THREE.BufferAttribute(pos, 3)); cap.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); cap.setIndex(index);
    const south = new THREE.Mesh(cap, new THREE.MeshBasicMaterial({ color: '#16324a', side: THREE.DoubleSide })); scene.add(south);
    const raise = () => { const h = z[live.current.bare ? 1 : 0], q = live.current.relief / R_KM / 1000; for (let k = 0; k < h.length; k++) { const s = 1 + h[k] * q; pos[k * 3] = flat[k * 3] * s; pos[k * 3 + 1] = flat[k * 3 + 1] * s; pos[k * 3 + 2] = flat[k * 3 + 2] * s; } cap.attributes.position.needsUpdate = true; };
    engine.current.relief = raise;
    const faces: (THREE.Texture | null)[] = [null, null], names = ['antartida_hielo.webp', 'antartida_sin_hielo.webp'];
    const face = async () => { const k = live.current.bare ? 1 : 0; faces[k] ??= await map(names[k]); if (gone) return; const m = south.material as THREE.MeshBasicMaterial; m.map = faces[live.current.bare ? 1 : 0] ?? faces[k]; m.color.set('#fff'); m.needsUpdate = true; raise(); };
    engine.current.face = () => { void face().catch(() => {}); };
    void face().catch(() => setNote(t('No se pudo cargar el relieve.', 'The relief could not be loaded.')));
    fetch(DATA + 'science/antartida_alturas.bin', { signal: abort.signal }).then(r => { if (!r.ok) throw new Error(); return r.arrayBuffer(); }).then(b => {
      const h = new Int16Array(b), n = Math.sqrt(h.length / 2); for (let s = 0; s < 2; s++) for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = Math.min(n - 1, Math.round(i / N * (n - 1))), y = Math.min(n - 1, Math.round(j / N * (n - 1))); z[s][j * (N + 1) + i] = h[s * n * n + y * n + x]; } raise();
    }).catch(() => {});

    // --- Resto del planeta: ETOPO sombreado una vez
    void loadEtopo().then(height => {
      if (gone) return; const W = 2048, H = 1024, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!, image = g.createImageData(W, H), row = new Float32Array(W * H);
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) row[j * W + i] = height(i / W * 360 - 180, 90 - (j + .5) / H * 180);
      const sea = [[-7000, 3, 14, 34], [-4000, 9, 40, 80], [-1500, 24, 88, 136], [-200, 60, 142, 172], [0, 92, 172, 190]], land = [[0, 58, 74, 62], [500, 84, 92, 70], [1800, 118, 108, 86], [4500, 190, 186, 178]];
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const k = j * W + i, h = row[k], T = h < 0 ? sea : land; let q = 1; while (q < T.length - 1 && h > T[q][0]) q++; const a = T[q - 1], b = T[q], f = Math.max(0, Math.min(1, (h - a[0]) / (b[0] - a[0]))), light = Math.max(.55, Math.min(1.5, 1 + ((row[k] - row[j * W + (i + 1) % W]) + (row[Math.max(0, j - 1) * W + i] - row[k]) * -1) / 2600)); for (let n = 0; n < 3; n++) image.data[k * 4 + n] = (a[n + 1] + (b[n + 1] - a[n + 1]) * f) * light; image.data[k * 4 + 3] = 255; }
      g.putImageData(image, 0, 0); const texture = new THREE.CanvasTexture(c); texture.colorSpace = THREE.SRGBColorSpace; texture.anisotropy = 8; texture.wrapS = THREE.RepeatWrapping;
      const A = 180, B = 90, geo = new THREE.BufferGeometry(), p: number[] = [], u: number[] = [], ix: number[] = [];
      for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const lat = 90 - j / B * 140.6, lon = i / A * 360 - 180; p.push(...place(lon, lat, -2)); u.push(i / A, 1 - (90 - lat) / 180); if (i < A && j < B) { const a = j * (A + 1) + i, b = a + A + 1; ix.push(a, b, a + 1, a + 1, b, b + 1); } }
      geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); geo.setIndex(ix); scene.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: texture })));
    }).catch(() => {});
    // Núcleo opaco: tapa lo que queda detrás del planeta.
    scene.add(new THREE.Mesh(new THREE.SphereGeometry(.985, 64, 32), new THREE.MeshBasicMaterial({ color: '#0a1a2b' })));

    // --- Lo que se mueve: sale del mismo lugar que los otros mapas (lib/living/hub.ts)
    const textures = Object.fromEntries(GROUPS_LIVE.map(g => [g.id, glyph(g.id)])) as unknown as Record<Group, THREE.Texture>, layerOf = Object.fromEntries(GROUPS_LIVE.map(g => [g.id, g.layer])) as Record<Group, string>, size_ = { satellite: .034, plane: .02, ship: .022, site: .011 };
    const sprites = new Map<string, { thing: Target; sprite: THREE.Sprite; tag: HTMLSpanElement | null }>(), orbits = new THREE.Group(); scene.add(orbits);
    const put = (thing: Target) => {
      let s = sprites.get(thing.key);
      if (!s) { const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures[thing.kind], sizeAttenuation: false, depthTest: false, transparent: true })); sprite.renderOrder = 5; scene.add(sprite); let tag: HTMLSpanElement | null = null; if (thing.kind === 'satellite') { tag = document.createElement('span'); tag.textContent = thing.title; over.appendChild(tag); } s = { thing, sprite, tag }; sprites.set(thing.key, s); }
      s.thing = thing; place(thing.lon, thing.lat, thing.kind === 'plane' ? Math.max(4, thing.km) : thing.km, s.sprite.position); const q = size_[thing.kind]; s.sprite.scale.set(q, q, 1);
    };
    const drop = (keep: Set<string>, kind: Group) => { for (const [id, s] of sprites) if (s.thing.kind === kind && !keep.has(id)) { scene.remove(s.sprite); s.sprite.material.dispose(); s.tag?.remove(); sprites.delete(id); } };
    const take = (kind: Group, list: Target[]) => { list.forEach(put); drop(new Set(list.map(q => q.key)), kind); };
    { const s = useHub.getState(); for (const g of GROUPS_LIVE) take(g.id, s[g.id]); }
    const deaf = useHub.subscribe((s, was) => { for (const g of GROUPS_LIVE) if (g.id !== 'satellite' && s[g.id] !== was[g.id]) take(g.id, s[g.id]); if (!was.satellite.length && s.satellite.length) { take('satellite', s.satellite); void drawRings(); } });
    const line = (points: THREE.Vector3[], color: string, opacity: number) => new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity }));
    const timer = window.setInterval(() => { if (!document.hidden && !rest.current) { const l = placeSatellites(); if (l.length) take('satellite', l); } }, 1000);
    // La órbita se dibuja quieta en el espacio (con la Tierra de este instante): es el anillo real del plano orbital.
    const drawRings = async () => { try { const [lib, { satelliteEntries }] = await Promise.all([import('satellite.js'), import('../lib/observatory-orbits')]), list = await satelliteEntries(), now = new Date(), spin = lib.gstime(now); if (gone) return; for (const o of orbits.children) { (o as THREE.Line).geometry.dispose(); ((o as THREE.Line).material as THREE.Material).dispose(); } orbits.clear(); for (const { norad, orbit } of list) { const minutes = 2 * Math.PI / orbit.no, pts: THREE.Vector3[] = []; for (let k = 0; k <= 180; k++) { const s = lib.propagate(orbit, new Date(now.getTime() + k / 180 * minutes * 60_000)); if (!s?.position) continue; const g = lib.eciToGeodetic(s.position, spin); pts.push(place(lib.degreesLong(g.longitude), lib.degreesLat(g.latitude), g.height)); } const l = line(pts, '#ffd54a', .22); l.name = 's' + norad; orbits.add(l); } } catch { if (!gone) setNote(t('Los satélites no están disponibles ahora.', 'Satellites are unavailable now.')); } };
    if (useHub.getState().satellite.length) void drawRings(); const slow = window.setInterval(() => void drawRings(), 60_000);

    // --- Capas del catálogo, apoyadas en el relieve
    const height = (lon: number, lat: number) => { if (lat >= EDGE) return 0; const [x, y] = toPolar(lon, lat), i = Math.max(0, Math.min(N, Math.round((x + HALF) / (2 * HALF) * N))), j = Math.max(0, Math.min(N, Math.round((HALF - y) / (2 * HALF) * N))); return Math.max(0, z[live.current.bare ? 1 : 0][j * (N + 1) + i]) * live.current.relief / 1000; };
    const above = (lon: number, lat: number, out: THREE.Vector3) => place(lon, lat, height(lon, lat) + 6, out), own = new Layers3D(above, 1 / R_KM, () => camera.fov); layers.current = own; scene.add(own.root);
    // Al cambiar el relieve, lo apoyado se vuelve a apoyar.
    let settle = 0; const rise = engine.current.relief; engine.current.relief = () => { rise(); clearTimeout(settle); settle = window.setTimeout(() => { for (const id of own.ids()) own.add(own.loadedOf(id)!); }, 250); };

    // --- Corrientes y animales con rastreador, como en los otros mapas
    const TN = SMALL ? 700 : 1900, HIST = 9, TAIL = 6, segs = (count: number, color?: [number, number, number]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 6), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 8).fill(color ? 1 : 0), 4)); g.setDrawRange(0, 0); const m = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })); m.frustumCulled = false; m.renderOrder = 3; scene.add(m); return m; };
    const water = segs(TN * (HIST - 1)), swim = segs(2400 * TAIL), cp = new Float64Array(2), cs = new Float64Array(2), hx = new Float64Array(TN * HIST), hy = new Float64Array(TN * HIST), age = new Float32Array(TN), a3 = new THREE.Vector3(), b3 = new THREE.Vector3(); let field: PlaneField | null = null, herd: { c: FluidCorridor; ink: THREE.Color }[] = [], day = useHub.getState().day, told = 0, asked = false, fish = false;
    const xyz = (x: number, y: number, out: THREE.Vector3) => { const [lon, lat] = fromPolar(x, y); return place(lon, lat, 5, out); };
    const born = (i: number) => { for (let k = 0; k < 8; k++) { const a = Math.random() * 6.2832, q = Math.sqrt(Math.random()) * 4.1e6; cp[0] = q * Math.cos(a); cp[1] = q * Math.sin(a); if (samplePlane(field!, cp[0], cp[1], cs)) break; } hx.fill(cp[0], i * HIST, (i + 1) * HIST); hy.fill(cp[1], i * HIST, (i + 1) * HIST); };
    const flow = () => {
      if (!field) { if (!asked) { asked = true; void loadPolarSmoc().then(s => { if (gone) return; field = planeField((lon, lat) => samplePolarSmoc(s, lon, lat), s.half, s.step); for (let i = 0; i < TN; i++) { born(i); age[i] = Math.random() * 150; } }).catch(() => {}); } return; }
      const p = water.geometry.attributes.position.array as Float32Array, c = water.geometry.attributes.color.array as Float32Array; let k = 0;
      for (let i = 0; i < TN; i++) { const o = i * HIST; cp[0] = hx[o]; cp[1] = hy[o]; if (++age[i] > 170 || !advect(field, cp, 7000, cs) || Math.hypot(cp[0], cp[1]) > 4.18e6) { born(i); age[i] = 0; } else { if (age[i] % 4 < 1) { hx.copyWithin(o + 1, o, o + HIST - 1); hy.copyWithin(o + 1, o, o + HIST - 1); } hx[o] = cp[0]; hy[o] = cp[1]; } const v = Math.min(1, Math.hypot(cs[0], cs[1]) / .45), life = Math.min(1, age[i] / 24) * Math.min(1, (170 - age[i]) / 30);
        xyz(hx[o], hy[o], a3); for (let h = 0; h < HIST - 1; h++) { xyz(hx[o + h + 1], hy[o + h + 1], b3); a3.toArray(p, k * 6); b3.toArray(p, k * 6 + 3); for (let e = 0; e < 2; e++) c.set([.3 + .7 * v, .82 + .18 * v, 1, life * (.35 + .6 * v) * (1 - (h + e) / (HIST - 1)) ** 1.3], k * 8 + e * 4); a3.copy(b3); k++; } }
      water.geometry.setDrawRange(0, k * 2); water.geometry.attributes.position.needsUpdate = water.geometry.attributes.color.needsUpdate = true;
    };
    const migrate = () => {
      if (!herd.length) { if (!fish) { fish = true; void fetch(DATA + 'science/multispecies_migrations.json', { signal: abort.signal }).then(q => q.json()).then((d: MultispeciesDoc) => { if (!gone) herd = d.individuals.slice(0, 2400).map(i => ({ c: buildFluidCorridor(i, toPolar, 4), ink: new THREE.Color(i.color).lerp(new THREE.Color('#fff'), .25) })); }).catch(() => {}); } return; }
      const p = swim.geometry.attributes.position.array as Float32Array, c = swim.geometry.attributes.color.array as Float32Array, tail = streakTailDays(8); let k = 0;
      for (const { c: way, ink } of herd) { const s = streakAt(way, day, tail, TAIL); if (!s) continue; let from = s.head; s.tail.forEach((b, i) => { if (k >= 2400 * TAIL) return; xyz(...from, a3).toArray(p, k * 6); xyz(...b, b3).toArray(p, k * 6 + 3); c.set([ink.r, ink.g, ink.b, Math.min(1, streakAlpha(i / TAIL) * 2), ink.r, ink.g, ink.b, Math.min(1, streakAlpha((i + 1) / TAIL) * 2)], k * 8); k++; from = b; }); }
      swim.geometry.setDrawRange(0, k * 2); swim.geometry.attributes.position.needsUpdate = swim.geometry.attributes.color.needsUpdate = true;
    };
    seek.current = d => { day = d; useHub.setState({ day: d }); };

    // --- Tocar y seguir
    let down: [number, number] | null = null; const el = renderer.domElement, screen = new THREE.Vector3();
    const hidden = (p: THREE.Vector3) => { const d = camera.position.clone().sub(p), b = p.dot(d), a = d.lengthSq(), c = p.lengthSq() - .985 ** 2, q = b * b - a * c; return q > 0 && -b - Math.sqrt(q) > 0 && b < 0; };
    const press = (e: PointerEvent) => { down = [e.clientX, e.clientY]; }, lift = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; const r = el.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top; let best = 20, hit: Target | null = null;
      for (const s of sprites.values()) { if (!s.sprite.visible) continue; screen.copy(s.sprite.position).project(camera); const d = Math.hypot((screen.x + 1) / 2 * r.width - mx, (1 - screen.y) / 2 * r.height - my); if (d < best) { best = d; hit = s.thing; } }
      if (hit) { setTapped({ lon: hit.lon, lat: hit.lat, key: hit.key }); return; } const row = own.pick(camera, r.width, r.height, mx, my, hidden), q = row?.loaded.rows[row.row]; setTapped(row && q ? { lon: q.lon, lat: q.lat, layer: row.loaded.layer.id, row: row.row } : null);
    };
    el.addEventListener('pointerdown', press); el.addEventListener('pointerup', lift);
    const size = new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = box; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.fov = w < h ? 58 : 38; camera.updateProjectionMatrix(); }); size.observe(box);
    const lens = new Lens(true), goal = new THREE.Vector3(); let turn_ = 0, last = performance.now(); const draw = (now = performance.now()) => {
      frame = requestAnimationFrame(draw); const gap = now - last, ms = Math.min(60, gap); last = now; if (document.hidden || rest.current) return; const o = live.current, on = useHub.getState().on; turn_++;
      if (sharpness.tick(gap)) { renderer.setPixelRatio(sharpness.value); renderer.setSize(box.clientWidth, box.clientHeight); } // menos píxeles si el equipo no da abasto
      if (flight) { const far = camera.position.length(), k = 1 - Math.exp(-ms / 260); goal.copy(camera.position).normalize().lerp(flight.to, k); if (goal.lengthSq() < .01) goal.copy(flight.to); goal.normalize().multiplyScalar(far + (flight.far - far) * k); camera.position.copy(goal); if (goal.clone().normalize().distanceTo(flight.to) < .002 && Math.abs(far - flight.far) < .004) flight = null; }
      controls.rotateSpeed = Math.min(.6, (camera.position.length() - 1) * .45); controls.update(); orbits.visible = o.rings && on.includes('satellites');
      water.visible = on.includes('currents'); swim.visible = on.includes('migrations'); if (o.playing) day = (day + ms / 1000 * 4) % 365; if (water.visible) flow(); if (swim.visible && turn_ % 2 === 0) migrate(); if (Math.floor(day) !== told && turn_ % 6 === 0) { told = Math.floor(day); useHub.setState({ day: told }); }
      for (const l of orbits.children) ((l as THREE.Line).material as THREE.LineBasicMaterial).opacity = l.name === o.pick ? .95 : .2;
      const w = box.clientWidth, h = box.clientHeight, taken: number[][] = [];
      for (const s of sprites.values()) {
        const seen = on.includes(layerOf[s.thing.kind]) && !hidden(s.sprite.position), chosen = s.thing.key === o.pick; s.sprite.visible = seen; s.sprite.material.color.set(chosen ? '#ff5d73' : '#fff'); if (seen && s.thing.heading !== null && s.thing.kind !== 'satellite') { screen.copy(s.sprite.position).project(camera); const x = screen.x, y = screen.y, a = s.thing.heading * RAD; place(s.thing.lon + .4 * Math.sin(a) / Math.max(.05, Math.cos(s.thing.lat * RAD)), Math.max(-89.9, s.thing.lat + .4 * Math.cos(a)), s.thing.km, screen).project(camera); s.sprite.material.rotation = Math.atan2((screen.y - y) * h, (screen.x - x) * w) - Math.PI / 2; }
        if (!s.tag) continue; screen.copy(s.sprite.position).project(camera); const x = (screen.x + 1) / 2 * w, y = (1 - screen.y) / 2 * h, free = seen && (o.names || chosen) && !taken.some(q => Math.abs(q[0] - x) < 96 && Math.abs(q[1] - y) < 15); s.tag.hidden = !free; if (free) { taken.push([x, y]); s.tag.style.transform = `translate(${x + (w > 900 ? 30 : 21)}px,${y - 8}px)`; }
      }
      renderer.setRenderTarget(lens.open(renderer, o.mira)); renderer.clear(); renderer.render(scene, camera); lens.close(renderer, o.mira, now);
    }; draw(); setReady(1); if (sent.current.camera) eager = window.setInterval(() => { const s = sprites.get(live.current.pick); if (s) { clearInterval(eager); setNear({ target: s.thing, mode: sent.current.camera as Mode }); } }, 400);
    return () => { gone = true; abort.abort(); cancelAnimationFrame(frame); clearInterval(timer); clearInterval(slow); clearInterval(eager); clearTimeout(settle); deaf(); lens.dispose(); own.dispose(); layers.current = null; { const p = camera.position, d = p.length(); useHub.setState({ spot: d < 2.3 ? [Math.atan2(p.x, p.z) / RAD, Math.asin(p.y / d) / RAD, Math.min(20, 1.6 / (d - 1))] : null, day: Math.floor(day) }); } tools.current = null; size.disconnect(); controls.dispose(); scene.traverse(x => { const m = x as THREE.Mesh; m.geometry?.dispose?.(); const q = m.material as THREE.MeshBasicMaterial | undefined; q?.map?.dispose?.(); q?.dispose?.(); }); renderer.dispose(); box.replaceChildren(); over.replaceChildren(); };
  }, [english]); // eslint-disable-line react-hooks/exhaustive-deps

  return <section className="globe" aria-label={t('La Antártida en 3D con satélites en órbita', 'Antarctica in 3D with orbiting satellites')}>
    <div ref={host} className="globe-stage" /><div ref={labels} className="globe-labels" aria-hidden="true" />{note && <p role="alert" className="living-alert">{note}</p>}
    <SceneHud english={english} view="3d" layers={layers} native={native.current} tools={tools} tapped={tapped} setTapped={setTapped} look={mira} setLook={setMira} labels={names} setLabels={setNames} playing={playing} setPlaying={setPlaying} seek={d => { setPlaying(false); seek.current(d); }} go={go} openNear={q => setNear({ target: q })} version={ready}
      extra={<div className="scene-own"><label><input type="checkbox" checked={rings_} onChange={e => setRings(e.target.checked)} />{t('Órbitas', 'Orbits')}</label><label><input type="checkbox" checked={bare} onChange={e => setBare(e.target.checked)} />{t('Quitar el hielo', 'Remove the ice')}</label><label className="wide">{t(`Relieve ×${relief}`, `Relief ×${relief}`)}<input type="range" min="0" max="40" value={relief} onChange={e => setRelief(Number(e.target.value))} /></label><button type="button" onClick={onModels}>{t('Modelos 3D', '3D models')}</button></div>} />
    {near && <Suspense fallback={null}><TrackView first={near.target} mode={near.mode} english={english} look={mira} boxes={false} contacts={(lon, lat, km) => { const q = useHub.getState(); return GROUPS_LIVE.flatMap(g => q[g.id]).filter(x => apart([lon, lat], [x.lon, x.lat]) <= km); }} change={q => setNear({ target: q })} close={() => setNear(null)} share={(key, camera, look, boxes) => { const u = new URL(location.href); u.hash = ''; u.searchParams.set('ver', '3d'); writeShare(u.searchParams, { layers: useHub.getState().on, look, boxes, follow: key, camera }); return u.toString(); }} /></Suspense>}
  </section>;
}
