// SPDX-License-Identifier: AGPL-3.0-or-later
// La Tierra en 3D vista desde el sur: satélites a su altura real con su órbita, aviones, barcos,
// bases y rutas. Relieve trazado con Blender a partir de IBCSO v2 (art/render/relief.py) y ETOPO 2022.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import './one-ocean.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { fromPolar } from '../lib/polar-smoc-field';
import { loadEtopo } from '../lib/living/frame';
import { ago } from '../lib/living/bases';
import { apart, writeShare } from '../lib/living/live-planes';
import { slug } from '../lib/living/stations';
import type { Target } from '../lib/living/track';
import { showKey, showValue, type Props } from '../lib/living/store';

const DATA = import.meta.env.BASE_URL + 'data/', R_KM = 6371, HALF = 4_524_000, RAD = Math.PI / 180;
const TRAFFIC = 'https://raw.githubusercontent.com/juanshuertas/antarctic-maritime-observation-hub/olea-traffic/aircraft.geojson';
const TrackView = lazy(() => import('./TrackView'));
type Kind = 'satelite' | 'avion' | 'barco' | 'base';
interface Thing { kind: Kind; name: string; lon: number; lat: number; alt: number; props: Props; id: string; heading?: number }
/** Lo mismo que se ve en el globo, listo para mirarlo de cerca. */
const targetOf = (x: Thing): Target => { const n = (v: unknown) => v === undefined || v === null || !Number.isFinite(Number(v)) ? null : Number(v), id = x.id.slice(1), kind = ({ satelite: 'satellite', avion: 'plane', barco: 'ship', base: 'site' } as const)[x.kind]; return { key: kind === 'site' ? `b-${slug(x.name)}` : `${{ satellite: 's', plane: 'p', ship: 'v' }[kind]}${id}`, kind, id, title: x.name, lon: x.lon, lat: x.lat, km: x.alt, heading: n(x.heading), speedKt: n(x.props.velocidad_nudos), time: String(x.props.hora ?? ''), layer: { satellite: 'satellites', plane: 'aircraft', ship: 'vessels', site: 'bases' }[kind], props: { ...x.props, source: x.props.fuente, timestamp_utc: x.props.hora, aircraft_type: x.props.modelo, velocity_kms: x.props.velocidad_km_s } }; };
interface Row { name: string; norad_id: number; tle1: string; tle2: string; epoch: string }
/** Radio de la Tierra = 1. `km` es la altura real. */
const place = (lon: number, lat: number, km = 0, out = new THREE.Vector3()) => { const r = 1 + km / R_KM, a = lon * RAD, b = lat * RAD; return out.set(r * Math.cos(b) * Math.sin(a), r * Math.sin(b), r * Math.cos(b) * Math.cos(a)); };
const STYLE: Record<Kind, [string, string, string]> = { satelite: ['#ffd54a', 'Satélites', 'Satellites'], avion: ['#67e8f9', 'Aviones', 'Aircraft'], barco: ['#ffffff', 'Barcos', 'Vessels'], base: ['#fb923c', 'Bases', 'Stations'] };

function glyph(kind: Kind) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!; g.translate(32, 32); g.fillStyle = STYLE[kind][0]; g.strokeStyle = 'rgba(2,8,16,.9)'; g.lineWidth = 5; g.lineJoin = 'round'; g.beginPath();
  if (kind === 'satelite') { g.rect(-7, -8, 14, 16); g.rect(-28, -6, 16, 12); g.rect(12, -6, 16, 12); } else if (kind === 'avion') { for (const [i, [x, y]] of [[0, -27], [5, -9], [26, 6], [26, 12], [5, 5], [3, 19], [10, 25], [10, 28], [0, 25], [-10, 28], [-10, 25], [-3, 19], [-5, 5], [-26, 12], [-26, 6], [-5, -9]].entries()) if (i) g.lineTo(x, y); else g.moveTo(x, y); g.closePath(); }
  else if (kind === 'barco') { g.moveTo(0, -26); g.lineTo(13, 20); g.lineTo(0, 12); g.lineTo(-13, 20); g.closePath(); } else g.rect(-13, -13, 26, 26);
  g.stroke(); g.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export default function LivingGlobe({ english, onModels }: { english: boolean; onModels: () => void }) {
  const host = useRef<HTMLDivElement>(null), labels = useRef<HTMLDivElement>(null), t = (es: string, en: string) => (english ? en : es);
  const [show, setShow] = useState<Record<Kind | 'orbita' | 'rutas', boolean>>({ satelite: true, avion: true, barco: true, base: true, orbita: true, rutas: false });
  const [bare, setBare] = useState(false), [relief, setRelief] = useState(12), [picked, setPicked] = useState<Thing | null>(null), [follow, setFollow] = useState(false), [note, setNote] = useState(''), [count, setCount] = useState<Partial<Record<Kind, number>>>({});
  const live = useRef({ show, bare, relief, picked, follow, english }); live.current = { show, bare, relief, picked, follow, english };
  const engine = useRef({ relief: () => {}, face: () => {}, home: () => {}, things: () => [] as Thing[] }), [near, setNear] = useState<Target | null>(null), rest = useRef(false); rest.current = !!near;
  useEffect(() => { engine.current.relief(); }, [relief]); useEffect(() => { engine.current.face(); }, [bare]);

  useEffect(() => {
    const box = host.current!, over = labels.current!, abort = new AbortController(); let gone = false, frame = 0;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); } catch { setNote(t('Este equipo no puede mostrar gráficos 3D.', 'This device cannot show 3D graphics.')); return; }
    renderer.setPixelRatio(Math.min(2, devicePixelRatio)); box.appendChild(renderer.domElement);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(38, 1, .01, 60), controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.enablePan = false; controls.minDistance = 1.12; controls.maxDistance = 9; controls.rotateSpeed = .5;
    const home = () => { camera.position.copy(place(-40, -69, R_KM * (box.clientWidth < box.clientHeight ? 2.6 : 1.75))); controls.target.set(0, 0, 0); }; home(); engine.current.home = home;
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

    // --- Lo que se mueve
    const textures = Object.fromEntries((Object.keys(STYLE) as Kind[]).map(k => [k, glyph(k)])) as unknown as Record<Kind, THREE.Texture>;
    const sprites = new Map<string, { thing: Thing; sprite: THREE.Sprite; tag: HTMLSpanElement | null }>(), orbits = new THREE.Group(), routes = new THREE.Group(); scene.add(orbits, routes);
    engine.current.things = () => [...sprites.values()].map(s => s.thing);
    const put = (thing: Thing) => {
      let s = sprites.get(thing.id);
      if (!s) { const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: textures[thing.kind], sizeAttenuation: false, depthTest: false, transparent: true })); sprite.renderOrder = 5; scene.add(sprite); let tag: HTMLSpanElement | null = null; if (thing.kind === 'satelite') { tag = document.createElement('span'); tag.textContent = thing.name; over.appendChild(tag); } s = { thing, sprite, tag }; sprites.set(thing.id, s); }
      s.thing = thing; place(thing.lon, thing.lat, thing.alt, s.sprite.position); const size = { satelite: .034, avion: .02, barco: .022, base: .011 }[thing.kind]; s.sprite.scale.set(size, size, 1);
      if (live.current.picked?.id === thing.id && live.current.picked.lon !== thing.lon) setPicked(thing);
    };
    const drop = (kind: Kind, keep: Set<string>) => { for (const [id, s] of sprites) if (s.thing.kind === kind && !keep.has(id)) { scene.remove(s.sprite); s.sprite.material.dispose(); s.tag?.remove(); sprites.delete(id); } };
    const tally = (kind: Kind, n: number) => { if (!gone) setCount(c => ({ ...c, [kind]: n })); };
    const line = (points: THREE.Vector3[], color: string, opacity: number, dashed = false) => { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), dashed ? new THREE.LineDashedMaterial({ color, transparent: true, opacity, dashSize: .02, gapSize: .014 }) : new THREE.LineBasicMaterial({ color, transparent: true, opacity })); if (dashed) l.computeLineDistances(); return l; };
    let timer = 0;
    void Promise.all([import('satellite.js'), fetch(DATA + 'live/satellites_tle.json', { signal: abort.signal, cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(); return r.json(); })]).then(([lib, doc]) => {
      if (gone) return;
      const list = (doc.satellites as Row[]).flatMap(row => { try { const orbit = lib.twoline2satrec(row.tle1, row.tle2); return orbit.error ? [] : [{ row, orbit }]; } catch { return []; } });
      const where = (orbit: (typeof list)[number]['orbit'], at: Date, spin = at) => { const s = lib.propagate(orbit, at); if (!s?.position || !s.velocity) return null; const g = lib.eciToGeodetic(s.position, lib.gstime(spin)); return { lon: lib.degreesLong(g.longitude), lat: lib.degreesLat(g.latitude), alt: g.height, speed: Math.hypot(s.velocity.x, s.velocity.y, s.velocity.z) }; };
      const move = () => { if (gone || document.hidden) return; const now = new Date(); let n = 0; for (const { row, orbit } of list) { const p = where(orbit, now); if (!p) continue; n++; put({ kind: 'satelite', id: 's' + row.norad_id, name: row.name, lon: p.lon, lat: p.lat, alt: p.alt, props: { norad: row.norad_id, altura_km: Math.round(p.alt), velocidad_km_s: Number(p.speed.toFixed(2)), elementos_orbitales: row.epoch, fuente: 'CelesTrak / SatNOGS · posición calculada con SGP4' } }); } tally('satelite', n); };
      // La órbita se dibuja quieta en el espacio (con la Tierra de este instante): es el anillo real del plano orbital.
      const rings = () => { orbits.clear(); const now = new Date(); for (const { row, orbit } of list) { const minutes = 2 * Math.PI / orbit.no, pts: THREE.Vector3[] = []; for (let k = 0; k <= 180; k++) { const p = where(orbit, new Date(now.getTime() + k / 180 * minutes * 60_000), now); if (p) pts.push(place(p.lon, p.lat, p.alt)); } const l = line(pts, '#ffd54a', .22); l.name = 's' + row.norad_id; orbits.add(l); } };
      move(); rings(); timer = window.setInterval(move, 1000); const slow = window.setInterval(rings, 60_000); abort.signal.addEventListener('abort', () => clearInterval(slow));
    }).catch(() => { if (!gone) setNote(t('Los satélites no están disponibles ahora.', 'Satellites are unavailable now.')); });
    const read = (url: string) => fetch(url, { signal: abort.signal, cache: 'no-cache' }).then(r => r.ok ? r.json() : null).catch(() => null);
    const traffic = async () => {
      const [a, b] = await Promise.all([read(TRAFFIC), read(DATA + 'live/tracks.geojson')]); if (gone) return; const planes = new Map<string, Thing>(), ships = new Map<string, Thing>();
      for (const f of [...(b?.features ?? []), ...(a?.features ?? [])]) { const p = f.properties as Props, [lon, lat] = f.geometry.coordinates, vessel = p.kind === 'vessel', time = String(p.observed_at ?? p.timestamp_utc), id = (vessel ? 'b' : 'a') + (p.icao24 ?? p.id); if (!vessel && !(Date.now() - Date.parse(time) < 3_600_000)) continue;
        (vessel ? ships : planes).set(id, { kind: vessel ? 'barco' : 'avion', id, name: String(p.callsign ?? p.name ?? p.id).trim(), lon, lat, heading: Number(p.heading ?? p.heading_deg ?? NaN), alt: vessel ? 0 : Number(p.alt_m ?? Number(p.altitude_ft ?? 0) * .3048) / 1000 || 0, props: { hora: time, velocidad_nudos: p.speed_kt ?? p.speed_kts, altura_m: vessel ? undefined : p.alt_m ?? (p.altitude_ft ? Math.round(Number(p.altitude_ft) * .3048) : undefined), matricula: p.registration, modelo: p.aircraft_type, fuente: p.source } }); }
      for (const m of [planes, ships]) for (const x of m.values()) put(x); drop('avion', new Set(planes.keys())); drop('barco', new Set(ships.keys())); tally('avion', planes.size); tally('barco', ships.size);
    };
    void traffic(); const slow = window.setInterval(() => void traffic(), 120_000);
    void read(DATA + 'bases_antarticas_olea.geojson').then(d => { if (gone || !d) return; for (const [i, f] of d.features.entries()) put({ kind: 'base', id: 'e' + i, name: f.properties.base, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], alt: 0, props: { pais: f.properties.pais, temporada: f.properties.temporada, estado: f.properties.estado, fuente: 'COMNAP 2024' } }); tally('base', d.features.length); });
    void read(DATA + 'verified_layers/air_routes.geojson').then(d => { if (gone || !d) return; for (const f of d.features) for (const part of f.geometry.coordinates) routes.add(line(part.map((p: number[]) => place(p[0], p[1], 14)), '#a5f3fc', .6, true)); });

    // --- Tocar y seguir
    let down: [number, number] | null = null; const el = renderer.domElement, screen = new THREE.Vector3();
    const hidden = (p: THREE.Vector3) => { const d = camera.position.clone().sub(p), b = p.dot(d), a = d.lengthSq(), c = p.lengthSq() - .985 ** 2, q = b * b - a * c; return q > 0 && -b - Math.sqrt(q) > 0 && b < 0; };
    const press = (e: PointerEvent) => { down = [e.clientX, e.clientY]; }, lift = (e: PointerEvent) => {
      if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return; const r = el.getBoundingClientRect(); let best = 20, hit: Thing | null = null;
      for (const s of sprites.values()) { if (!s.sprite.visible) continue; screen.copy(s.sprite.position).project(camera); const d = Math.hypot((screen.x + 1) / 2 * r.width - (e.clientX - r.left), (1 - screen.y) / 2 * r.height - (e.clientY - r.top)); if (d < best) { best = d; hit = s.thing; } }
      setPicked(hit); if (!hit) setFollow(false);
    };
    el.addEventListener('pointerdown', press); el.addEventListener('pointerup', lift);
    const size = new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = box; if (!w || !h) return; renderer.setSize(w, h); camera.aspect = w / h; camera.fov = w < h ? 58 : 38; camera.updateProjectionMatrix(); }); size.observe(box);
    const goal = new THREE.Vector3(), draw = () => {
      frame = requestAnimationFrame(draw); if (document.hidden || rest.current) return; const o = live.current, chosen = o.picked && sprites.get(o.picked.id);
      if (chosen && o.follow) { goal.copy(chosen.sprite.position).setLength(Math.max(camera.position.length(), chosen.sprite.position.length() + .25)); camera.position.lerp(goal, .04); }
      controls.rotateSpeed = Math.min(.6, (camera.position.length() - 1) * .45); controls.update(); orbits.visible = o.show.orbita && o.show.satelite; routes.visible = o.show.rutas;
      for (const l of orbits.children) ((l as THREE.Line).material as THREE.LineBasicMaterial).opacity = l.name === o.picked?.id ? .95 : .2;
      const w = box.clientWidth, h = box.clientHeight, taken: number[][] = [];
      for (const s of sprites.values()) {
        const on = o.show[s.thing.kind] && !hidden(s.sprite.position); s.sprite.visible = on; s.sprite.material.color.set(s.thing.id === o.picked?.id ? '#ff5d73' : '#fff');
        if (!s.tag) continue; screen.copy(s.sprite.position).project(camera); const x = (screen.x + 1) / 2 * w, y = (1 - screen.y) / 2 * h, free = on && !taken.some(q => Math.abs(q[0] - x) < 96 && Math.abs(q[1] - y) < 15); s.tag.hidden = !free; if (free) { taken.push([x, y]); s.tag.style.transform = `translate(${x + (w > 900 ? 30 : 21)}px,${y - 8}px)`; }
      }
      renderer.render(scene, camera);
    }; draw();
    return () => { gone = true; abort.abort(); cancelAnimationFrame(frame); clearInterval(timer); clearInterval(slow); size.disconnect(); controls.dispose(); scene.traverse(x => { const m = x as THREE.Mesh; m.geometry?.dispose?.(); const q = m.material as THREE.MeshBasicMaterial | undefined; q?.map?.dispose?.(); q?.dispose?.(); }); renderer.dispose(); box.replaceChildren(); over.replaceChildren(); };
  }, [english]); // eslint-disable-line react-hooks/exhaustive-deps

  const rows = picked ? Object.entries(picked.props).filter(([, v]) => v !== undefined && v !== null && v !== '') : [];
  return <section className="globe" aria-label={t('La Antártida en 3D con satélites en órbita', 'Antarctica in 3D with orbiting satellites')}>
    <div ref={host} className="globe-stage" /><div ref={labels} className="globe-labels" aria-hidden="true" />
    <div className="ocean-glass globe-panel"><details open={window.innerWidth >= 768}><summary>{t('Qué se ve', 'What is shown')}</summary>
      {([...(Object.keys(STYLE) as Kind[]).map(k => [k, STYLE[k][english ? 2 : 1], count[k]] as const), ['orbita', t('Órbitas', 'Orbits'), undefined] as const, ['rutas', t('Rutas aéreas cercanas', 'Nearby air routes'), undefined] as const]).map(([k, name, n]) => <label key={k}><input type="checkbox" checked={show[k]} onChange={e => setShow({ ...show, [k]: e.target.checked })} />{k in STYLE && <i style={{ background: STYLE[k as Kind][0] }} />}{name}{n !== undefined && <span>{n}</span>}</label>)}
      <label><input type="checkbox" checked={bare} onChange={e => setBare(e.target.checked)} />{t('Quitar el hielo', 'Remove the ice')}</label>
      <label className="globe-range">{t(`Altura del relieve ×${relief}`, `Relief height ×${relief}`)}<input type="range" min="0" max="40" value={relief} onChange={e => setRelief(Number(e.target.value))} /></label>
      <div className="living-buttons"><button type="button" onClick={() => { setFollow(false); engine.current.home(); }}>{t('Vista inicial', 'Reset view')}</button><button type="button" onClick={onModels}>{t('Ir al visor 3D', 'Go to the 3D viewer')}</button></div>
      <small>{t('Satélites a su altura real. Relieve: IBCSO v2 y ETOPO 2022.', 'Satellites at true height. Relief: IBCSO v2 and ETOPO 2022.')}</small></details>{note && <p role="alert">{note}</p>}</div>
    {picked && <aside className="living-card ocean-glass"><button type="button" className="living-close" onClick={() => { setPicked(null); setFollow(false); }} aria-label={t('Cerrar', 'Close')}>×</button><h2>{picked.name}</h2>
      <dl>{rows.map(([k, x]) => <div key={k}><dt>{showKey(k)}</dt><dd>{k === 'hora' ? `${String(x).slice(0, 16).replace('T', ' ')} UTC (${ago(x, english)})` : showValue(k, x)}</dd></div>)}<div><dt>WGS84</dt><dd>{picked.lat.toFixed(2)}, {picked.lon.toFixed(2)}</dd></div></dl>
      {picked.kind !== 'base' && <button type="button" className="living-follow" aria-pressed={follow} onClick={() => setFollow(!follow)}>{follow ? t('Dejar de seguir', 'Stop following') : t('Seguir', 'Follow')}</button>}<button type="button" className="living-follow" onClick={() => setNear(targetOf(picked))}>{t('Verlo de cerca en 3D', 'See it up close in 3D')}</button></aside>}
    {near && <Suspense fallback={null}><TrackView first={near} english={english} look="" boxes={false} contacts={(lon, lat, km) => engine.current.things().filter(x => apart([lon, lat], [x.lon, x.lat]) <= km).map(targetOf)} change={setNear} close={() => setNear(null)} share={(key, camera, look, boxes) => { const u = new URL(location.href); u.hash = ''; u.searchParams.delete('ver'); writeShare(u.searchParams, { at: [near.lon, near.lat, 8], look, boxes, follow: key, camera }); return u.toString(); }} /></Suspense>}
  </section>;
}
