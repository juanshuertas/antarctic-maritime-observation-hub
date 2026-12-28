// SPDX-License-Identifier: AGPL-3.0-or-later
// Visor de escenas 4D de cámaras fijas (formato olea4d/1): un gaussiano por píxel, colocado con el
// relieve estimado de cada foto. Mismas ecuaciones que services/backend/app/ocean/camera_4d.py.
// La cuarta dimensión son las fotos con su hora; entre dos fotos se funde, no se inventa movimiento.
import * as THREE from 'three';

export interface Seen { label: string; score: number; box_rel: [number, number, number, number] }
export interface Shot { t: string; sha256: string; image: string; depth: string; objects?: Seen[]; vocabulary?: number }
export interface Scene4D {
  format: 'olea4d/1'; key: string; name: string; operator?: string; lat?: number; lon?: number; page?: string; credit: string; licence: string;
  fov_deg: number; far: number; depth_model: string; relief: string; note: string; frames: Shot[];
}

/** Comprueba un archivo ajeno antes de usarlo: solo imágenes incrustadas o del mismo directorio publicado. */
export function readScene(value: unknown, base: string | null): Scene4D {
  const s = value as Scene4D, text = (v: unknown, n = 400) => typeof v === 'string' && v.length <= n;
  if (s?.format !== 'olea4d/1' || !text(s.name) || !text(s.credit) || !Array.isArray(s.frames) || !s.frames.length || s.frames.length > 400) throw new Error('formato');
  if (!(s.fov_deg > 5 && s.fov_deg < 120 && s.far > 1 && s.far < 1000)) throw new Error('formato');
  const picture = (v: string) => {
    if (/^data:image\/(webp|png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v)) return v;
    if (base && /^[\w.-]+\.webp$/.test(v)) return base + v;
    throw new Error('imagen');
  };
  const page = text(s.page) && /^https:\/\//.test(s.page!) ? s.page : undefined;
  return { ...s, page, frames: s.frames.map(f => { if (!text(f.t, 40) || Number.isNaN(Date.parse(f.t))) throw new Error('hora'); return { t: f.t, sha256: String(f.sha256), image: picture(f.image), depth: picture(f.depth), ...(Number.isInteger(f.vocabulary) ? { vocabulary: f.vocabulary } : {}), ...(Array.isArray(f.objects) ? { objects: f.objects.filter(o => text(o?.label, 40) && Array.isArray(o.box_rel) && o.box_rel.length === 4 && o.box_rel.every(v => v >= 0 && v <= 1)).slice(0, 300) } : {}) }; }) };
}

const VERTEX = `
uniform sampler2D depthA, depthB; uniform float mixAB, tangent, far; uniform vec2 grid;
in vec2 cell; out vec2 corner; out vec2 at;
out float edge;
float z(vec2 p) { vec2 d2 = mix(texture(depthA, p).rg, texture(depthB, p).rg, mixAB); edge = d2.g; float d = d2.r; return 1. / (d * (1. - 1. / far) + 1. / far); }
void main() {
  vec2 uv = (cell + .5) / grid; float depth = z(uv);
  vec3 center = vec3((uv.x - .5) * 2. * tangent * grid.x / grid.y, (uv.y - .5) * 2. * tangent, -1.) * depth;
  float radius = depth * 2. * tangent / grid.y * (.65 + .5 * edge);
  vec4 view = modelViewMatrix * vec4(center, 1.); view.xy += position.xy * radius * 2.6;
  corner = position.xy * 2.6; at = uv; gl_Position = projectionMatrix * view;
}`;
const FRAGMENT = `
precision highp float; uniform sampler2D colorA, colorB; uniform float mixAB; in vec2 corner; in vec2 at; out vec4 color;
void main() { float a = .97 * exp(-.5 * dot(corner, corner)); if (a < .02) discard; color = vec4(mix(texture(colorA, at).rgb, texture(colorB, at).rgb, mixAB), a); }`;

export class Camera4D {
  private renderer: THREE.WebGLRenderer; private view: THREE.PerspectiveCamera; private world = new THREE.Scene();
  private material: THREE.ShaderMaterial; private mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private shots: ({ color: THREE.Texture; depth: THREE.Texture; near: Float32Array } | null)[]; private loading = new Set<number>();
  private w: number; private h: number; private pair = ''; private gone = false; private pivot = 3;
  readonly count: number; private canvas: HTMLCanvasElement; readonly scene: Scene4D; private ready: () => void; private broken: () => void;

  constructor(canvas: HTMLCanvasElement, scene: Scene4D, columns: number, ready: () => void, broken: () => void) {
    this.canvas = canvas; this.scene = scene; this.ready = ready; this.broken = broken;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true });
    this.renderer.setClearColor('#050b12'); this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // los colores de la foto pasan sin tocar
    this.w = columns; this.h = Math.round(columns * 9 / 16); this.count = this.w * this.h;
    this.view = new THREE.PerspectiveCamera(scene.fov_deg, 16 / 9, .05, scene.far * 2);
    this.shots = scene.frames.map(() => null);
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('cell', new THREE.InstancedBufferAttribute(new Float32Array(this.count * 2), 2)); g.instanceCount = this.count;
    const tangent = Math.tan(scene.fov_deg * Math.PI / 360);
    this.material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthTest: false, depthWrite: false,
      uniforms: { depthA: { value: null }, depthB: { value: null }, colorA: { value: null }, colorB: { value: null }, mixAB: { value: 0 }, tangent: { value: tangent }, far: { value: scene.far }, grid: { value: new THREE.Vector2(this.w, this.h) } } });
    this.mesh = new THREE.Mesh(g, this.material); this.mesh.frustumCulled = false; this.world.add(this.mesh);
  }

  private async load(i: number) {
    if (this.shots[i] || this.loading.has(i)) return;
    this.loading.add(i);
    try {
      const open = async (url: string) => { const image = new Image(); image.src = url; await image.decode(); return image; };
      const [color, depth] = await Promise.all([open(this.scene.frames[i].image), open(this.scene.frames[i].depth)]);
      if (this.gone) return;
      const small = document.createElement('canvas'); small.width = this.w; small.height = this.h;
      const c = small.getContext('2d', { willReadFrequently: true })!; c.drawImage(depth, 0, 0, this.w, this.h);
      const px = c.getImageData(0, 0, this.w, this.h).data, near = new Float32Array(this.count);
      for (let k = 0; k < this.count; k++) near[k] = px[k * 4] / 255;
      const fixed = this.clean(near), relief = new THREE.DataTexture(fixed.texture, this.w, this.h, THREE.RGFormat, THREE.FloatType); relief.needsUpdate = true;
      const texture = (source: HTMLImageElement) => { const t = new THREE.Texture(source); t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false; t.needsUpdate = true; return t; };
      this.shots[i] = { color: texture(color), depth: relief, near: fixed.near }; this.pair = '';
      this.ready();
    } catch { if (!this.gone) this.broken(); } finally { this.loading.delete(i); }
  }

  /**
   * En un borde el modelo deja profundidades intermedias que no son de nadie: cada celda pasa al lado
   * más próximo, y ahí el gaussiano crece un poco. Lejos de los bordes se suaviza el escalón de 8 bits.
   */
  private clean(near: Float32Array) {
    const { w, h } = this, out = new Float32Array(near.length), texture = new Float32Array(near.length * 2);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let lo = 1, hi = 0, sum = 0, n = 0; const k = y * w + x, d = near[k];
      for (let j = Math.max(0, y - 2); j <= Math.min(h - 1, y + 2); j++) for (let i = Math.max(0, x - 2); i <= Math.min(w - 1, x + 2); i++) { const v = near[j * w + i]; if (v < lo) lo = v; if (v > hi) hi = v; sum += v; n++; }
      const edge = hi - lo > .045 + .08 * d; out[k] = edge ? (d - lo < (hi - lo) * .5 ? lo : hi) : sum / n;
      const o = 2 * ((h - 1 - y) * w + x); texture[o] = out[k]; texture[o + 1] = edge ? 1 : 0;
    }
    return { near: out, texture };
  }

  /** De lejos a cerca. Basta con ordenar por la profundidad de la foto: la vista apenas se aparta de la cámara. */
  private order(a: Float32Array, b: Float32Array, m: number) {
    const bins = new Uint32Array(1025), key = new Uint16Array(this.count);
    for (let k = 0; k < this.count; k++) { key[k] = Math.round((a[k] * (1 - m) + b[k] * m) * 1023); bins[key[k] + 1]++; }
    for (let k = 1; k < bins.length; k++) bins[k] += bins[k - 1];
    const cell = this.mesh.geometry.getAttribute('cell') as THREE.InstancedBufferAttribute, out = cell.array as Float32Array;
    for (let k = 0; k < this.count; k++) { const o = bins[key[k]]++ * 2; out[o] = k % this.w; out[o + 1] = this.h - 1 - Math.floor(k / this.w); }
    cell.needsUpdate = true;
    const sorted = Float32Array.from(a).sort(), d = sorted[Math.floor(sorted.length * .6)]; this.pivot = Math.min(8, 1 / (d * (1 - 1 / this.scene.far) + 1 / this.scene.far));
  }

  /** `at`: posición en la serie (0 = primera foto). `yaw`, `pitch` en grados; `push` de 0 a 1 acerca. */
  draw(at: number, yaw: number, pitch: number, push: number): boolean {
    const last = this.scene.frames.length - 1, i = Math.max(0, Math.min(last, Math.floor(at))), j = Math.min(last, i + 1);
    void this.load(i); void this.load(j); if (i > 0) void this.load(i - 1);
    const a = this.shots[i], b = this.shots[j]; if (!a) return false;
    // La foto manda: el fundido ocupa solo el último tercio del intervalo.
    const f = b ? Math.max(0, Math.min(1, (at - i - .66) / .34)) : 0, m = f * f * (3 - 2 * f), next = b ?? a, key = `${i}|${Math.round(m * 6)}|${!!b}`;
    if (key !== this.pair) { this.pair = key; this.order(a.near, next.near, m); }
    const u = this.material.uniforms; u.depthA.value = a.depth; u.depthB.value = next.depth; u.colorA.value = a.color; u.colorB.value = next.color; u.mixAB.value = m;
    const { clientWidth: w, clientHeight: h } = this.canvas, dpr = Math.min(1.5, window.devicePixelRatio || 1);
    if (this.canvas.width !== Math.round(w * dpr) || this.canvas.height !== Math.round(h * dpr)) { this.renderer.setPixelRatio(dpr); this.renderer.setSize(w, h, false); }
    // Un poco más cerrado que la cámara, para que el borde vacío no se vea al girar.
    this.view.aspect = w / h; const wide = this.view.aspect > 16 / 9; this.view.fov = 2 * Math.atan(Math.tan(this.scene.fov_deg * Math.PI / 360) * .88 * (wide ? 16 / 9 / this.view.aspect : 1)) * 180 / Math.PI; this.view.updateProjectionMatrix();
    const y = yaw * Math.PI / 180, p = pitch * Math.PI / 180, r = this.pivot;
    this.view.position.set(r * Math.sin(y) * Math.cos(p), r * Math.sin(p), r * Math.cos(y) * Math.cos(p) - r - push * Math.min(.9, r * .3)); this.view.lookAt(0, 0, -r - push);
    this.renderer.render(this.world, this.view); return true;
  }

  dispose() { this.gone = true; for (const s of this.shots) { s?.color.dispose(); s?.depth.dispose(); } this.mesh.geometry.dispose(); this.material.dispose(); this.renderer.dispose(); }
}
