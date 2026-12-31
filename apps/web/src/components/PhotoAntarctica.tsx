// SPDX-License-Identifier: AGPL-3.0-or-later
// La Antártida en 4D: hielo, fondo marino y subsuelo en un solo mapa, con lo que pasa en cada sitio.
// La cuarta dimensión es el día del año: mueve a los animales y enciende lo que tiene fecha.
// Privacidad: no se muestra quién tomó cada foto, no salen fotos de las últimas 24 horas y no se buscan personas.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { fromPolar, loadPolarSmoc, samplePolarSmoc, toPolar } from '../lib/polar-smoc-field';
import { buildFluidCorridor, streakAlpha, streakAt, streakTailDays, type FluidCorridor, type MultispeciesDoc } from '../lib/fluid-migration-engine';
import { advect, planeField, samplePlane, type PlaneField } from '../lib/living/flow';
import { Resolution } from '../lib/living/resolution';
import { GLYPHS, type GlyphName } from '../lib/living/catalog';
import { DATA, KINDS, M, RIM, RISE, SPAN, gather, stateOf, underground, type Floor, type Ink, type Item, type Kind } from '../lib/living/antarctica4d';
import { GRAIN_F, GRAIN_V, LINE_F, LINE_V, MARK_F, MARK_V, SKIN_F, SKIN_V, SPLAT_F, SPLAT_V, TYPE_F, TYPE_V } from '../lib/living/shaders4d';
import SceneHud, { type SceneTools, type Tapped } from './SceneHud';
import FeedTag from './FeedTag';
import { apart as gapKm, readShare, writeShare, type Look } from '../lib/living/live-planes';
import { GROUPS_LIVE, placeSatellites, toggleLayers, useHub } from '../lib/living/hub';
import { Layers3D } from '../lib/living/layers3d';
import { Lens } from '../lib/living/sensor-looks';
import type { Mode, Target } from '../lib/living/track';
import './photo-antarctica.css';

const TrackView = lazy(() => import('./TrackView'));

const SMALL = typeof window !== 'undefined' && window.innerWidth < 768, GAP: [number, number, number] = [1.65, 0, -1.85], INTRO = 9000, CHARS = " .'`:-~=+*xo#%&@", ICONS = Object.keys(GLYPHS) as GlyphName[];
type Style = 0 | 1 | 2; type View = 'todo' | 'capas' | 'hielo' | 'fondo' | 'subsuelo';
interface Control { play: () => void; seek: (v: number) => void; show: (k: Kind, on: boolean) => void; go: (s: Item | null) => void; style: (s: Style) => void; view: (v: View) => void; zoom: (f: number) => void; look: (l: Look) => void }

/** Dos tiras de dibujos: los caracteres, del más claro al más lleno, y los símbolos de actividades. */
function letters() {
  const c = document.createElement('canvas'), w = 32, h = 48; c.width = w * CHARS.length; c.height = h; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, h); g.fillStyle = '#fff'; g.font = '700 42px ui-monospace,Menlo,Consolas,monospace'; g.textAlign = 'center'; g.textBaseline = 'middle';
  [...CHARS].forEach((s, i) => g.fillText(s, (i + .5) * w, h / 2 + 2)); const t = new THREE.CanvasTexture(c); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}
function symbols() {
  const c = document.createElement('canvas'), n = 96; c.width = n * ICONS.length; c.height = n; const g = c.getContext('2d')!;
  ICONS.forEach((k, i) => { const p = new Path2D(GLYPHS[k]), r = 27; g.setTransform(r, 0, 0, r, (i + .5) * n, n / 2); g.lineJoin = 'round'; g.lineWidth = .5; g.strokeStyle = '#000'; g.stroke(p); g.fillStyle = '#fff'; g.fill(p, 'evenodd'); });
  const t = new THREE.CanvasTexture(c); t.premultiplyAlpha = false; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t;
}

const HOW = ['Relieve: IBCSO v2 y BedMachine v4.1. La altura está exagerada 26 veces y la profundidad de los sismos, 6 veces. Sedimento: Lindeque 2016, una compilación interpolada, en muestras cada 40 km. Magnetismo: ADMAP-2; naranja es más fuerte que lo normal, azul más débil; su altura en el dibujo no es una profundidad. Corrientes: modelo SMOC, una sola hora, aceleradas. Los satélites van a su altura real, calculada con su órbita. El modelo 3D de barcos, aviones y satélites es un dibujo de su clase. El calendario mueve a los animales y enciende lo que tiene fecha, de cualquier año. Las fotos tienen licencia abierta; no mostramos quién las tomó y esperamos 24 horas.', 'Relief: IBCSO v2 and BedMachine v4.1. Height is exaggerated 26 times and earthquake depth 6 times. Sediment: Lindeque 2016, an interpolated compilation, sampled every 40 km. Magnetism: ADMAP-2; orange is stronger than normal, blue weaker; its height in the drawing is not a depth. Currents: SMOC model, a single hour, sped up. Satellites are at their true height, computed from their orbit. The 3D model of ships, aircraft and satellites is a drawing of their class. The calendar moves the animals and lights whatever has a date, from any year. Photos are openly licensed; we do not show who took them and wait 24 hours.'];
/** Actividades que son también una capa del panel: se prenden y se apagan juntas. */
const SAME: Partial<Record<Kind, string>> = { base: 'bases', camara: 'cameras', foto: 'photos' };
export default function PhotoAntarctica({ english, camera, go }: { english: boolean; camera: (key: string) => void; go: (q: Record<string, string>) => void }) {
  const t = (es: string, en: string) => (english ? en : es), host = useRef<HTMLDivElement>(null), tags = useRef<HTMLDivElement>(null), ctl = useRef<Control | null>(null);
  const [say, setSay] = useState(t('Levantando el relieve…', 'Raising the relief…')), [item, setItem] = useState<Item | null>(null), [count, setCount] = useState<Partial<Record<Kind, number>>>({}), [hidden, setHidden] = useState<Kind[]>([]), [playing, setPlaying] = useState(true), [style, setStyle] = useState<Style>(1), [view, setView] = useState<View>('todo'), [names, setNames] = useState(true), [tapped, setTapped] = useState<Tapped | null>(null), [ready, setReady] = useState(0), layers = useRef<Layers3D | null>(null), tools = useRef<SceneTools | null>(null), on = useHub(q => q.on), named = useRef(names); named.current = names;
  const sent = useRef(readShare(new URLSearchParams(location.search))), [mira, setMira] = useState<Look>(sent.current.look), [near, setNear] = useState<{ target: Target; mode?: Mode } | null>(null), rest = useRef(false); rest.current = !!near;
  const native = useRef<Record<string, string>>({}); if (!Object.keys(native.current).length) native.current = { satellites: t('a su altura real', 'at true height'), vessels: '', aircraft: '', bases: '', cameras: '', photos: '', migrations: '', currents: t('modelo SMOC, acelerado', 'SMOC model, sped up') };
  useEffect(() => { for (const [k, id] of Object.entries(SAME)) ctl.current?.show(k as Kind, on.includes(id)); }, [on, ready]);
  const link = (follow: string, camera: string, l: Look) => { const u = new URL(location.href); u.hash = ''; u.searchParams.set('ver', 'fotos4d'); u.searchParams.delete('plano'); writeShare(u.searchParams, { layers: useHub.getState().on, look: l, boxes: false, follow, camera, day: useHub.getState().day }); return u.toString(); };
  useEffect(() => {
    const el = host.current!, still = matchMedia('(prefers-reduced-motion: reduce)').matches, abort = new AbortController(), bin: { dispose: () => void }[] = []; let frame = 0, renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); } catch { setSay(t('Este equipo no puede dibujar el mapa en 3D.', 'This device cannot draw the 3D map.')); return; }
    const keep = <T extends { dispose: () => void }>(x: T) => { bin.push(x); return x; };
    const lens = keep(new Lens(false)); let mirada: Look = sent.current.look;
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.autoClear = false; el.prepend(renderer.domElement);
    const solid = new THREE.Scene(), marks = new THREE.Scene(), page = new THREE.Scene(), eye = new THREE.PerspectiveCamera(38, 1, .01, 40), flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const target = keep(new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter })); target.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    const show = new Array(12).fill(1) as number[], lift = new THREE.Vector3(), u = { time: { value: 0 }, dense: { value: 0 }, px: { value: 1 }, tall: { value: 1 }, lift: { value: lift }, day: { value: 0 }, near: { value: 1 }, show: { value: show }, deep: { value: 0 } };
    const type = { scene: { value: target.texture }, depth: { value: target.depthTexture }, font: { value: keep(letters()) }, size: { value: new THREE.Vector2() }, cell: { value: new THREE.Vector2() }, mode: { value: 2 }, count: { value: CHARS.length }, time: u.time };
    page.add(new THREE.Mesh(keep(new THREE.PlaneGeometry(2, 2)), keep(new THREE.ShaderMaterial({ uniforms: type, vertexShader: TYPE_V, fragmentShader: TYPE_F, depthTest: true, depthFunc: THREE.AlwaysDepth }))));
    // Nitidez: hasta la de la pantalla (2 en escritorio) si el equipo da abasto; baja sola si los cuadros se atrasan.
    const sharpness = new Resolution(Math.min(SMALL ? 1.5 : 2, devicePixelRatio), Math.min(1, devicePixelRatio) * .75);
    let W = 2, H = 2; const fit = () => { W = el.clientWidth || 2; H = el.clientHeight || 2; const d = sharpness.value; renderer.setPixelRatio(d); renderer.setSize(W, H); target.setSize(Math.round(W * d), Math.round(H * d)); type.size.value.set(target.width, target.height); type.cell.value.set(6 * d, 9 * d).round(); u.px.value = d; eye.aspect = W / H; if (SMALL) eye.updateProjectionMatrix(); else eye.setViewOffset(W, H, -Math.min(130, W * .08), 0, W, H); // deja sitio a la lista
      u.tall.value = target.height / (2 * Math.tan(eye.fov * Math.PI / 360)); }; fit(); const seen = new ResizeObserver(fit); seen.observe(el);
    let undo = () => {};
    const picture = (p: string) => fetch(DATA + p, { signal: abort.signal }).then(r => { if (!r.ok) throw new Error(p); return r.blob(); }).then(b => createImageBitmap(b, SMALL ? { resizeWidth: 1536, resizeHeight: 1536, imageOrientation: 'flipY' } : { imageOrientation: 'flipY' })).then(b => { const x = keep(new THREE.Texture(b)); x.flipY = false; x.anisotropy = 8; x.needsUpdate = true; return x; });
    void (async () => {
      const raw: ArrayBuffer = await fetch(DATA + 'science/antartida_alturas.bin', { signal: abort.signal }).then(r => r.arrayBuffer()), coarse = new Int16Array(raw), n0 = Math.sqrt(coarse.length / 2);
      const [ice, bare, fine] = await Promise.all([picture('science/antartida_hielo.webp'), picture('science/antartida_sin_hielo.webp'), SMALL ? null : import('../lib/world-polar-twin').then(q => Promise.all([q.loadIbcsoElevation(), q.loadBedMachine()])).catch(() => null)]);
      if (abort.signal.aborted) return;
      // Alturas en una malla: superficie y lecho. En pantallas grandes, IBCSO v2 y BedMachine v4.1 a su paso publicado; si fallan, la malla ligera.
      const n = fine ? 1024 : n0, top = new Float32Array(n * n), low = new Float32Array(n * n);
      const bilinear = (z: ArrayLike<number>, m: number, from: number, x: number, y: number) => { const a = Math.max(0, Math.min(m - 1.001, (x + SPAN) / (2 * SPAN) * (m - 1))), b = Math.max(0, Math.min(m - 1.001, (SPAN - y) / (2 * SPAN) * (m - 1))), i = Math.floor(a), j = Math.floor(b), p = a - i, q = b - j, k = from + j * m + i; return (z[k] * (1 - p) + z[k + 1] * p) * (1 - q) + (z[k + m] * (1 - p) + z[k + m + 1] * p) * q; };
      for (let j = 0; j < n; j++) { for (let i = 0; i < n; i++) { const x = -SPAN + 2 * SPAN * i / (n - 1), y = SPAN - 2 * SPAN * j / (n - 1), k = j * n + i; let s = bilinear(coarse, n0, 0, x, y), b = bilinear(coarse, n0, n0 * n0, x, y); if (fine && Math.hypot(x, y) * M < RIM - .12) { const [lon, lat] = fromPolar(x, y), c = fine[1](lon, lat); s = fine[0](lon, lat); b = c && c.thickness > 0 ? Math.min(c.bed, s) : s; } top[k] = s; low[k] = b; } if (j % 128 === 127) { await new Promise(r => setTimeout(r)); if (abort.signal.aborted) return; } }
      const surface = (x: number, y: number) => bilinear(top, n, 0, x, y), bed = (x: number, y: number) => bilinear(low, n, 0, x, y);
      let seed = 9; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, bell = () => (r() + r() + r() - 1.5) * .9;

      // --- Terreno: manchas orientadas sobre dos superficies, hielo y lecho
      const lit = (x: number, z: number) => { const a = Math.atan2(z, x); return .05 + .62 * Math.min(1, Math.hypot(x, z) / RIM) + .07 * Math.sin(a * 5 + Math.hypot(x, z) * 3); };
      const sheet = (floor: Floor, N: number) => {
        const pos = new Float32Array(N * 3), far = new Float32Array(N * 3), way = new Float32Array(N * 4), uv = new Float32Array(N * 2), at = floor ? bed : surface, e = 2 * SPAN / n;
        for (let k = 0, tries = 0; k < N && tries < N * 12; tries++) {
          const a = r() * 2 * Math.PI, q = Math.sqrt(r()) * (floor ? RIM : 3), x = q * Math.cos(a), y = q * Math.sin(a), h = at(x / M, y / M); if (!floor && h - bed(x / M, y / M) < 4) continue;
          const nx = (at(x / M - e, y / M) - at(x / M + e, y / M)) * RISE, ny = (at(x / M, y / M - e) - at(x / M, y / M + e)) * RISE;
          pos.set([x, h * RISE, -y], k * 3); far.set([bell() * .16, .05 + .35 * r() ** 2, bell() * .16], k * 3); const l = Math.hypot(nx, 2 * e * M, ny); way.set([nx / l, 2 * e * M / l, -ny / l, lit(x, -y) + r() * .06], k * 4); uv.set([(x / M + SPAN) / (2 * SPAN), (y / M + SPAN) / (2 * SPAN)], k * 2); k++;
        }
        const g = keep(new THREE.BufferGeometry()); for (const [k, v, s] of [['position', pos, 3], ['far', far, 3], ['way', way, 4], ['uv2', uv, 2]] as const) g.setAttribute(k, new THREE.BufferAttribute(v, s));
        const own = { ...u, skin: { value: floor ? bare : ice }, floor_: { value: floor } }, points = new THREE.Points(g, keep(new THREE.ShaderMaterial({ vertexShader: SPLAT_V, fragmentShader: SPLAT_F, uniforms: own, blending: THREE.NoBlending }))); points.frustumCulled = false;
        // Debajo de las manchas, la misma superficie continua: cierra los huecos.
        const Q = SMALL ? 255 : 639, plane = keep(new THREE.PlaneGeometry(2 * SPAN * M, 2 * SPAN * M, Q, Q)), p = plane.attributes.position as THREE.BufferAttribute, has = new Float32Array(p.count); for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), h = at(x / M, y / M); p.setXYZ(k, x, h * RISE - .003, -y); has[k] = !floor && h - bed(x / M, y / M) > 4 ? 1 : 0; } plane.setAttribute('ice', new THREE.BufferAttribute(has, 1));
        const mesh = new THREE.Mesh(plane, keep(new THREE.ShaderMaterial({ uniforms: own, side: THREE.DoubleSide, vertexShader: SKIN_V, fragmentShader: SKIN_F, blending: THREE.NoBlending }))); mesh.frustumCulled = false; solid.add(mesh, points);
      };
      sheet(1, SMALL ? 150_000 : 520_000); sheet(0, SMALL ? 90_000 : 360_000);

      const grains = (list: number[]) => { // x, y, z, r, g, b, piso, tamaño, brillo
        const N = list.length / 9, pos = new Float32Array(N * 3), ink = new Float32Array(N * 3), way = new Float32Array(N * 4); for (let k = 0; k < N; k++) { const o = k * 9; pos.set([list[o], list[o + 1], list[o + 2]], k * 3); ink.set([list[o + 3], list[o + 4], list[o + 5]], k * 3); way.set([list[o + 6], list[o + 7], list[o + 8], r()], k * 4); }
        const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('ink', new THREE.BufferAttribute(ink, 3)); g.setAttribute('way', new THREE.BufferAttribute(way, 4)); const m = new THREE.Points(g, keep(new THREE.ShaderMaterial({ vertexShader: GRAIN_V, fragmentShader: GRAIN_F, uniforms: u, blending: THREE.NoBlending }))); m.frustumCulled = false; solid.add(m);
      };
      // El borde del disco: la columna de agua, desde el nivel del mar hasta el fondo de ese punto.
      const wall: number[] = []; for (let k = 0; k < (SMALL ? 14_000 : 46_000); k++) { const a = r() * 2 * Math.PI, q = RIM - .09 + .09 * r(), x = q * Math.cos(a), y = q * Math.sin(a), h = bed(x / M, y / M); if (h >= 0) continue; const f = r(); wall.push(x, h * RISE * f, -y, .05 + .2 * (1 - f) ** 2, .3 + .42 * (1 - f) ** 2, .55 + .35 * (1 - f), 1, .011, .8); } grains(wall);

      // --- Líneas y símbolos
      const lineOf = (pos: number[] | Float32Array, ink: number[] | Float32Array, way: number[] | Float32Array) => { const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('ink', new THREE.BufferAttribute(Float32Array.from(ink), 4)); g.setAttribute('way', new THREE.BufferAttribute(Float32Array.from(way), 2)); const m = new THREE.LineSegments(g, keep(new THREE.ShaderMaterial({ vertexShader: LINE_V, fragmentShader: LINE_F, uniforms: u, transparent: true, depthWrite: false }))); m.frustumCulled = false; marks.add(m); return m; };
      const icons = keep(symbols()), order = (k: Kind) => KINDS.findIndex(q => q.id === k), all: Item[] = [], color = new THREE.Color(), hue = (h: string) => { color.setStyle(h, THREE.LinearSRGBColorSpace); return [color.r, color.g, color.b]; };
      const marksOf = (list: Item[]) => {
        const N = list.length, pos = new Float32Array(N * 3), ink = new Float32Array(N * 3), way = new Float32Array(N * 4), sort = new Float32Array(N), lp: number[] = [], li: number[] = [], lw: number[] = [];
        list.forEach((s, i) => { const c = hue(s.tint ?? KINDS[order(s.kind)].tint), y = s.y + Math.max(0, s.kind === 'sismo' ? 0 : s.beam) + .008; pos.set([s.x, y, s.z], i * 3); ink.set(c, i * 3); way.set([s.floor, ICONS.indexOf(s.glyph), s.size, s.doy], i * 4); sort[i] = order(s.kind); if (s.beam) { lp.push(s.x, s.y, s.z, s.x, s.y + s.beam, s.z); li.push(...c, s.beam > 0 ? .25 : .9, ...c, s.beam > 0 ? .95 : .35); lw.push(s.floor, sort[i], s.floor, sort[i]); } });
        const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('ink', new THREE.BufferAttribute(ink, 3)); g.setAttribute('way', new THREE.BufferAttribute(way, 4)); g.setAttribute('sort', new THREE.BufferAttribute(sort, 1));
        const m = new THREE.Points(g, keep(new THREE.ShaderMaterial({ vertexShader: MARK_V, fragmentShader: MARK_F, uniforms: { ...u, icons: { value: icons }, kinds: { value: ICONS.length } }, transparent: true, depthWrite: false }))); m.frustumCulled = false; m.renderOrder = 4; marks.add(m); if (lp.length) lineOf(lp, li, lw);
      };
      const paths = (list: Ink[]) => { const p: number[] = [], c: number[] = [], w: number[] = []; for (const s of list) { const tint = hue(s.tint), k = order(s.kind), pts = s.path.filter(q => q[1] <= -50.2).map(q => { const [x, y] = toPolar(q[0], q[1]); return [x * M, (s.floor ? bed(x, y) : Math.max(0, surface(x, y))) * RISE + .006, -y * M]; }); for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (Math.hypot(a[0] - b[0], a[2] - b[2]) > 1.2 || Math.max(Math.hypot(a[0], a[2]), Math.hypot(b[0], b[2])) > RIM - .05) continue; // nada fuera del disco
          p.push(...a, ...b); c.push(...tint, .75, ...tint, .75); w.push(s.floor, k, s.floor, k); } } if (p.length) lineOf(p, c, w); };
      let faces: Item[] = [];
      void gather({ surface, bed }, t, abort.signal, (items, ink) => {
        if (abort.signal.aborted) return; if (items.length) { all.push(...items); marksOf(items); setCount(c => { const q = { ...c }; for (const s of items) q[s.kind] = (q[s.kind] ?? 0) + 1; return q; }); } if (ink?.length) paths(ink);
        const sharp = items.filter(s => s.kind === 'foto' && /amazonaws/.test(s.image ?? '')); if (sharp.length) { faces = []; for (let i = 0; i < 4000 && faces.length < (SMALL ? 7 : 16); i++) { const s = sharp[Math.floor(r() * sharp.length)]; if (faces.every(q => Math.hypot(q.x - s.x, q.z - s.z) > .62)) faces.push(s); } }
      });
      void underground(abort.signal).then(({ sediment, magnetic }) => {
        if (abort.signal.aborted) return; const list: number[] = [], times = SMALL ? 3 : 11;
        for (const [x, y, thick] of sediment) { if (!(thick > 0) || Math.hypot(x, y) * M > RIM) continue; const deep = Math.min(1, thick / 5000); for (let k = 0; k < times; k++) { const f = .04 + .96 * r(), px = x + (r() - .5) * 40_000, py = y + (r() - .5) * 40_000; list.push(px * M, (bed(px, py) - thick * f) * RISE - .012, -py * M, .42 + .58 * deep ** .5 - .1 * f, .2 + .5 * deep - .12 * f, .13 + .1 * deep, 2, .021, .95); } }
        for (const [x, y, nt] of magnetic) { if (Math.hypot(x, y) * M > RIM) continue; const v = Math.max(-1, Math.min(1, nt / 220)), s = Math.abs(v) ** .6; for (let k = 0; k < times * 2.4; k++) { const px = x + (r() - .5) * 63_000, py = y + (r() - .5) * 63_000, b = .82 + .3 * r(); list.push(px * M, -.46 + v * .05, -py * M, (v > 0 ? .2 + .75 * s : .16 + .1 * s) * b, (v > 0 ? .13 + .2 * s : .16 + .42 * s) * b, (v > 0 ? .3 + .2 * s : .34 + .55 * s) * b, 2, .026, 1); } }
        grains(list);
      });

      // --- Corrientes: trazadores sobre el modelo SMOC. Sin dato no hay trazo.
      const TN = SMALL ? 1100 : 3400, HIST = 10; let field: PlaneField | null = null; const hx = new Float32Array(TN * HIST), hz = new Float32Array(TN * HIST), age = new Float32Array(TN), fast = new Float32Array(TN), cp = new Float64Array(2), cs = new Float64Array(2), water_ = lineOf(new Float32Array(TN * (HIST - 1) * 6), new Float32Array(TN * (HIST - 1) * 8), Float32Array.from({ length: TN * (HIST - 1) * 4 }, (_, i) => i % 2 ? -1 : 0));
      const water = water_.geometry; const drop = (i: number) => { for (let k = 0; k < 8; k++) { const a = Math.random() * 6.2832, q = Math.sqrt(Math.random()) * (RIM - .1) / M; cp[0] = q * Math.cos(a); cp[1] = q * Math.sin(a); if (samplePlane(field!, cp[0], cp[1], cs)) break; } hx.fill(cp[0] * M, i * HIST, (i + 1) * HIST); hz.fill(-cp[1] * M, i * HIST, (i + 1) * HIST); age[i] = Math.random() * 90; };
      void loadPolarSmoc().then(s => { if (abort.signal.aborted) return; field = planeField((lon, lat) => samplePolarSmoc(s, lon, lat), s.half, s.step); for (let i = 0; i < TN; i++) drop(i); }).catch(() => {});
      const flow = () => {
        if (!field) return; const p = water.attributes.position.array as Float32Array, c = water.attributes.ink.array as Float32Array;
        for (let i = 0; i < TN; i++) {
          const o = i * HIST; cp[0] = hx[o] / M; cp[1] = -hz[o] / M; age[i] += 1; if (age[i] > 170 || !advect(field, cp, 7000, cs) || Math.hypot(cp[0], cp[1]) * M > RIM - .06) { drop(i); age[i] = 0; } else { if (Math.floor(age[i]) % 4 === 0) { hx.copyWithin(o + 1, o, o + HIST - 1); hz.copyWithin(o + 1, o, o + HIST - 1); } hx[o] = cp[0] * M; hz[o] = -cp[1] * M; fast[i] = Math.hypot(cs[0], cs[1]); }
          const v = Math.min(1, fast[i] / .45), life = Math.min(1, age[i] / 24) * Math.min(1, (170 - age[i]) / 30);
          for (let k = 0; k < HIST - 1; k++) { const q = (i * (HIST - 1) + k) * 6, w = (i * (HIST - 1) + k) * 8; p[q] = hx[o + k]; p[q + 1] = p[q + 4] = .004; p[q + 2] = hz[o + k]; p[q + 3] = hx[o + k + 1]; p[q + 5] = hz[o + k + 1]; for (let e = 0; e < 2; e++) { c[w + e * 4] = .3 + .7 * v; c[w + e * 4 + 1] = .82 + .18 * v; c[w + e * 4 + 2] = 1; c[w + e * 4 + 3] = life * (.3 + .6 * v) * (1 - (k + e) / (HIST - 1)) ** 1.3; } }
        }
        water.attributes.position.needsUpdate = water.attributes.ink.needsUpdate = true;
      };

      // --- Animales con rastreador: su recorrido real, en el día del año
      let ready4 = false; /* el calendario espera a que los recorridos estén en memoria */ let herd: { c: FluidCorridor; ink: number[] }[] = []; const TAIL = 6, tail = streakTailDays(8), swim_ = lineOf(new Float32Array(2400 * TAIL * 6), new Float32Array(2400 * TAIL * 8), Float32Array.from({ length: 2400 * TAIL * 4 }, (_, i) => i % 2 ? order('animal') : 0));
      const swim = swim_.geometry; const headG = keep(new THREE.BufferGeometry()); headG.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2400 * 3), 3)); headG.setAttribute('ink', new THREE.BufferAttribute(new Float32Array(2400 * 3), 3)); headG.setAttribute('way', new THREE.BufferAttribute(Float32Array.from({ length: 2400 * 4 }, (_, i) => [0, ICONS.indexOf('circle'), 4, -1][i % 4]), 4)); headG.setAttribute('sort', new THREE.BufferAttribute(new Float32Array(2400).fill(order('animal')), 1)); headG.setDrawRange(0, 0);
      const headM = new THREE.Points(headG, keep(new THREE.ShaderMaterial({ vertexShader: MARK_V, fragmentShader: MARK_F, uniforms: { ...u, icons: { value: icons }, kinds: { value: ICONS.length } }, transparent: true, depthWrite: false }))); headM.frustumCulled = false; headM.renderOrder = 5; marks.add(headM); let heads: { x: number; z: number; c: FluidCorridor }[] = [];
      void fetch(DATA + 'science/multispecies_migrations.json', { signal: abort.signal }).then(q => q.json()).then((d: MultispeciesDoc) => { if (abort.signal.aborted) return; herd = d.individuals.slice(0, 2400).map(i => ({ c: buildFluidCorridor(i, toPolar, 4), ink: hue(i.color).map(v => v + (1 - v) * .25) })); ready4 = true; setCount(c => ({ ...c, animal: (c.animal ?? 0) + herd.length })); }).catch(() => { ready4 = true; });
      const migrate = (now: number) => {
        const p = swim.attributes.position.array as Float32Array, c = swim.attributes.ink.array as Float32Array, hp = headG.attributes.position.array as Float32Array, hc = headG.attributes.ink.array as Float32Array; let k = 0; heads = [];
        for (const { c: way, ink } of herd) { const s = streakAt(way, now, tail, TAIL); if (!s || Math.hypot(...s.head) * M > RIM - .05) continue; let a = s.head; hp.set([a[0] * M, .012, -a[1] * M], heads.length * 3); hc.set(ink, heads.length * 3); heads.push({ x: a[0] * M, z: -a[1] * M, c: way }); s.tail.forEach((b, i) => { p.set([a[0] * M, .01, -a[1] * M, b[0] * M, .01, -b[1] * M], k * 6); c.set([...ink, Math.min(1, streakAlpha(i / TAIL) * 2), ...ink, Math.min(1, streakAlpha((i + 1) / TAIL) * 2)], k * 8); k++; a = b; }); }
        swim.setDrawRange(0, k * 2); headG.setDrawRange(0, heads.length); for (const g of [swim, headG]) g.attributes.position.needsUpdate = g.attributes.ink.needsUpdate = true;
      };

      // --- Barcos, aviones y satélites: los mismos de los otros mapas (lib/living/hub.ts). Los satélites van a su altura real; el relieve está exagerado.
      const CN = 512, crewG = keep(new THREE.BufferGeometry()), crew = new Map<string, Item>(), size4 = { ship: 14, plane: 14, satellite: 13, site: 0 }; for (const [k, n] of [['position', 3], ['ink', 3], ['way', 4], ['sort', 1]] as const) crewG.setAttribute(k, new THREE.BufferAttribute(new Float32Array(CN * n), n)); crewG.setDrawRange(0, 0);
      const crewM = new THREE.Points(crewG, headM.material as THREE.Material); crewM.frustumCulled = false; crewM.renderOrder = 6; marks.add(crewM);
      const fly = () => {
        const q = useHub.getState(), P = crewG.attributes.position.array as Float32Array, I = crewG.attributes.ink.array as Float32Array, Y = crewG.attributes.way.array as Float32Array, S = crewG.attributes.sort.array as Float32Array, seen = new Set<string>(), sky = placeSatellites(); let k = 0;
        for (const g of GROUPS_LIVE) { if (g.id === 'site' || !q.on.includes(g.layer)) continue; for (const c of g.id === 'satellite' && sky.length ? sky : q[g.id]) { const [x, y] = toPolar(c.lon, c.lat); if (!(c.lat < -50) || ![x, y].every(Number.isFinite) || Math.hypot(x, y) * M > RIM || k >= CN) continue; seen.add(c.key);
          let s = crew.get(c.key); if (!s) { s = { kind: 'trafico', floor: 0, id: c.key, title: c.title, lines: [], x: 0, y: 0, z: 0, glyph: g.id as Item['glyph'], size: size4[g.id], beam: 0, doy: -1, rank: 6, credit: String(c.props.source ?? '') }; crew.set(c.key, s); all.push(s); }
          s.track = c; s.x = x * M; s.z = -y * M; s.y = g.id === 'satellite' ? c.km / 1000 : Math.max(0, surface(x, y)) * RISE + (g.id === 'plane' ? .12 : .02); P.set([s.x, s.y, s.z], k * 3); I.set(hue(g.tint), k * 3); Y.set([0, Math.max(0, ICONS.indexOf(s.glyph)), s.size, -1], k * 4); S[k] = order('trafico'); k++; } }
        for (const [id, s] of crew) if (!seen.has(id)) { crew.delete(id); const i = all.indexOf(s); if (i >= 0) all.splice(i, 1); } if (seen.size !== crewed) { crewed = seen.size; setCount(c => ({ ...c, trafico: crewed })); } crewG.setDrawRange(0, k); for (const a of Object.values(crewG.attributes)) a.needsUpdate = true;
      }; let crewed = -1;

      // --- Las demás capas del panel, apoyadas en la superficie
      const own = new Layers3D((lon, lat, out) => { const [x, y] = toPolar(lon, lat); return lat < -50 && Math.hypot(x, y) * M < RIM ? out.set(x * M, Math.max(0, surface(x, y)) * RISE + .012, -y * M) : out.set(NaN, NaN, NaN); }, M * 1000, () => eye.fov, true); marks.add(own.root); layers.current = own; bin.push(own);

      // --- Cámara
      const spot = (lon: number, lat: number) => { const [x, y] = toPolar(lon, lat); return new THREE.Vector3(x * M, 0, -y * M); }, home = new THREE.Vector3(0, -.42, 0);
      const pose = { az: -.55, el: .5, far: 11 }, goal = { az: -.45, el: SMALL ? .8 : .42, far: 9.2, at: home.clone() }, aim = home.clone(); const wide = new THREE.Vector3(), apart = (a = 0, b = 0, c = 0) => wide.set(a, b, c); let hand = false, run = !still, day = useHub.getState().day, told = -1, intro = still ? 1 : 0, wish: Style = 1, held = 0;
      const heightOf = (f: Floor) => lift.getComponent(f), VIEWS: Record<View, () => void> = {
        todo: () => { apart(); Object.assign(goal, { el: SMALL ? .8 : .42, far: 9.2 }); goal.at.copy(home); }, capas: () => { apart(...GAP); Object.assign(goal, { el: .37, far: SMALL ? 10.5 : 14 }); goal.at.set(0, -.5, 0); }, hielo: () => { apart(); goal.at.copy(spot(-62, -65.5)); Object.assign(goal, { az: .35, el: .5, far: 2.3 }); },
        fondo: () => { apart(9, 0, GAP[2]); goal.at.set(0, -.3, 0); Object.assign(goal, { el: .66, far: 9 }); }, subsuelo: () => { apart(9, .5, GAP[2]); goal.at.set(0, GAP[2] - .1, 0); Object.assign(goal, { el: .34, far: 9.4 }); } };
      if (sent.current.day !== undefined) run = false; let wanted = sent.current.camera ? sent.current.follow : '';
      ctl.current = { look: l => { mirada = l; }, play: () => { run = !run; setPlaying(run); }, seek: v => { day = v; run = false; setPlaying(false); useHub.setState({ day: v }); }, show: (k, on) => { show[order(k)] = on ? 1 : 0; }, style: s => { wish = s; }, zoom: f => { hand = true; goal.far = Math.max(.35, Math.min(17, goal.far * f)); }, view: v => { hand = v !== 'todo' && v !== 'capas'; setItem(null); setTapped(null); VIEWS[v](); },
        go: s => { if (s) { hand = true; goal.at.set(s.x, s.y + wide.getComponent(s.floor), s.z); goal.el = Math.max(.34, Math.min(.8, goal.el)); goal.far = Math.min(goal.far, 1.5); } } };
      const toGround = (v: THREE.Vector3) => fromPolar(v.x / M, -v.z / M); tools.current = { zoom: f => ctl.current?.zoom(1 / f), home: () => { hand = false; VIEWS.todo(); setView('todo'); }, center: () => { const [lon, lat] = toGround(aim); return { lon, lat, near: pose.far < 2.4 }; },
        fly: (lon, lat) => { if (lat > -50.2) return; const [x, y] = toPolar(lon, lat); hand = true; goal.at.set(x * M, Math.max(0, surface(x, y)) * RISE + lift.x, -y * M); goal.el = Math.max(.34, Math.min(.8, goal.el)); goal.far = Math.min(goal.far, 1.8); } };
      { const at = sent.current.at ?? useHub.getState().spot; if (at && at[1] < -50.2) { tools.current.fly(at[0], at[1]); goal.far = Math.max(.6, Math.min(9, 9 / at[2])); } } setPlaying(run); setSay(''); setReady(1);

      // --- Rótulos: nombres de los sitios y fotos de verdad, en HTML para que se lean nítidos
      const box = tags.current!, names = Array.from({ length: SMALL ? 9 : 20 }, () => { const q = document.createElement('span'); box.append(q); return q; }), signs = [t('Hielo y superficie', 'Ice and surface'), t('Fondo marino y roca bajo el hielo', 'Seafloor and rock under the ice'), t('Subsuelo: sedimento, magnetismo y sismos', 'Subsurface: sediment, magnetism and earthquakes')].map(s => { const q = document.createElement('b'); q.textContent = s; box.append(q); return q; }), wides = signs.map(q => q.offsetWidth);
      const pins = new Map<Item, HTMLButtonElement>(), v = new THREE.Vector3(), project = (x: number, y: number, z: number) => { v.set(x, y, z).project(eye); return v.z > 1 ? null : [(v.x + 1) / 2 * W, (1 - v.y) / 2 * H]; }, place = (q: HTMLElement, x: number, y: number) => { q.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; q.style.opacity = '1'; }, tip = (s: Item) => s.y + Math.max(0, s.kind === 'sismo' ? 0 : s.beam) + heightOf(s.floor);
      let ranked: Item[] = [], picks: Item[] = [], stamp = 0; const pick = (s: Item | null) => { ctl.current?.go(s); if (s?.track && (s.track.kind !== 'site' || s.kind === 'base')) { setItem(null); setTapped({ lon: s.track.lon, lat: s.track.lat, key: s.track.key }); } else { setTapped(null); setItem(s); } };
      const label = (at: number) => {
        if (all.length !== stamp || tick % 120 === 0) { stamp = all.length; ranked = all.filter(s => s.rank >= 1).sort((a, b) => b.rank - a.rank); }
        const ready = u.dense.value > .9, taken: number[][] = [], free = (x: number, y: number, w: number, h: number) => x > 6 && y > 96 && x + w < W - 6 && y < H - (SMALL ? 150 : 90) && taken.every(q => x > q[0] + q[2] || x + w < q[0] || y > q[1] + q[3] || y + h < q[1]);
        signs.forEach((q, i) => { const p = ready && lift.z < -.9 && (lift.x < 3 || i === (lift.y > .25 ? 2 : 1)) && project(RIM * Math.cos(pose.az), heightOf(i as Floor) - (i === 2 ? .3 : 0), -RIM * Math.sin(pose.az)); if (p) { const x = Math.max(SMALL ? 14 : 20, Math.min(W - wides[i] - 14, p[0] + 16)), y = p[1] - 14; if (y > 90 && y < H - 130) { place(q, x, y); taken.push([x, y, wides[i], 30]); return; } } q.style.opacity = '0'; });
        for (const s of faces) if (!pins.has(s)) { const q = document.createElement('button'), g = document.createElement('img'); q.type = 'button'; g.src = s.image!.replace('/medium.', '/square.'); g.alt = s.title; g.referrerPolicy = 'no-referrer'; g.onerror = () => { q.remove(); }; q.append(g); q.onclick = () => pick(s); box.append(q); pins.set(s, q); }
        for (const [s, q] of pins) { const p = ready && show[order('foto')] && project(s.x, s.y + heightOf(0) + .02, s.z); if (p && free(p[0] - 22, p[1] - 62, 44, 62)) { place(q, p[0] - 22, p[1] - 62); q.style.pointerEvents = 'auto'; taken.push([p[0] - 22, p[1] - 62, 44, 62]); } else { q.style.opacity = '0'; q.style.pointerEvents = 'none'; } }
        if (Math.floor(at / 400) !== Math.floor((at - 17) / 400) || !picks.length) { // los nombres se eligen cada 0,4 s para que no salten
          picks = []; const spots: number[][] = taken.map(q => [...q]); const most = pose.far > 6 ? 8 : names.length; if (ready) for (const s of named.current ? ranked : []) { if (picks.length >= most) break; if (!show[order(s.kind)] || pose.far > 5 && s.rank < 4) continue; const p = project(s.x, tip(s), s.z); if (!p) continue; const w = Math.min(190, s.title.length * 7.2) + 16, q = [p[0] + 10, p[1] - 11, w, 24]; if (q[0] < 6 || q[1] < 96 || q[0] + w > W - 6 || q[1] > H - 140 || spots.some(b => q[0] < b[0] + b[2] && q[0] + w > b[0] && q[1] < b[1] + b[3] && q[1] + 24 > b[1])) continue; spots.push(q); picks.push(s); } }
        names.forEach((q, i) => { const s = picks[i], p = s && ready && project(s.x, tip(s), s.z); if (!p || taken.some(b => p[0] + 10 < b[0] + b[2] && p[0] + 90 > b[0] && p[1] - 11 < b[1] + b[3] && p[1] + 13 > b[1])) { q.style.opacity = '0'; return; } if (q.textContent !== s.title) q.textContent = s.title; place(q, p[0] + 11, p[1] - 11); });
      };

      let last = performance.now(), tick = 0; const ease = (x: number) => x * x * (3 - 2 * x);
      const draw = (at: number) => {
        frame = requestAnimationFrame(draw); const gap = at - last, ms = Math.max(0, Math.min(60, gap)); last = at; if (document.hidden || rest.current) return; tick++;
        if (intro >= 1 && sharpness.tick(gap)) fit(); // al armarse la escena no se mide: todavía carga datos
        intro = Math.min(1, intro + ms / INTRO); u.time.value = Math.min(1, intro / .72) * 1.15; u.dense.value = ease(Math.max(0, Math.min(1, (intro - .68) / .3)));
        // Al armarse, todo es texto; al cerrarse la nube, queda el estilo elegido.
        const aimMode = intro < .86 ? 2 : wish; type.mode.value += (aimMode - type.mode.value) * (1 - Math.exp(-ms / 420));
        lift.lerp(wide, 1 - Math.exp(-ms / 620)); u.deep.value = 1;
        if (tick % 6 === 1) fly(); if (wanted) { const s = all.find(q => q.track?.key === wanted); if (s?.track) { wanted = ''; setNear({ target: s.track, mode: sent.current.camera as Mode }); } }
        const lit_ = useHub.getState().on; water_.visible = lit_.includes('currents'); swim_.visible = headM.visible = lit_.includes('migrations'); own.root.visible = u.dense.value > .9; own.root.position.y = lift.x;
        if (run && ready4) { day = (day + ms / 1000 * 4) % 365; if (!hand && !still) goal.az += ms * .000045; } u.day.value = day; if (Math.floor(day) !== told && tick % 5 === 0) { told = Math.floor(day); useHub.setState({ day: told }); }
        const k = 1 - Math.exp(-ms / (hand ? 240 : 700)); pose.az += (goal.az - pose.az) * k; pose.el += (goal.el - pose.el) * k; pose.far += (goal.far - pose.far) * k; aim.lerp(goal.at, k);
        const far = pose.far * Math.max(1, (SMALL ? 1.12 : 1.45) / eye.aspect); eye.near = Math.max(.01, far * .02); eye.far = far + 24; eye.updateProjectionMatrix(); eye.position.set(aim.x + far * Math.cos(pose.el) * Math.sin(pose.az), aim.y + far * Math.sin(pose.el), aim.z + far * Math.cos(pose.el) * Math.cos(pose.az)); eye.lookAt(aim); eye.updateMatrixWorld(); u.near.value = Math.max(.6, Math.min(1.15, 1.22 - .07 * pose.far)) * (SMALL ? .72 : 1);
        if (run || tick < 3) { flow(); } if (tick % 2 === 0) migrate(day);
        renderer.setRenderTarget(target); renderer.setClearColor(0, 0); renderer.clear(); renderer.render(solid, eye); renderer.setRenderTarget(lens.open(renderer, mirada)); renderer.clear(); renderer.render(page, flat); renderer.render(marks, eye); lens.close(renderer, mirada, at); label(at);
      }; frame = requestAnimationFrame(draw);

      // --- Mano: girar, acercar, mover y tocar
      const cv = renderer.domElement, fingers = new Map<number, [number, number]>(); let pinch = 0; const grab = () => { hand = true; goal.at.copy(aim); goal.az = pose.az; goal.el = pose.el; goal.far = pose.far; };
      const down = (e: PointerEvent) => { held = 0; pinch = 0; grab(); fingers.set(e.pointerId, [e.clientX, e.clientY]); cv.setPointerCapture(e.pointerId); }, slide = (dx: number, dy: number) => { const q = pose.far * .0012, a = pose.az; goal.at.x -= (dx * Math.cos(a) + dy * Math.sin(a)) * q; goal.at.z -= (-dx * Math.sin(a) + dy * Math.cos(a)) * q; goal.at.clampLength(0, RIM); };
      const move = (e: PointerEvent) => { const was = fingers.get(e.pointerId); if (!was) return; const dx = e.clientX - was[0], dy = e.clientY - was[1]; fingers.set(e.pointerId, [e.clientX, e.clientY]); held += Math.abs(dx) + Math.abs(dy); if (fingers.size === 2) { const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) goal.far = Math.max(.35, Math.min(17, goal.far * pinch / d)); pinch = d; slide(dx / 2, dy / 2); held = 99; } else if (e.shiftKey || e.buttons === 2) slide(dx, dy); else { goal.az -= dx * .005; goal.el = Math.max(.04, Math.min(1.5, goal.el + dy * .004)); } };
      const up = (e: PointerEvent) => { fingers.delete(e.pointerId); pinch = 0; if (held > 6 || e.type === 'pointercancel') return; const b = cv.getBoundingClientRect(), mx = e.clientX - b.left, my = e.clientY - b.top; let best: Item | null = null, d = 22; for (const s of all) { if (!show[order(s.kind)]) continue; const p = project(s.x, tip(s), s.z); if (!p) continue; const q = Math.hypot(p[0] - mx, p[1] - my) - Math.min(9, s.size * .6); if (q < d) { d = q; best = s; } } if (show[order('animal')]) for (const h of heads) { const p = project(h.x, .012 + heightOf(0), h.z), q = p ? Math.hypot(p[0] - mx, p[1] - my) - 5 : 99; if (q < d) { d = q; const o = h.c; best = { kind: 'animal', id: o.id, title: o.speciesCommonEs, lines: [t('Animal con rastreador, en su recorrido real', 'Tagged animal on its real journey')], credit: 'RAATD, CC BY 4.0', page: 'https://doi.org/10.1038/s41597-020-0406-x', x: h.x, y: 0, z: h.z, floor: 0, glyph: 'circle', size: 4, beam: 0, doy: -1, rank: 0 }; } } if (best) { pick(best); return; } const row = own.pick(eye, W, H, mx, my), q = row?.loaded.rows[row.row]; if (row && q) { ctl.current?.go(null); setItem(null); setTapped({ lon: q.lon, lat: q.lat, layer: row.loaded.layer.id, row: row.row }); } else pick(null); };
      const wheel = (e: WheelEvent) => { e.preventDefault(); if (!hand) grab(); goal.far = Math.max(.35, Math.min(17, goal.far * Math.exp(e.deltaY * .001))); }, menu = (e: Event) => e.preventDefault();
      cv.addEventListener('pointerdown', down); cv.addEventListener('pointermove', move); cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('wheel', wheel, { passive: false }); cv.addEventListener('contextmenu', menu); undo = () => { box.replaceChildren(); };
    })().catch(() => { if (!abort.signal.aborted) setSay(t('No se pudo traer el relieve. Vuelve a abrir esta pantalla.', 'The relief could not be fetched. Open this screen again.')); });
    return () => { abort.abort(); cancelAnimationFrame(frame); seen.disconnect(); if (tools.current) { const c = tools.current.center(); useHub.setState({ spot: c.near ? [c.lon, c.lat, 5] : null }); } tools.current = null; layers.current = null; undo(); for (const x of bin) x.dispose(); renderer.dispose(); renderer.domElement.remove(); ctl.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const off = (k: Kind) => SAME[k] ? !on.includes(SAME[k]!) : hidden.includes(k), flip = (k: Kind) => { if (SAME[k]) { toggleLayers([SAME[k]!], off(k)); return; } const was = hidden.includes(k); setHidden(was ? hidden.filter(q => q !== k) : [...hidden, k]); ctl.current?.show(k, was); }, look = (v: View) => { setView(v); ctl.current?.view(v); }, number = (n: number) => n.toLocaleString(english ? 'en' : 'es-CO');
  const views = <nav aria-label={t('Vista', 'View')}>{([['todo', t('Todo junto', 'All together')], ['capas', t('Separar capas', 'Split layers')], ['hielo', t('Península', 'Peninsula')], ['fondo', t('Fondo marino', 'Seafloor')], ['subsuelo', t('Subsuelo', 'Subsurface')]] as [View, string][]).map(([v, s]) => <button key={v} type="button" aria-pressed={view === v} onClick={() => look(v)}>{s}</button>)}</nav>;
  return <div className="pha" ref={host} role="region" aria-label={t('La Antártida en 4D', 'Antarctica in 4D')}>
    <div className="pha-tags" ref={tags} />
    {say && <output>{say}</output>}
    {near && <Suspense fallback={null}><TrackView first={near.target} mode={near.mode} english={english} look={mira} boxes={false} contacts={(lon, lat, km) => { const q = useHub.getState(); return GROUPS_LIVE.flatMap(g => q[g.id]).filter(x => gapKm([lon, lat], [x.lon, x.lat]) <= km); }} change={q => setNear({ target: q })} share={(key, m, l) => link(key, m, l)} close={() => setNear(null)} /></Suspense>}
    {item && <aside className="pha-own"><p><FeedTag state={stateOf(item)} english={english} /> {t('Dato de catálogo, en el dibujo del relieve', 'Catalogue data, on the drawn relief')}{stateOf(item).utc && `. ${stateOf(item).utc}`}</p>{item.image && <img src={item.image} alt={item.title} referrerPolicy="no-referrer" />}<h3>{item.title}</h3>{item.lines.filter(Boolean).map(s => <p key={s}>{s}</p>)}<p>{item.page ? <a href={item.page} target="_blank" rel="noreferrer">{item.kind === 'foto' && !item.free ? t('Crédito y licencia', 'Credit and licence') : t('Fuente', 'Source')}</a> : t('Fuente', 'Source')}{item.credit && `: ${item.credit}`}</p><div>{item.cam && <button type="button" onClick={() => camera(item.cam!)}>{t('Ver esta cámara', 'Watch this camera')}</button>}<button type="button" onClick={() => { setItem(null); ctl.current?.go(null); }}>{t('Cerrar ficha', 'Close card')}</button></div></aside>}
    <SceneHud english={english} view="fotos4d" layers={layers} native={native.current} tools={tools} tapped={tapped} setTapped={setTapped} look={mira} setLook={l => { setMira(l); ctl.current?.look(l); }} labels={names} setLabels={setNames} playing={playing} setPlaying={() => ctl.current?.play()} seek={d => ctl.current?.seek(d)} go={go} openNear={q => setNear({ target: q })} version={ready}
      extra={<div className="scene-own">{SMALL && views}<nav aria-label={t('Trazo', 'Style')}>{([[0, t('Gaussianas', 'Gaussians')], [1, t('Las dos', 'Both')], [2, 'ASCII']] as [Style, string][]).map(([v, s]) => <button key={v} type="button" aria-pressed={style === v} onClick={() => { setStyle(v); ctl.current?.style(v); }}>{s}</button>)}</nav>
        <details className="living-group" open><summary>{t('Actividades', 'Activities')}</summary><ul>{KINDS.filter(k => k.id !== 'trafico').map(k => <li key={k.id}><button type="button" aria-pressed={!off(k.id)} disabled={!count[k.id]} onClick={() => flip(k.id)}><svg viewBox="-1.6 -1.6 3.2 3.2" aria-hidden="true"><path d={GLYPHS[k.glyph]} fill={k.tint} fillRule="evenodd" /></svg><span>{t(k.es, k.en)}</span><small>{count[k.id] ? number(count[k.id]!) : t('sin datos', 'no data')}</small></button></li>)}</ul></details>
        <details className="living-group"><summary>{t('Cómo está hecho', 'How it is made')}</summary><p>{HOW[english ? 1 : 0]}</p></details></div>} />
    {!SMALL && <footer>{views}</footer>}</div>;
}
