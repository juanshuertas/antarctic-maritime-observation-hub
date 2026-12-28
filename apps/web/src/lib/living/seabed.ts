// SPDX-License-Identifier: AGPL-3.0-or-later
// Fondo marino recorrible: fotos reales con posición, cada una levantada a miles de manchas con el
// relieve que estima un modelo. Las fotos van en el orden y rumbo del recorrido.
import * as THREE from 'three';

export interface SeaShot { image: string; relief: string; t: string; lat: number; lon: number; depth_m: number; along_m: number }
export interface SeaSite { id: string; name: string; note: string; citation: string; url: string; licence: string; shots: SeaShot[] }
const STEP = 1.86, W = 3, H = 2, WIDE = typeof window !== 'undefined' && window.innerWidth > 900, NX = WIDE ? 450 : 330, NY = WIDE ? 300 : 220;
const VERTEX = `uniform sampler2D relief; uniform vec2 grid; uniform float lift, size; uniform vec3 lamp; in vec2 cell; out vec2 at; out float glow; out vec2 corner;
float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
void main() { vec2 uv = (cell + .5) / grid; float z = texture(relief, uv).r; vec3 p = vec3((uv.x - .5) * ${W.toFixed(1)}, (z - .5) * lift, (.5 - uv.y) * ${H.toFixed(1)});
  float edge = min(min(uv.x, 1. - uv.x) * 1.5, min(uv.y, 1. - uv.y)), keep = step(hash(cell), smoothstep(0., .09, edge)); vec4 world = modelMatrix * vec4(p, 1.), view = viewMatrix * world;
  view.xy += position.xy * size * keep; corner = position.xy * 2.; at = uv; float d = distance(world.xz, lamp.xz); glow = exp(-d * d / (2. * lamp.y * lamp.y)); gl_Position = projectionMatrix * view; }`;
const FRAGMENT = `precision highp float; uniform sampler2D photo; in vec2 at; in float glow; in vec2 corner; out vec4 color;
void main() { if (dot(corner, corner) > 1.) discard; vec3 c = texture(photo, at).rgb; color = vec4(c * (.05 + 1.12 * glow) + vec3(.0, .012, .05) * (1. - glow), 1.); }`;

export class Seabed {
  private gl: THREE.WebGLRenderer; private scene = new THREE.Scene(); private camera = new THREE.PerspectiveCamera(46, 1, .05, 60); private tiles = new Map<number, THREE.Mesh>(); private shape: THREE.InstancedBufferGeometry; private loader = new THREE.TextureLoader(); private places: { x: number; z: number; turn: number }[]; private gone = false;
  private canvas: HTMLCanvasElement; readonly site: SeaSite; private base: string; private near: number; private onReady: () => void;
  constructor(canvas: HTMLCanvasElement, site: SeaSite, base: string, near: number, onReady: () => void) {
    this.canvas = canvas; this.site = site; this.base = base; this.near = near; this.onReady = onReady;
    this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); this.gl.setPixelRatio(Math.min(devicePixelRatio, 1.6)); this.gl.outputColorSpace = THREE.LinearSRGBColorSpace; this.scene.background = new THREE.Color(0, .003, .02);
    const g = this.shape = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1), cells = new Float32Array(NX * NY * 2); g.index = quad.index; g.setAttribute('position', quad.getAttribute('position')); for (let j = 0, k = 0; j < NY; j++) for (let i = 0; i < NX; i++) { cells[k++] = i; cells[k++] = j; } g.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 2)); g.instanceCount = NX * NY;
    // El rumbo sale de las posiciones; la distancia entre fotos se acorta para poder verlas juntas.
    let x = 0, z = 0; const s = site.shots, head = (i: number) => { let a = i, b = i; while (b < s.length - 1 && s[b].along_m - s[a].along_m < 30) b++; while (a > 0 && s[b].along_m - s[a].along_m < 30) a--; return Math.atan2((s[b].lon - s[a].lon) * Math.cos(s[a].lat * Math.PI / 180), s[b].lat - s[a].lat) || 0; }, start = head(0);
    this.places = s.map((_, i) => { const turn = head(i) - start; if (i) { x += Math.sin(turn) * STEP; z -= Math.cos(turn) * STEP; } return { x, z, turn }; });
  }
  get length() { return this.places.length - 1; }
  private tile(i: number) {
    if (this.tiles.has(i)) return; const s = this.site.shots[i], p = this.places[i], pick = (u: string, ok?: () => void) => { const t = this.loader.load(this.base + u, ok); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; };
    const m = new THREE.Mesh(this.shape, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: { photo: { value: pick(s.image, () => { if (!this.gone) { m.visible = true; this.onReady(); } }) }, relief: { value: pick(s.relief) }, grid: { value: new THREE.Vector2(NX, NY) }, lift: { value: .34 }, size: { value: W / NX * 1.55 }, lamp: { value: new THREE.Vector3() } } }));
    m.visible = false; m.frustumCulled = false; m.position.set(p.x, i % 2 * .002, p.z); m.rotation.y = -p.turn; this.scene.add(m); this.tiles.set(i, m);
  }
  draw(at: number, yaw: number, pitch: number, far: number) {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h) return; const r = this.gl.getPixelRatio(); if (this.canvas.width !== Math.floor(w * r) || this.canvas.height !== Math.floor(h * r)) { this.gl.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); }
    const i = Math.max(0, Math.min(this.length, at)), a = Math.floor(i), b = Math.min(this.length, a + 1), k = i - a, p = this.places[a], q = this.places[b], x = p.x + (q.x - p.x) * k, z = p.z + (q.z - p.z) * k, turn = p.turn + (q.turn - p.turn) * k;
    for (let n = a - 2; n <= a + this.near; n++) if (n >= 0 && n <= this.length) this.tile(n);
    for (const [n, m] of this.tiles) if (n < a - 4 || n > a + this.near + 2) { const u = (m.material as THREE.ShaderMaterial).uniforms; u.photo.value.dispose(); u.relief.value.dispose(); (m.material as THREE.ShaderMaterial).dispose(); this.scene.remove(m); this.tiles.delete(n); } else (m.material as THREE.ShaderMaterial).uniforms.lamp.value.set(x + Math.sin(turn) * .5, 1.5 + far * .34, z - Math.cos(turn) * .5);
    const d = turn + yaw, c = Math.cos(pitch) * far; this.camera.position.set(x - Math.sin(d) * c, Math.sin(pitch) * far, z + Math.cos(d) * c); this.camera.lookAt(x + Math.sin(d) * .35, 0, z - Math.cos(d) * .35); this.gl.render(this.scene, this.camera);
  }
  dispose() { this.gone = true; for (const m of this.tiles.values()) { const u = (m.material as THREE.ShaderMaterial).uniforms; u.photo.value.dispose(); u.relief.value.dispose(); (m.material as THREE.Material).dispose(); } this.shape.dispose(); this.gl.dispose(); }
}
