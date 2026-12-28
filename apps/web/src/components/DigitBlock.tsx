// SPDX-License-Identifier: AGPL-3.0-or-later
// Dos piezas de materia y número. «Columna»: 64 boyas Argo alrededor de la Antártida; cada renglón es una
// profundidad y cada cifra una medida. «Obsidiana»: cada día de hielo marino desde 1978 cae como un número,
// con gravedad, roce y rebote. La piedra, la luz y la caída son de la obra; las cifras son datos.
import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import './gallery.css';

const DATA = `${import.meta.env.BASE_URL}data/science/`, G = 9.81, DT = 1 / 120, GLYPHS = '0123456789-.';
interface Argo { source: string; columns: { wmo: string; lat: number; lon: number; time_utc: string; levels: ([number, number, number] | null)[] }[] }
interface Ice { source: string; first: number; last: number; years: Record<string, [number, number][]> }
export type Block = 'columna' | 'obsidiana';

const VERT = `attribute vec3 at,right,up;attribute vec4 mark;varying vec2 uv_;varying vec3 n_,w_;varying vec4 m_;varying float blur_;uniform float focus,lens;
void main(){vec3 p=at+right*position.x+up*position.y;vec4 v=modelViewMatrix*vec4(p,1.);float d=-v.z,c=min(lens*abs(1./d-1./focus),5.);blur_=c;uv_=vec2((mark.x+uv.x)/12.,uv.y);m_=mark;n_=normalize(mat3(modelMatrix)*cross(right,up));w_=(modelMatrix*vec4(p,1.)).xyz;gl_Position=projectionMatrix*v;}`;
// Color de película delgada: cambia con el dato y con el ángulo desde donde se mira.
const FRAG = `precision highp float;varying vec2 uv_;varying vec3 n_,w_;varying vec4 m_;varying float blur_;uniform sampler2D glyphs;
void main(){float a=textureLod(glyphs,uv_,blur_).r;if(a<.02)discard;vec3 v=normalize(cameraPosition-w_);float f=abs(dot(v,normalize(n_)));vec3 film=.5+.5*cos(6.28318*(vec3(0.,.33,.67)+m_.y*.62+(1.-f)*.55+.08));
 film=mix(film,vec3(.86,.93,1.),m_.w);float sharp=mix(1.,.42,min(1.,blur_/4.));gl_FragColor=vec4(film*m_.z*(.55+.75*f)*sharp*a,1.);}`;
const STONE_V = `varying vec3 w_;varying vec3 n_;void main(){w_=(modelMatrix*vec4(position,1.)).xyz;n_=mat3(modelMatrix)*normal;gl_Position=projectionMatrix*viewMatrix*vec4(w_,1.);}`;
// Vidrio volcánico: casi no tiene color propio, solo refleja tres luces de estudio según Fresnel.
const STONE_F = `precision highp float;varying vec3 w_;varying vec3 n_;uniform float glass,facet,time;
float h(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}float n3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);float a=0.;for(int k=0;k<8;k++){vec3 o=vec3(k&1,(k>>1)&1,k>>2);vec3 w=mix(1.-f,f,o);a+=h(i+o)*w.x*w.y*w.z;}return a;}
vec3 sky(vec3 d){float a=smoothstep(.72,.99,dot(d,normalize(vec3(.55,.5,.66)))),b=smoothstep(.86,.995,dot(d,normalize(vec3(-.9,.12,.3)))),c=smoothstep(.35,1.,d.y)*.35;float strip=smoothstep(.06,.0,abs(d.x*.8+d.y*.25-.22))*smoothstep(-.1,.5,d.z);return vec3(1.,.97,.93)*a*3.4+vec3(.35,.55,1.)*b*4.2+vec3(.5,.6,.9)*c*2.+vec3(.8,.9,1.)*strip*1.6+vec3(.03,.036,.075);}
void main(){vec3 n=facet>.5?normalize(cross(dFdx(w_),dFdy(w_))):normalize(n_),v=normalize(cameraPosition-w_);if(dot(n,v)<0.)n=-n;
 vec3 q=w_*7.;n=normalize(n+(vec3(n3(q),n3(q+9.),n3(q+21.))-.5)*(facet>.5?.16:.015));if(facet>.5)n=normalize(n+.05*sin(length(w_-vec3(1.2,.8,.9))*70.)*vec3(.6,.4,.5));
 float f=.075+.925*pow(1.-max(dot(n,v),0.),5.);vec3 r=reflect(-v,n);vec3 c=sky(r)*f;float edge=pow(1.-max(dot(n,v),0.),3.);c+=vec3(.05,.03,.09)*edge;gl_FragColor=vec4(c,glass);}`;

function atlas() {
  const c = document.createElement('canvas'); c.width = 12 * 64; c.height = 128; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#fff'; g.font = '600 104px "JetBrains Mono", ui-monospace, monospace'; g.textAlign = 'center'; g.textBaseline = 'middle'; [...GLYPHS].forEach((d, i) => g.fillText(d, i * 64 + 32, 70));
  const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; return t;
}
/** Bloque con las aristas saltadas: planos que cortan los bordes, como lascas. */
function chipped(w: number, h: number, d: number, bites: number) {
  const g = new THREE.BoxGeometry(w, h, d, 12, 16, 12), p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), points = new Map<string, THREE.Vector3>(), cuts: [THREE.Vector3, number][] = []; let s = 5; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < bites; i++) { const e = Math.floor(r() * 3), a = r() < .5 ? -1 : 1, b = r() < .5 ? -1 : 1, k = r() * 2 - 1, corner = new THREE.Vector3(...(e === 0 ? [k, a, b] : e === 1 ? [a, k, b] : [a, b, k]) as [number, number, number]).multiply(new THREE.Vector3(w / 2, h / 2, d / 2)), n = new THREE.Vector3(...(e === 0 ? [(r() - .5) * .9, a, b] : e === 1 ? [a, (r() - .5) * .9, b] : [a, b, (r() - .5) * .9]) as [number, number, number]).add(new THREE.Vector3(r() - .5, r() - .5, r() - .5).multiplyScalar(.8)).normalize(); cuts.push([n, corner.dot(n) - .012 - .085 * r() ** 2.4]); }
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); for (const [n, k] of cuts) { const over = v.dot(n) - k; if (over > 0 && over < .4) v.addScaledVector(n, -over); } points.set([v.x, v.y, v.z].map(q => q.toFixed(4)).join(), v.clone()); } g.dispose(); return new ConvexGeometry([...points.values()]);
}

export default function DigitBlock({ kind }: { kind: Block }) {
  const host = useRef<HTMLDivElement>(null), [say, setSay] = useState('Trayendo las medidas…'), [now, setNow] = useState('');
  useEffect(() => {
    const el = host.current!, still = window.matchMedia('(prefers-reduced-motion: reduce)').matches; let gone = false, frame = 0, renderer: THREE.WebGLRenderer; try { renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); } catch { setSay('Este equipo no puede dibujar la obra.'); return; }
    renderer.setClearColor('#04050c'); renderer.toneMapping = THREE.NoToneMapping; el.append(renderer.domElement); const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(26, 1, .1, 30), group = new THREE.Group(); scene.add(group); const uniforms = { glyphs: { value: atlas() }, focus: { value: 5 }, lens: { value: 26 } }, ink = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const quad = new THREE.PlaneGeometry(1, 1), geo = new THREE.InstancedBufferGeometry(); geo.index = quad.index; geo.setAttribute('position', quad.attributes.position); geo.setAttribute('uv', quad.attributes.uv);
    const buffers = (n: number) => { const make = (k: number) => new THREE.InstancedBufferAttribute(new Float32Array(n * k), k).setUsage(THREE.DynamicDrawUsage), a = { at: make(3), right: make(3), up: make(3), mark: make(4) }; Object.entries(a).forEach(([k, v]) => geo.setAttribute(k, v)); return a; };
    const stone = (facet: number, glass: number) => new THREE.ShaderMaterial({ vertexShader: STONE_V, fragmentShader: STONE_F, uniforms: { glass: { value: glass }, facet: { value: facet }, time: { value: 0 } }, transparent: glass < 1, depthWrite: glass === 1, blending: glass < 1 ? THREE.AdditiveBlending : THREE.NormalBlending });
    const pose = { az: kind === 'columna' ? .62 : .5, el: .16, far: kind === 'columna' ? 8.6 : 7.6, auto: !still }; let step: (ms: number) => void = () => {};
    const size = () => { const w = el.clientWidth || 2, h = el.clientHeight || 2; renderer.setPixelRatio(Math.min(2, devicePixelRatio)); renderer.setSize(w, h); camera.aspect = w / h; if (w > 900) camera.setViewOffset(w, h, -w * .13, h * .03, w, h); else camera.clearViewOffset(); camera.updateProjectionMatrix(); }; size(); const seen = new ResizeObserver(size); seen.observe(el);

    const column = async () => {
      const d = await fetch(DATA + 'argo_columns.json').then(r => r.json()) as Argo; if (gone) return; const W = 1.62, H = 2.7, D = 1.02, faces: [number, THREE.Vector3, THREE.Vector3, number][] = [[20, new THREE.Vector3(0, 0, D / 2), new THREE.Vector3(1, 0, 0), W], [12, new THREE.Vector3(W / 2, 0, 0), new THREE.Vector3(0, 0, -1), D], [20, new THREE.Vector3(0, 0, -D / 2), new THREE.Vector3(-1, 0, 0), W], [12, new THREE.Vector3(-W / 2, 0, 0), new THREE.Vector3(0, 0, 1), D]];
      const cells: number[][] = []; let from = 0; const temps = d.columns.flatMap(c => c.levels.flatMap(l => l ? [l[1]] : [])), lo = Math.min(...temps), hi = Math.max(...temps), rows = d.columns[0].levels.length * 2;
      for (const [n, mid, right, wide] of faces) { const out = mid.clone().normalize(); d.columns.slice(from, from + n).forEach((c, i) => c.levels.forEach((l, j) => { if (!l) return; for (const [k, text, tint, white] of [[0, l[1].toFixed(2), (l[1] - lo) / (hi - lo), 0], [1, l[2].toFixed(2), (l[1] - lo) / (hi - lo), .55]] as [number, string, number, number][]) for (let layer = 0; layer < 3; layer++) { const cw = wide / n / 5.6, y = H / 2 - .06 - (j * 2 + k + .5) / rows * (H - .12); [...text.padStart(5)].forEach((ch, q) => { const g = GLYPHS.indexOf(ch); if (g < 0) return; const p = mid.clone().addScaledVector(out, .004 - layer * .085).addScaledVector(right, (i + .5) / n * wide - wide / 2 + (q - 2) * cw); p.y = y; cells.push([p.x, p.y, p.z, right.x * cw, 0, right.z * cw, 0, cw * 1.9, 0, g, tint, (k ? .5 : 1.15) * [1, .3, .13][layer], white, layer]); }); } })); from += n; }
      const a = buffers(cells.length), base = new Float32Array(cells.length); cells.forEach((c, i) => { a.at.setXYZ(i, c[0], c[1], c[2]); a.right.setXYZ(i, c[3], c[4], c[5]); a.up.setXYZ(i, c[6], c[7], c[8]); a.mark.setXYZW(i, c[9], c[10], c[11], c[12]); base[i] = c[11]; }); geo.instanceCount = cells.length;
      const core = new THREE.Mesh(new THREE.BoxGeometry(W - .5, H - .1, D - .5), stone(0, 1)); core.renderOrder = 0; const digits = new THREE.Mesh(geo, ink); digits.frustumCulled = false; digits.renderOrder = 1; const skin = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), stone(0, .9)); skin.renderOrder = 2; group.add(core, digits, skin);
      setSay(`${cells.length / 3 | 0} cifras medidas. ${d.source}, doi 10.17882/42182.`); let t = 0;
      // Una onda baja por la columna como baja una boya: ilumina la profundidad que va midiendo.
      step = ms => { t += ms / 9000; const y = H / 2 - (t % 1.15) * H, m = a.mark.array as Float32Array; for (let i = 0; i < cells.length; i++) { const q = (cells[i][1] - y) / .1; m[i * 4 + 2] = base[i] * (1 + 2.4 * Math.exp(-q * q)); } a.mark.needsUpdate = true; const k = Math.min(35, Math.floor((t % 1.15) * 36)), c = d.columns[Math.floor(t) % d.columns.length], l = c.levels[k]; if (l) setNow(`${l[0].toFixed(0)} m · ${l[1].toFixed(2)} °C · sal ${l[2].toFixed(2)}`); };
      step(0);
    };

    const rain = async () => {
      const d = await fetch(DATA + 'sea_ice_daily.json').then(r => r.json()) as Ice; if (gone) return; const W = 1.5, H = 2.2, D = 1.1, N = 9000, floor = -H / 2 - .02, days = Object.entries(d.years).flatMap(([y, l]) => l.map(([m, v]) => [y, m, v] as [string, number, number])), top = Math.max(...days.map(q => q[2])), low = Math.min(...days.map(q => q[2]));
      const block = new THREE.Mesh(chipped(W, H, D, 90), stone(1, 1)); block.renderOrder = 0; const ground = new THREE.Mesh(new THREE.PlaneGeometry(14, 14).rotateX(-Math.PI / 2).translate(0, floor - .01, 0), stone(0, .6)); group.add(block, ground);
      const a = buffers(N); geo.instanceCount = N; const digits = new THREE.Mesh(geo, ink); digits.frustumCulled = false; digits.renderOrder = 1; group.add(digits);
      // Estado de cada cifra: lugar, velocidad, cara por la que baja (-1 en el aire), giro y vida.
      const p = new Float32Array(N * 3), v = new Float32Array(N * 3), face = new Int8Array(N).fill(-2), turn = new Float32Array(N), spin = new Float32Array(N), life = new Float32Array(N), glyph = new Uint8Array(N), tint = new Float32Array(N); let next = 0, day = 0, seed = 11, clock = 0; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647, CH = .034, SCALE = .22; // 1 m de caída se dibuja como 0,22
      const drop = () => { const [y, m, value] = days[day]; day = (day + 1) % days.length; if (day % 6 === 0) setNow(`${y}-${String(Math.floor(m / 100)).padStart(2, '0')}-${String(m % 100).padStart(2, '0')} · ${value.toLocaleString('es-CO', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} millones de km²`);
        const f = Math.floor(r() * 4), wide = f % 2 ? D : W, s = (r() - .5) * (wide - .3), back = r() * .5; [...value.toFixed(2).padStart(5)].forEach((ch, q) => { const g = GLYPHS.indexOf(ch); if (g < 0) return; const i = next; next = (next + 1) % N; const along = s + (q - 2) * CH, depth = (f % 2 ? W : D) / 2 + .006, [x, z] = f === 0 ? [along, depth] : f === 1 ? [depth, -along] : f === 2 ? [-along, -depth] : [-depth, along]; p[i * 3] = x; p[i * 3 + 1] = H / 2 - .03 + back * .02; p[i * 3 + 2] = z; v[i * 3] = v[i * 3 + 2] = 0; v[i * 3 + 1] = -.2 - .5 * r(); face[i] = f; turn[i] = spin[i] = 0; life[i] = 1; glyph[i] = g; tint[i] = (value - low) / (top - low); }); };
      const tick = () => { clock += DT; if (clock > .018) { clock = 0; drop(); drop(); }
        for (let i = 0; i < N; i++) { const f = face[i]; if (f === -2) continue; const k = i * 3; 
          if (f >= 0) { const s = v[k + 1], film = 1.15 + .5 * Math.sin(p[k] * 31 + p[k + 2] * 23); v[k + 1] += (-G - film * s * Math.abs(s)) * DT; p[k + 1] += v[k + 1] * SCALE * DT; // resbala por la cara: peso contra roce cuadrático
            if (p[k + 1] < floor + .02) { face[i] = -1; const out = [[0, 1], [1, 0], [0, -1], [-1, 0]][f], hit = -v[k + 1]; v[k] = out[0] * hit * (.25 + .5 * r()) + (r() - .5) * 1.4; v[k + 2] = out[1] * hit * (.25 + .5 * r()) + (r() - .5) * 1.4; v[k + 1] = hit * (.35 + .75 * r()); spin[i] = (r() - .5) * 22; } }
          else { const q = Math.hypot(v[k], v[k + 1], v[k + 2]), drag = 1 / (1 + .05 * q * DT); v[k] *= drag; v[k + 2] *= drag; v[k + 1] = (v[k + 1] - G * DT) * drag; p[k] += v[k] * SCALE * DT; p[k + 1] += v[k + 1] * SCALE * DT; p[k + 2] += v[k + 2] * SCALE * DT; turn[i] += spin[i] * DT; life[i] -= DT * .3; if (p[k + 1] < floor + .012) { p[k + 1] = floor + .012; v[k + 1] = Math.abs(v[k + 1]) * .36; v[k] *= .7; v[k + 2] *= .7; spin[i] *= .5; } if (life[i] <= 0) face[i] = -2; } } };
      const write = () => { const at = a.at.array as Float32Array, R = a.right.array as Float32Array, U = a.up.array as Float32Array, M = a.mark.array as Float32Array; for (let i = 0; i < N; i++) { const k = i * 3, f = face[i]; if (f === -2) { M[i * 4 + 2] = 0; at[k + 1] = -99; continue; } at[k] = p[k]; at[k + 1] = p[k + 1]; at[k + 2] = p[k + 2]; if (f >= 0) { const c = [1, 0, -1, 0][f], s = [0, -1, 0, 1][f]; R[k] = c * CH; R[k + 1] = 0; R[k + 2] = s * CH; U[k] = 0; U[k + 1] = CH * 1.7; U[k + 2] = 0; } else { const c = Math.cos(turn[i]), s = Math.sin(turn[i]), e = Math.cos(turn[i] * .7 + i), o = Math.sin(turn[i] * .7 + i); R[k] = c * e * CH; R[k + 1] = s * CH; R[k + 2] = c * o * CH; U[k] = -s * e * CH * 1.7; U[k + 1] = c * CH * 1.7; U[k + 2] = -s * o * CH * 1.7; } M[i * 4] = glyph[i]; M[i * 4 + 1] = tint[i]; M[i * 4 + 2] = f >= 0 ? 1.25 : 1.1 * Math.min(1, life[i] * 1.6); M[i * 4 + 3] = .12; } for (const q of Object.values(a)) q.needsUpdate = true; };
      for (let i = 0; i < 360; i++) tick(); write(); let debt = 0; step = ms => { debt = Math.min(.05, debt + ms / 1000 * .8); while (debt > DT) { tick(); debt -= DT; } write(); }; setSay(`${days.length.toLocaleString('es-CO')} días, uno por uno. ${d.source}.`);
    };
    (kind === 'columna' ? column() : rain()).catch(() => { if (!gone) setSay('No se pudieron traer los datos.'); });

    let last = performance.now(); const draw = (t: number) => { frame = requestAnimationFrame(draw); const ms = Math.min(60, t - last); last = t; if (document.hidden) return; if (pose.auto) pose.az += ms * .00011; if (!still) step(ms); const r = pose.far * Math.max(1, .95 / camera.aspect); camera.position.set(r * Math.cos(pose.el) * Math.sin(pose.az), r * Math.sin(pose.el), r * Math.cos(pose.el) * Math.cos(pose.az)); camera.lookAt(0, kind === 'columna' ? 0 : -.1, 0); uniforms.focus.value = r - .75; renderer.render(scene, camera); }; frame = requestAnimationFrame(draw);
    let grab: [number, number] | null = null; const c = renderer.domElement, down = (e: PointerEvent) => { grab = [e.clientX, e.clientY]; pose.auto = false; c.setPointerCapture(e.pointerId); }, move = (e: PointerEvent) => { if (!grab) return; pose.az -= (e.clientX - grab[0]) * .006; pose.el = Math.max(-.05, Math.min(1.1, pose.el + (e.clientY - grab[1]) * .004)); grab = [e.clientX, e.clientY]; }, up = () => { grab = null; }, wheel = (e: WheelEvent) => { e.preventDefault(); pose.far = Math.max(1.9, Math.min(10, pose.far * Math.exp(e.deltaY * .0009))); };
    c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move); c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up); c.addEventListener('wheel', wheel, { passive: false });
    return () => { gone = true; cancelAnimationFrame(frame); seen.disconnect(); scene.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); } }); uniforms.glyphs.value.dispose(); renderer.dispose(); c.remove(); };
  }, [kind]);
  return <div className="digits" ref={host} role="img" aria-label={kind === 'columna' ? 'Bloque de cifras: temperatura y salinidad del océano Austral' : 'Bloque de obsidiana con cifras de hielo marino que caen'}><output>{now}</output><small>{say}</small></div>;
}
