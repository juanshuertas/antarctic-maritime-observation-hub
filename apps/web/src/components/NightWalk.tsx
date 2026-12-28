// SPDX-License-Identifier: AGPL-3.0-or-later
// Noche polar: un viaje por la costa hecho solo de puntos de luz.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { build, fragment, route, vertex, walk, type NightData, type Place } from '../lib/night';
import { loadPolarSmoc } from '../lib/polar-smoc-field';
import { download } from '../lib/pdf';

const D = `${import.meta.env.BASE_URL}data/`;
const points = async (file: string, weight: (p: Record<string, unknown>) => number): Promise<Place[]> => { const r = await fetch(D + file); if (!r.ok) throw new Error(); return ((await r.json()).features as { geometry: { type: string; coordinates: [number, number] }; properties: Record<string, unknown> }[]).filter(f => f.geometry?.type === 'Point').map(f => ({ at: f.geometry.coordinates, weight: weight(f.properties) })); };

export default function NightWalk() {
  const host = useRef<HTMLDivElement>(null), run = useRef(true), shot = useRef<() => void>(() => {}), [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches), [state, setState] = useState('Encendiendo las luces…'), [count, setCount] = useState(0); run.current = playing;
  useEffect(() => {
    const el = host.current!; let gone = false, frame = 0, gl: THREE.WebGLRenderer; try { gl = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true }); } catch { setState('Este equipo no puede mostrar gráficos 3D.'); return; }
    gl.setPixelRatio(Math.min(2, devicePixelRatio)); gl.setClearColor('#030308'); el.appendChild(gl.domElement); const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(62, 1, .01, 40), look = { x: 0, y: 0 }, aim = { x: 0, y: 0 };
    const uniforms = { t: { value: 0 }, reach: { value: .5 }, far: { value: .3 }, gain: { value: 1.15 } }, material = new THREE.ShaderMaterial({ uniforms, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending });
    void (async () => {
      const [bin, sea, stations, visits] = await Promise.all([fetch(`${D}science/antartida_alturas.bin`).then(r => { if (!r.ok) throw new Error(); return r.arrayBuffer(); }), loadPolarSmoc(), points('web/geojson/comnap_stations.geojson', () => 1), points('verified_layers/iaato_visited_sites.geojson', p => Math.min(1, Math.sqrt(Number(p.visitas) || 0) / 60))]); if (gone) return;
      const data: NightData = { heights: new Int16Array(bin), sea, stations, visits }, cloud = build(data, window.innerWidth < 800 ? 150_000 : 520_000), mesh = new THREE.LineSegments(cloud.geometry(), material), path = route(); mesh.frustumCulled = false; scene.add(mesh); setCount(cloud.at.length / 6); setState('');
      let clock = 14, before = performance.now();
      const tick = (ms: number) => { frame = requestAnimationFrame(tick); const dt = Math.min(.05, (ms - before) / 1000); before = ms; if (document.hidden) return; if (run.current) clock += dt; uniforms.t.value = clock; look.x += (aim.x - look.x) * .06; look.y += (aim.y - look.y) * .06; const fade = walk(camera, data, path, clock, look); uniforms.gain.value = 1.15 * fade; gl.render(scene, camera); };
      frame = requestAnimationFrame(tick);
      shot.current = () => { const keep = gl.getPixelRatio(); gl.setPixelRatio(3840 / Math.max(el.clientWidth, el.clientHeight)); gl.render(scene, camera); gl.domElement.toBlob(b => { if (b) download(b, `OLEA_noche_polar_${Date.now()}.png`); gl.setPixelRatio(keep); }, 'image/png'); };
    })().catch(() => { if (!gone) setState('Los datos de la obra no están disponibles ahora.'); });
    const move = (e: PointerEvent) => { const r = el.getBoundingClientRect(); aim.x = -((e.clientX - r.left) / r.width - .5) * .7; aim.y = -((e.clientY - r.top) / r.height - .5) * .3; }, leave = () => { aim.x = aim.y = 0; }; el.addEventListener('pointermove', move); el.addEventListener('pointerleave', leave);
    const watch = new ResizeObserver(() => { const { clientWidth: w, clientHeight: h } = el; if (!w || !h) return; gl.setSize(w, h); camera.aspect = w / h; camera.fov = w < h ? 78 : 58; camera.updateProjectionMatrix(); }); watch.observe(el);
    return () => { gone = true; cancelAnimationFrame(frame); watch.disconnect(); el.removeEventListener('pointermove', move); el.removeEventListener('pointerleave', leave); scene.traverse(o => { (o as THREE.LineSegments).geometry?.dispose?.(); }); material.dispose(); gl.dispose(); gl.domElement.remove(); };
  }, []);
  return <section className="night"><div className="night-stage" ref={host} role="img" aria-label="Viaje nocturno por la costa antártica, hecho de puntos de luz" />{state && <p role="status">{state}</p>}
    <div className="night-tag"><b>noche polar</b><span>{count ? `${count.toLocaleString('es-CO')} puntos` : ''}</span></div>
    <div className="night-bar"><button type="button" onClick={() => setPlaying(!playing)}>{playing ? 'Pausar' : 'Seguir'}</button><button type="button" onClick={() => shot.current()}>Guardar en 4K</button></div></section>;
}
