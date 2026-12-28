// SPDX-License-Identifier: AGPL-3.0-or-later
// Visor 3D: objetos para mirar de cerca y por todos lados. No es el mapa 3D (LivingGlobe), que muestra la
// Tierra con lo que se mueve. Aquí van el ROV, un bloque de la Antártida con y sin hielo, y tus archivos
// .glb o splats, que se abren en este equipo y no se suben. Splats con Spark (MIT, World Labs).
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import './one-ocean.css';

const BASE = import.meta.env.BASE_URL, DATA = `${BASE}data/science/`, N = 420, TALL = .16;
type What = 'rov' | 'block' | 'file';
interface Props { english?: boolean; onClose: () => void }
export default function OleaVisor3D({ english = false, onClose }: Props) {
  const t = (es: string, en: string) => (english ? en : es), host = useRef<HTMLDivElement>(null), engine = useRef<{ show: (w: What) => void; open: (f: File) => Promise<void>; flip: () => void } | null>(null);
  const [what, setWhat] = useState<What>('rov'), [inside, setInside] = useState(false), [bare, setBare] = useState(false), [name, setName] = useState(''), [state, setState] = useState(''), live = useRef({ inside, bare }); live.current = { inside, bare };
  useEffect(() => {
    const el = host.current!; let gone = false, gl: THREE.WebGLRenderer; try { gl = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' }); } catch { setState(t('Este equipo no puede mostrar gráficos 3D.', 'This device cannot show 3D graphics.')); return; }
    gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.toneMapping = THREE.ACESFilmicToneMapping; el.appendChild(gl.domElement);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, .005, 200), controls = new OrbitControls(camera, gl.domElement), pm = new THREE.PMREMGenerator(gl), env = pm.fromScene(new RoomEnvironment(), .04); scene.environment = env.texture; scene.environmentIntensity = .5; scene.background = new THREE.Color('#05063a');
    controls.enableDamping = true; controls.autoRotate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches; controls.autoRotateSpeed = .7; controls.addEventListener('start', () => { controls.autoRotate = false; });
    const sun = new THREE.DirectionalLight('#fff6e6', 2.4); sun.position.set(-3, 4, 2); const back = new THREE.DirectionalLight('#5fa8ff', 1.1); back.position.set(3, 1, -4); scene.add(sun, back);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(1, 96), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'varying vec2 p;void main(){p=uv-.5;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec2 p;void main(){float d=length(p)*2.;gl_FragColor=vec4(.0,.0,.07,.62*pow(max(0.,1.-d),1.6));}' })); floor.rotation.x = -Math.PI / 2; scene.add(floor);
    const groups: Record<What, THREE.Group> = { rov: new THREE.Group(), block: new THREE.Group(), file: new THREE.Group() }; for (const g of Object.values(groups)) { g.visible = false; scene.add(g); }
    const shell: THREE.Material[] = [], blades: THREE.Object3D[] = [], loaded = new Set<What>(); let current: What = 'rov', block: { mesh: THREE.Mesh; heights: Float32Array[]; faces: (THREE.Texture | null)[]; mix: number; shape: () => void } | null = null, spark: THREE.Object3D | null = null, own: THREE.Object3D | null = null;
    const frameIt = (g: THREE.Object3D, tilt = .42) => { const b = new THREE.Box3().setFromObject(g), s = b.getSize(new THREE.Vector3()), r = Math.max(s.x, s.y, s.z, .01), far = r * (camera.aspect < 1 ? 1.75 / camera.aspect : 1.95); controls.target.copy(b.getCenter(new THREE.Vector3())); camera.position.copy(controls.target).add(new THREE.Vector3(-.55, tilt, .8).normalize().multiplyScalar(far)); camera.near = r / 300; camera.far = r * 60; camera.updateProjectionMatrix(); controls.minDistance = r * .35; controls.maxDistance = r * 6; floor.position.set(controls.target.x, b.min.y - r * .05, controls.target.z); floor.scale.setScalar(r * 1.15); };
    const makeRov = async () => {
      const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')]), g = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(`${BASE}models/core11.glb`); if (gone) return;
      const parts: [THREE.Mesh, number][] = [], s = new THREE.Vector3(); g.scene.traverse(o => { if (o.name.startsWith('helice_')) blades.push(o); if (o instanceof THREE.Mesh) { new THREE.Box3().setFromObject(o).getSize(s); parts.push([o, s.x * s.y * s.z]); } });
      for (const [m] of parts.sort((a, b) => b[1] - a[1]).slice(0, 2)) { const q = (m.material as THREE.Material).clone(); q.transparent = true; m.material = q; shell.push(q); } groups.rov.add(g.scene);
    };
    // La Antártida como pieza de museo: el relieve arriba y el corte a los lados.
    const makeBlock = async () => {
      const load = new THREE.TextureLoader(), pic = (f: string) => load.loadAsync(DATA + f).then(x => { x.colorSpace = THREE.SRGBColorSpace; x.anisotropy = 8; return x; }), [bin, ice] = await Promise.all([fetch(DATA + 'antartida_alturas.bin').then(r => { if (!r.ok) throw new Error(); return r.arrayBuffer(); }), pic('antartida_hielo.webp')]); if (gone) return;
      const raw = new Int16Array(bin), n = Math.sqrt(raw.length / 2), R = .66, heights = [0, 1].map(k => { const h = new Float32Array((N + 1) ** 2); for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) h[j * (N + 1) + i] = raw[k * n * n + Math.min(n - 1, Math.round((.5 + (j / N - .5) * R) * (n - 1))) * n + Math.min(n - 1, Math.round((.5 + (i / N - .5) * R) * (n - 1)))]; return h; });
      const geo = new THREE.PlaneGeometry(2, 2, N, N); geo.rotateX(-Math.PI / 2); const uv = geo.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, .5 + (uv.getX(k) - .5) * R, .5 + (uv.getY(k) - .5) * R);
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: ice, roughness: .82 })), side = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: '#0b2a6b', roughness: .6, side: THREE.DoubleSide })), rim: number[] = []; for (let i = 0; i < N; i++) rim.push(i); for (let j = 0; j < N; j++) rim.push(j * (N + 1) + N); for (let i = N; i > 0; i--) rim.push(N * (N + 1) + i); for (let j = N; j > 0; j--) rim.push(j * (N + 1));
      const ix: number[] = []; rim.forEach((_, i) => { const a = i * 2, b = (i + 1) % rim.length * 2; ix.push(a, a + 1, b, b, a + 1, b + 1); }); side.geometry.setIndex(ix); side.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rim.length * 6), 3)); groups.block.add(mesh, side);
      block = { mesh, heights, faces: [ice, null], mix: 0, shape: () => { const p = geo.attributes.position, q = side.geometry.attributes.position; for (let k = 0; k < p.count; k++) p.setY(k, (heights[0][k] + (heights[1][k] - heights[0][k]) * block!.mix) / 4500 * TALL); p.needsUpdate = true; geo.computeVertexNormals(); rim.forEach((k, i) => { q.setXYZ(i * 2, p.getX(k), p.getY(k), p.getZ(k)); q.setXYZ(i * 2 + 1, p.getX(k), -.36, p.getZ(k)); }); q.needsUpdate = true; side.geometry.computeVertexNormals(); } }; block.shape();
      void pic('antartida_sin_hielo.webp').then(x => { if (block) block.faces[1] = x; });
    };
    const show = async (w: What) => { current = w; setWhat(w); setState(w === 'file' && !own ? '' : t('Abriendo…', 'Opening…')); try { if (!loaded.has(w) && w !== 'file') { await (w === 'rov' ? makeRov() : makeBlock()); loaded.add(w); } if (gone || current !== w) return; for (const k of Object.keys(groups) as What[]) groups[k].visible = k === w; if (w !== 'file' || own) frameIt(groups[w], w === 'block' ? .75 : .42); setState(''); } catch { if (!gone) setState(t('No se pudo abrir.', 'Could not be opened.')); } };
    const open = async (f: File) => {
      setState(t('Abriendo…', 'Opening…')); const bytes = await f.arrayBuffer(), n = f.name.toLowerCase(); let next: THREE.Object3D;
      if (/\.(ply|spz|splat|ksplat|sog)$/.test(n)) { const { SparkRenderer, SplatMesh } = await import('@sparkjsdev/spark'); if (!spark) { spark = new SparkRenderer({ renderer: gl }); scene.add(spark); } const s = new SplatMesh({ fileBytes: new Uint8Array(bytes), fileName: f.name }); await s.initialized; const b = s.getBoundingBox(), c = b.getCenter(new THREE.Vector3()), box = b.getSize(new THREE.Vector3()); s.position.sub(c); next = new THREE.Group(); next.add(s, new THREE.Mesh(new THREE.BoxGeometry(box.x, box.y, box.z), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, transparent: true, opacity: 0 }))); }
      else if (/\.(glb|gltf)$/.test(n)) { const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([import('three/examples/jsm/loaders/GLTFLoader.js'), import('three/examples/jsm/libs/meshopt_decoder.module.js')]); next = (await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, '')).scene; }
      else throw new Error('tipo'); if (gone) return; groups.file.clear(); own = next; groups.file.add(next); setName(f.name); await show('file');
    };
    engine.current = { show: w => void show(w), open, flip: () => { if (own) { own.rotation.x += Math.PI; frameIt(groups.file); } } };
    const watch = new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = el; if (!w || !h) return; gl.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); }); watch.observe(el);
    let frame = 0, last = performance.now(); const tick = (now: number) => {
      frame = requestAnimationFrame(tick); if (document.hidden) return; const dt = Math.min(.05, Math.max(0, now - last) / 1000); last = now;
      if (current === 'rov') { for (const b of blades) b.rotation.y += dt * 7; for (const m of shell) { m.opacity += ((live.current.inside ? .1 : 1) - m.opacity) * Math.min(1, dt * 6); m.depthWrite = m.opacity > .9; } }
      if (current === 'block' && block) { const goal = live.current.bare ? 1 : 0, d = goal - block.mix; if (Math.abs(d) > .002) { block.mix += Math.sign(d) * Math.min(Math.abs(d), dt * .8); block.shape(); } const m = block.mesh.material as THREE.MeshStandardMaterial, face = block.faces[block.mix > .5 ? 1 : 0] ?? block.faces[0]; if (m.map !== face) { m.map = face; m.needsUpdate = true; } }
      controls.update(); gl.render(scene, camera);
    }; frame = requestAnimationFrame(tick); void show('rov');
    return () => { gone = true; engine.current = null; cancelAnimationFrame(frame); watch.disconnect(); controls.dispose(); env.dispose(); pm.dispose(); scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); const q = m.material as THREE.Material | THREE.Material[] | undefined; for (const x of Array.isArray(q) ? q : q ? [q] : []) { (x as THREE.MeshStandardMaterial).map?.dispose(); x.dispose(); } (o as { dispose?: () => void }).dispose?.(); }); gl.dispose(); gl.domElement.remove(); };
  }, [english]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = what === 'rov' ? t('Core 11, el robot submarino de OLEA. Es un diseño: todavía no se ha construido.', 'Core 11, OLEA’s underwater robot. A design: not built yet.') : what === 'block' ? t('La Antártida como una pieza de museo. La altura está muy exagerada para que se note. Datos: IBCSO v2.', 'Antarctica as a museum piece. Height is strongly exaggerated. Data: IBCSO v2.') : name || t('Abre un modelo .glb o un splat .ply, .spz o .splat. Se queda en este equipo.', 'Open a .glb model or a .ply, .spz or .splat splat. It stays on this device.');
  return <div className="living-data viewer" role="dialog" aria-modal="true" aria-label={t('Visor 3D', '3D viewer')} onKeyDown={e => { if (e.key === 'Escape') onClose(); }}>
    <div ref={host} className="viewer-stage" />
    <header><h2>{t('Visor 3D', '3D viewer')}</h2><button type="button" autoFocus onClick={onClose}>{t('Cerrar', 'Close')}</button></header>
    {state && <p role="status" className="tv-wait">{state}</p>}
    <div className="viewer-low"><p>{text}</p>
      <div className="viewer-do">{what === 'rov' && <button type="button" aria-pressed={inside} onClick={() => setInside(!inside)}>{t('Ver por dentro', 'See inside')}</button>}{what === 'block' && <button type="button" aria-pressed={bare} onClick={() => setBare(!bare)}>{t('Quitar el hielo', 'Remove the ice')}</button>}{what === 'file' && name && <button type="button" onClick={() => engine.current?.flip()}>{t('Voltear', 'Flip')}</button>}</div>
      <div className="viewer-pick" role="group" aria-label={t('Qué mirar', 'What to look at')}><button type="button" aria-pressed={what === 'rov'} onClick={() => engine.current?.show('rov')}>Core 11</button><button type="button" aria-pressed={what === 'block'} onClick={() => engine.current?.show('block')}>{t('Antártida', 'Antarctica')}</button>
        <label data-on={what === 'file' || undefined}>{t('Mi archivo', 'My file')}<input type="file" accept=".glb,.gltf,.ply,.spz,.splat,.ksplat" onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void engine.current?.open(f).catch(() => setState(t('Ese archivo no se puede abrir aquí.', 'That file cannot be opened here.'))); }} /></label></div></div>
  </div>;
}
