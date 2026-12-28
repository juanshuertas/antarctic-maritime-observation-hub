// SPDX-License-Identifier: AGPL-3.0-or-later
// Core 11, el ROV que sale de OLEA. Todas las cifras son de cálculo o de simulación, y así se dicen.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import './plain.css';

const BASE = import.meta.env.BASE_URL, MODEL = 'https://claude.ai/artifact/RgCWZzLrqPkUEMFF3v7E94';
const DOES: [string, string][] = [['Mira alrededor', 'Doce cámaras: rodean el cuerpo y dos vigilan las manos. Dos faros y dos láseres dan escala.'], ['Trabaja con las manos', 'Una mano de cinco dedos con muñeca que gira, y un brazo con pincel que aspira.'], ['Guarda muestras', 'Una cesta que sale hasta la mano y tres tubos para sedimento.'], ['Limpia el fondo', 'Draga con criba y un tornillo sinfín en la cola.'], ['Oye y mide', 'Sonar lateral, altímetro, presión y turbidez.'], ['Vuelve', 'Vejiga para ajustar la flotación, peso de emergencia, baliza y GPS para encontrarlo a flote.']];
export default function Core11Page() {
  const host = useRef<HTMLDivElement>(null), inside = useRef(false), [open, setOpen] = useState(false), [state, setState] = useState('Cargando el modelo…');
  useEffect(() => { inside.current = open; }, [open]);
  useEffect(() => {
    document.title = 'OLEA · Core 11'; const el = host.current!; let gl: THREE.WebGLRenderer; try { gl = new THREE.WebGLRenderer({ antialias: true, alpha: true }); } catch { setState('Este equipo no puede mostrar el modelo 3D.'); return; }
    gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.toneMapping = THREE.ACESFilmicToneMapping; gl.toneMappingExposure = 1.05; el.prepend(gl.domElement);
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(32, 1, .01, 20), pm = new THREE.PMREMGenerator(gl), env = pm.fromScene(new RoomEnvironment(), .04); scene.environment = env.texture; scene.environmentIntensity = .55;
    const sun = new THREE.DirectionalLight('#f0f4fe', 2.2); sun.position.set(-1, 2, 1.4); const deep = new THREE.DirectionalLight('#63aef3', 1.1); deep.position.set(1, -1, -1); scene.add(sun, deep);
    const rov = new THREE.Group(), blades: THREE.Object3D[] = [], shell: THREE.Material[] = []; scene.add(rov); let gone = false;
    new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load(`${BASE}models/core11.glb`, g => {
      if (gone) return; const box = new THREE.Box3().setFromObject(g.scene), c = box.getCenter(new THREE.Vector3()); g.scene.position.sub(c); rov.add(g.scene);
      g.scene.traverse(o => { if (o.name.startsWith('helice_')) blades.push(o); });
      // Las dos piezas más grandes son el casco: al abrirlo se ve lo de adentro.
      const size = new THREE.Vector3(), meshes: [THREE.Mesh, number][] = []; g.scene.traverse(o => { if (o instanceof THREE.Mesh) { new THREE.Box3().setFromObject(o).getSize(size); meshes.push([o, size.x * size.y * size.z]); } });
      for (const [m] of meshes.sort((a, b) => b[1] - a[1]).slice(0, 2)) { const x = (m.material as THREE.Material).clone(); x.transparent = true; m.material = x; shell.push(x); } setState('');
    }, undefined, () => { if (!gone) setState('No se pudo cargar el modelo.'); });
    let yaw = -.7, pitch = .3, drag: [number, number, number, number] | null = null; const down = (e: PointerEvent) => { drag = [e.clientX, e.clientY, yaw, pitch]; gl.domElement.setPointerCapture(e.pointerId); }, move = (e: PointerEvent) => { if (drag) { yaw = drag[2] - (e.clientX - drag[0]) * .008; pitch = Math.max(-1.2, Math.min(1.3, drag[3] + (e.clientY - drag[1]) * .006)); } }, up = () => { drag = null; };
    gl.domElement.addEventListener('pointerdown', down); gl.domElement.addEventListener('pointermove', move); gl.domElement.addEventListener('pointerup', up); gl.domElement.addEventListener('pointercancel', up);
    const watch = new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = el; gl.setSize(w, h, false); cam.aspect = w / Math.max(1, h); cam.updateProjectionMatrix(); }); watch.observe(el);
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches; let frame = 0, last = performance.now();
    const tick = (now: number) => { frame = requestAnimationFrame(tick); const dt = Math.min(.05, Math.max(0, (now - last) / 1000)); last = now; if (!drag && !still) yaw += dt * .12; if (!still) { rov.position.y = Math.sin(now / 1400) * .008; rov.rotation.z = Math.sin(now / 1900) * .025; for (const b of blades) b.rotation.y += dt * 9; } for (const s of shell) { s.opacity += ((inside.current ? .12 : 1) - s.opacity) * Math.min(1, dt * 6); s.depthWrite = s.opacity > .9; } const d = cam.aspect < 1 ? 1.6 : .98; cam.position.set(Math.sin(yaw) * Math.cos(pitch) * d, Math.sin(pitch) * d, Math.cos(yaw) * Math.cos(pitch) * d); cam.lookAt(0, 0, 0); gl.render(scene, cam); };
    frame = requestAnimationFrame(tick);
    return () => { gone = true; cancelAnimationFrame(frame); watch.disconnect(); env.dispose(); pm.dispose(); scene.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); gl.dispose(); gl.domElement.remove(); };
  }, []);
  return <div className="plain"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/licitaciones">Licitaciones</Link><Link to="/observatory?ver=batimetria">Fondo marino</Link><Link to="/observatory?ver=reportes">Reportes</Link></nav>
    <h1>Core 11, el ROV de OLEA</h1><p>El mapa muestra el océano desde arriba. Core 11 es el diseño de OLEA para bajar a mirarlo: un robot submarino pequeño, para observar, medir y recoger muestras.</p>
    <div className="rov-stage" ref={host} role="img" aria-label="Modelo 3D del ROV Core 11"><div>{state ? <span role="status">{state}</span> : <button type="button" className="plain-main plain-more" aria-pressed={open} onClick={() => setOpen(o => !o)}>{open ? 'Cerrar el casco' : 'Ver por dentro'}</button>}</div></div>
    <div className="rov-facts"><div><b>12,4 kg</b><span>con aceite, en la mano</span></div><div><b>+0,01 kg</b><span>en el mar: casi no pesa</span></div><div><b>5.000 m</b><span>profundidad para la que se calcula</span></div><div><b>195</b><span>piezas en el modelo actual</span></div></div>
    <p style={{ marginTop: 18 }}>Son cifras de cálculo. Aún no existe un aparato construido ni probado. Faltan la revisión de un ingeniero de recipientes a presión y el ensayo en cámara hiperbárica.</p>
    <div className="plain-row"><a className="plain-main" href={MODEL} target="_blank" rel="noreferrer">Abrir el modelo completo y el simulador</a></div><p>Aquí arriba está la versión compacta del 26 de diciembre. El enlace abre la actual, con las 195 piezas y doce lugares para pilotarla.</p>
    <h2>Qué hace</h2><div className="rov-two">{DOES.map(([a, b]) => <div key={a}><h3>{a}</h3><p>{b}</p></div>)}</div>
    <h2>Cómo se une con OLEA</h2><div className="rov-two"><div><h3>Antes de bajar</h3><p>El <Link to="/observatory?ver=batimetria">fondo marino</Link>, las <Link to="/pronostico">olas y corrientes</Link> y las áreas protegidas ayudan a elegir el sitio.</p></div><div><h3>En el agua</h3><p>Cada hallazgo se puede <Link to="/observatory?ver=observar">registrar</Link> con posición, hora y foto.</p></div><div><h3>Al volver</h3><p>Los registros entran al <Link to="/passport">pasaporte</Link> y a un <Link to="/observatory?ver=reportes">reporte firmado</Link>.</p></div></div>
    <h2>Reglas de uso</h2><p>En la Antártida cualquier inmersión necesita permiso del programa antártico responsable y una evaluación ambiental. El diseño sigue la idea de muestrear lo mínimo, no mover especies entre regiones, hacer poco ruido y compartir los datos.</p></div>;
}
