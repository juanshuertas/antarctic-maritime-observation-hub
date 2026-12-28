// SPDX-License-Identifier: AGPL-3.0-or-later
// Obra viva: datos del sur incrustados como nácar sobre laca negra. Cada astilla es un tramo de un registro
// real y cambia de color según desde dónde la mires. Técnica del raden japonés, forma y código propios.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { fromPolar, loadPolarSmoc, samplePolarSmoc } from '../lib/polar-smoc-field';
import { download } from '../lib/pdf';

type Line = { p: [number, number][]; w: number };
export const NACRE_WORKS = [['corrientes', 'Corrientes'], ['animales', 'Animales'], ['relieve', 'Fondo del mar']] as const;
type Which = typeof NACRE_WORKS[number][0];
const DATA = `${import.meta.env.BASE_URL}data/`, EDGE = 58; // grados desde el polo que cubren media esfera
/** Longitud y latitud a un punto de la esfera; el sur mira al frente. */
const place = (lon: number, lat: number, out: THREE.Vector3, r = 1) => { const a = Math.min(2.6, (lat + 90) / EDGE * Math.PI / 2), b = lon * Math.PI / 180; return out.set(Math.sin(a) * Math.sin(b), Math.sin(a) * Math.cos(b), Math.cos(a)).multiplyScalar(r); };
async function read(which: Which): Promise<Line[]> {
  const out: Line[] = [];
  if (which === 'corrientes') {
    const f = await loadPolarSmoc(); let tries = 0;
    while (out.length < 3000 && tries++ < 20000) { const a = Math.random() * 6.283, r = Math.sqrt(.04 + .96 * Math.random()) * 4.8e6; let x = r * Math.sin(a), y = r * Math.cos(a), w = 0; const p: [number, number][] = []; for (let i = 0; i < 30; i++) { const [lon, lat] = fromPolar(x, y), v = samplePolarSmoc(f, lon, lat); if (!v || v.speed < .02) break; const L = lon * Math.PI / 180; p.push([lon, lat]); w += v.speed; x += (v.u * Math.cos(L) + v.v * Math.sin(L)) / v.speed * 5e4; y += (-v.u * Math.sin(L) + v.v * Math.cos(L)) / v.speed * 5e4; } if (p.length > 5) out.push({ p, w: Math.min(1, w / p.length / .45) }); }
  } else if (which === 'animales') {
    const d = await fetch(`${DATA}science/multispecies_migrations.json`).then(r => r.json()) as { individuals: { path: { lon: number; lat: number }[] }[] };
    for (const t of d.individuals) out.push({ p: t.path.map(q => [q.lon, q.lat]), w: .45 });
  } else {
    const d = await fetch(`${DATA}science/ibcso_isobaths_wgs84.geojson`).then(r => r.json()) as { features: { geometry: { type: string; coordinates: number[][] | number[][][] } }[] };
    for (const f of d.features) for (const line of (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][]) out.push({ p: line.map(q => [q[0], q[1]]), w: .3 });
  }
  return out;
}
export default function NacreSphere({ still = false }: { still?: boolean }) {
  const host = useRef<HTMLDivElement>(null), engine = useRef<{ show: (w: Which) => void; shot: () => void } | null>(null), [which, setWhich] = useState<Which>('corrientes'), [state, setState] = useState('Incrustando…');
  useEffect(() => {
    const el = host.current!; let gone = false, gl: THREE.WebGLRenderer; try { gl = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); } catch { setState('Este equipo no puede mostrar gráficos 3D.'); return; }
    gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.toneMapping = THREE.ACESFilmicToneMapping; el.appendChild(gl.domElement); const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, .1, 50), controls = new OrbitControls(camera, gl.domElement), pm = new THREE.PMREMGenerator(gl), env = pm.fromScene(new RoomEnvironment(), .02); scene.environment = env.texture; scene.environmentIntensity = .34; camera.position.set(.5, .55, 4.6); controls.enableDamping = true; controls.enablePan = false; controls.enableZoom = false; controls.autoRotate = !calm; controls.autoRotateSpeed = .55; controls.minPolarAngle = .7; controls.maxPolarAngle = 2.4;
    const lacquer = new THREE.Mesh(new THREE.SphereGeometry(1, 160, 100), new THREE.MeshPhysicalMaterial({ color: '#04040c', roughness: .32, clearcoat: 1, clearcoatRoughness: .04 })); scene.add(lacquer);
    // El continente queda en piedra, un poco levantado.
    const stone = new THREE.Group(); scene.add(stone);
    void fetch(`${DATA}ne_land.json`).then(r => r.json()).then((d: { features?: { geometry: { type: string; coordinates: number[][][] | number[][][][] } }[] }) => {
      if (gone || !d.features) return; const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d')!; g.fillStyle = '#fff';
      for (const f of d.features) for (const poly of (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates) as number[][][][]) { const ring = poly[0]; if (!ring || Math.min(...ring.map(q => q[1])) > -60) continue; g.beginPath(); for (const [lon, lat] of ring) { const r = (Math.max(-90, lat) + 90) / 32 * 512, b = lon * Math.PI / 180; g.lineTo(512 + r * Math.sin(b), 512 - r * Math.cos(b)); } g.fill(); }
      const px = g.getImageData(0, 0, 1024, 1024).data, n = 300, geo = new THREE.PlaneGeometry(2, 2, n, n), pos = geo.attributes.position, v = new THREE.Vector3(), ix = geo.index!, keep: number[] = [], on = (k: number) => { const x = Math.round((pos.getX(k) / 2 + .5) * 1023), y = Math.round((.5 - pos.getY(k) / 2) * 1023); return px[(y * 1024 + x) * 4 + 3] > 100; }, land = Array.from({ length: pos.count }, (_, k) => on(k));
      for (let i = 0; i < ix.count; i += 3) if (land[ix.getX(i)] && land[ix.getX(i + 1)] && land[ix.getX(i + 2)]) keep.push(ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)); geo.setIndex(keep); const hash = (x: number, y: number) => { const q = Math.sin(x * 127.1 + y * 311.7) * 43758.5; return q - Math.floor(q); }, noise = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), s = (q: number) => q * q * (3 - 2 * q), a = s(x - i), b = s(y - j); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
      for (let k = 0; k < pos.count; k++) { const x = pos.getX(k), y = pos.getY(k), r = Math.hypot(x, y) * 32; let h = 0; for (let o = 0, m = .5, q = 7; o < 5; o++, m *= .5, q *= 2.1) h += noise(x * q + 9, y * q + 4) * m; place(Math.atan2(x, y) * 180 / Math.PI, r - 90, v, 1.012 + h * .045); pos.setXYZ(k, v.x, v.y, v.z); } geo.computeVertexNormals(); stone.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#3b3d4a', roughness: .8, side: THREE.DoubleSide })));
    }).catch(() => {});
    const material = new THREE.ShaderMaterial({ transparent: true, side: THREE.DoubleSide, uniforms: { grow: { value: 0 } }, vertexShader: 'attribute float tone;attribute float when;uniform float grow;varying vec3 n;varying vec3 e;varying float h;varying float a;varying vec2 q;void main(){q=uv;h=tone;a=smoothstep(when,when+.12,grow);vec4 w=modelMatrix*instanceMatrix*vec4(position,1.);n=normalize(mat3(modelMatrix)*mat3(instanceMatrix)*vec3(0.,0.,1.));e=normalize(cameraPosition-w.xyz);gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: 'varying vec3 n;varying vec3 e;varying float h;varying float a;varying vec2 q;vec3 shell(float t){t=fract(t);vec3 c[6];c[0]=vec3(.34,.96,.84);c[1]=vec3(.36,.6,1.);c[2]=vec3(.68,.45,1.);c[3]=vec3(1.,.5,.76);c[4]=vec3(1.,.8,.58);c[5]=vec3(.72,1.,.8);float f=t*6.;int i=int(f);float k=fract(f);vec3 x=c[0],y=c[1];if(i==1){x=c[1];y=c[2];}if(i==2){x=c[2];y=c[3];}if(i==3){x=c[3];y=c[4];}if(i==4){x=c[4];y=c[5];}if(i==5){x=c[5];y=c[0];}return mix(x,y,k);}void main(){float d=abs(dot(n,e));float glint=pow(.5+.5*sin(h*41.+d*17.+e.x*9.-e.y*7.),3.);vec3 c=shell(h*.45+d*1.25+e.x*.6+e.y*.35)*(.32+1.25*glint);float edge=smoothstep(0.,.18,q.y)*smoothstep(1.,.82,q.y);gl_FragColor=vec4(c*smoothstep(.02,.3,d),a*edge);}' });
    const quad = new THREE.PlaneGeometry(1, 1); let set: THREE.InstancedMesh | null = null, order = 0;
    const show = async (w: Which) => {
      const mine = ++order; setWhich(w); setState('Incrustando…'); let lines: Line[]; try { lines = await read(w); } catch { setState('Esos datos no están disponibles ahora.'); return; } if (gone || mine !== order) return;
      const m4: THREE.Matrix4[] = [], tone: number[] = [], when: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), up = new THREE.Vector3(), side = new THREE.Vector3(), nor = new THREE.Vector3(), basis = new THREE.Matrix4();
      for (const l of lines) { let i = 0; const born = Math.random() * .85; while (i < l.p.length - 1 && m4.length < 60000) { const j = Math.min(l.p.length - 1, i + 1 + Math.floor(Math.random() * 3)); place(...l.p[i], a, 1.004); place(...l.p[j], b, 1.004); i = j + (Math.random() < .3 ? 1 : 0); const len = a.distanceTo(b); if (len < .002 || len > .3 || a.z < -.75) continue; nor.copy(a).add(b).normalize(); up.copy(b).sub(a).normalize(); side.crossVectors(up, nor).normalize(); nor.crossVectors(side, up).applyAxisAngle(up, (Math.random() - .5) * .5); side.crossVectors(up, nor); basis.makeBasis(side.multiplyScalar(.0028 + .0078 * l.w * (.6 + Math.random() * .8)), up.multiplyScalar(len * .94), nor); basis.setPosition(a.add(b).multiplyScalar(.5)); m4.push(basis.clone()); tone.push(Math.random()); when.push(born); } }
      if (set) { scene.remove(set); set.dispose(); } const geo = quad.clone(); geo.setAttribute('tone', new THREE.InstancedBufferAttribute(new Float32Array(tone), 1)); geo.setAttribute('when', new THREE.InstancedBufferAttribute(new Float32Array(when), 1)); set = new THREE.InstancedMesh(geo, material, m4.length); m4.forEach((q, k) => set!.setMatrixAt(k, q)); scene.add(set); material.uniforms.grow.value = calm ? 1 : 0; setState('');
    };
    engine.current = { show: w => void show(w), shot: () => { const w = el.clientWidth, h = el.clientHeight; gl.setPixelRatio(3000 / Math.max(w, h)); scene.background = new THREE.Color('#05050d'); gl.render(scene, camera); gl.domElement.toBlob(b => { if (b) download(b, `OLEA_nacar_${Date.now()}.png`); scene.background = null; gl.setPixelRatio(Math.min(2, devicePixelRatio)); }, 'image/png'); } };
    const watch = new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = el; if (!w || !h) return; gl.setSize(w, h); camera.aspect = w / h; camera.position.setLength(camera.aspect < 1 ? 4.7 / camera.aspect : 4.7); camera.updateProjectionMatrix(); }); watch.observe(el); let frame = 0, last = performance.now();
    const tick = (now: number) => { frame = requestAnimationFrame(tick); if (document.hidden) return; const dt = Math.min(.05, (now - last) / 1000); last = now; material.uniforms.grow.value = Math.min(1, material.uniforms.grow.value + dt * .34); controls.update(); gl.render(scene, camera); }; frame = requestAnimationFrame(tick); void show('corrientes');
    return () => { gone = true; engine.current = null; cancelAnimationFrame(frame); watch.disconnect(); controls.dispose(); env.dispose(); pm.dispose(); scene.traverse(o => { const m = o as THREE.Mesh; m.geometry?.dispose?.(); (m.material as THREE.Material | undefined)?.dispose?.(); }); gl.dispose(); gl.domElement.remove(); };
  }, []);
  return <section className="nacre"><div ref={host} className="nacre-stage" role="img" aria-label="Esfera de laca negra con datos de la Antártida incrustados en nácar. Se puede girar." />{state && <p role="status">{state}</p>}
    {!still && <div className="nacre-bar">{NACRE_WORKS.map(([id, name]) => <button key={id} type="button" aria-pressed={which === id} onClick={() => engine.current?.show(id)}>{name}</button>)}<button type="button" onClick={() => engine.current?.shot()}>Guardar</button><button type="button" onClick={() => void host.current?.parentElement?.requestFullscreen?.().catch(() => {})}>Proyectar</button></div>}</section>;
}
