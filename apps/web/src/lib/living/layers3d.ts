// SPDX-License-Identifier: AGPL-3.0-or-later
// Las capas del catálogo, dibujadas sobre una superficie con volumen. El globo 3D y la Antártida en 4D usan esto mismo:
// solo cambia cómo se pasa de longitud y latitud a un punto. Color, forma y escala salen del catálogo, como en el plano.
import * as THREE from 'three';
import { fromPolar } from '../polar-smoc-field';
import { glyphSprite, rampColor, scaleOf, type CatalogLayer } from './catalog';
import type { Loaded } from './store';

export type Place = (lon: number, lat: number, out: THREE.Vector3) => THREE.Vector3;
export interface Hit3D { loaded: Loaded; row: number; far: number }
/** Lo que un mapa con volumen no dibuja todavía. Se dice en la fila de la capa, no se calla. */
export const flatOnly = (l: CatalogLayer) => l.how === 'arrow' || l.how === 'tracer';
interface Drawn { loaded: Loaded; group: THREE.Group; pos: Float32Array | null; spot: number; bin: { dispose: () => void }[] }
const textures = new Map<string, THREE.Texture>();
const spriteOf = (l: CatalogLayer, linear: boolean) => { const key = `${l.glyph ?? 'circle'}${l.color}${linear}`; let t = textures.get(key); if (!t) { t = new THREE.CanvasTexture(glyphSprite(l.glyph ?? 'circle', l.color ?? '#ffffff', 9, 2)); t.colorSpace = linear ? THREE.NoColorSpace : THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; textures.set(key, t); } return t; };

/** Mancha suave para los mapas de calor: un cuadrado fingiría una celda que el dato no tiene. */
let soft: THREE.Texture | null = null; const glow = () => { if (!soft) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, q = g.createRadialGradient(32, 32, 0, 32, 32, 32); q.addColorStop(0, '#fff'); q.addColorStop(.45, '#ffffff8c'); q.addColorStop(1, '#fff0'); g.fillStyle = q; g.fillRect(0, 0, 64, 64); soft = new THREE.CanvasTexture(c); } return soft; };

export class Layers3D {
  readonly root = new THREE.Group(); private drawn = new Map<string, Drawn>(); private place: Place; private km: number; private v = new THREE.Vector3(); private linear: boolean; private fov: () => number;
  /** `km`: cuánto mide un kilómetro en esa escena. `fov`: apertura de su cámara, en grados. `linear`: la escena no convierte colores al final. */
  constructor(place: Place, km: number, fov: () => number, linear = false) { this.place = place; this.km = km; this.fov = fov; this.linear = linear; this.root.renderOrder = 3; }
  has(id: string) { return this.drawn.has(id); }
  loadedOf(id: string) { return this.drawn.get(id)?.loaded; }
  ids() { return [...this.drawn.keys()]; }
  add(loaded: Loaded) {
    const l = loaded.layer; this.remove(l.id); const group = new THREE.Group(), bin: Drawn['bin'] = [], color = new THREE.Color(), hue = (r: number, g: number, b: number) => { color.setRGB(r / 255, g / 255, b / 255, this.linear ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace); return color; }; let pos: Float32Array | null = null, spot = 0;
    const field = l.how === 'field' || l.how === 'heat' || l.how === 'dots', keep = <T extends { dispose: () => void }>(x: T) => { bin.push(x); return x; };
    if (loaded.shapes.length) {
      const p: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(); let count = 0;
      for (const s of loaded.shapes) for (const r of s.rings) { let last = false; for (let i = 0; i < r.length; i += 2) { const [lon, lat] = fromPolar(r[i], r[i + 1]), ok = Number.isFinite(lon) && Number.isFinite(lat) && Number.isFinite(this.place(lon, lat, b).x); if (ok && last && count < 400_000) { p.push(a.x, a.y, a.z, b.x, b.y, b.z); count++; } a.copy(b); last = ok; } }
      const g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); const c = new THREE.Color(); c.setStyle(l.color ?? '#ffffff', this.linear ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace);
      group.add(new THREE.LineSegments(g, keep(new THREE.LineBasicMaterial({ color: c, transparent: true, opacity: .85, depthWrite: false }))));
    } else if (loaded.rows.length) {
      const n = loaded.rows.length, tint = new Float32Array(n * 3); pos = new Float32Array(n * 3).fill(NaN);
      loaded.rows.forEach((r, i) => { if (!Number.isFinite(this.place(r.lon, r.lat, this.v).x)) return; const value = l.value ? Number(r.props[l.value]) : NaN; if (field && l.ramp && l.value && !Number.isFinite(value) || l.skip0 && value === 0) return; this.v.toArray(pos!, i * 3); (field && l.ramp && l.value ? hue(...rampColor(l.how === 'heat' ? 'heat' : l.ramp!, scaleOf(l, value))) : field ? color.setStyle(l.color ?? '#ffffff', this.linear ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace) : color.setRGB(1, 1, 1)).toArray(tint, i * 3); });
      // La posición de un registro sin valor queda fuera de la vista: el índice sigue siendo el de su fila.
      const shown = Float32Array.from(pos, v => Number.isNaN(v) ? 1e6 : v), g = keep(new THREE.BufferGeometry()); g.setAttribute('position', new THREE.BufferAttribute(shown, 3)); g.setAttribute('color', new THREE.BufferAttribute(tint, 3));
      const cell = l.cell_km ?? (l.cell_deg ? l.cell_deg[1] * 111 * .72 : 60); spot = field ? 0 : n > 1500 ? 6 : n > 400 ? 9 : 13;
      const m = keep(field ? new THREE.PointsMaterial({ vertexColors: true, ...(l.how === 'heat' ? { map: glow() } : {}), sizeAttenuation: true, size: (l.how === 'dots' ? 14 : l.how === 'heat' ? Math.max(120, cell * 2.6) : cell * 1.12) * this.km / Math.tan(this.fov() * Math.PI / 360), transparent: true, opacity: l.how === 'heat' ? .55 : .72, depthWrite: false }) : new THREE.PointsMaterial({ map: spriteOf(l, this.linear), vertexColors: true, sizeAttenuation: false, size: spot * 1.5, transparent: true, alphaTest: .12, depthWrite: false })), pts = new THREE.Points(g, m); pts.renderOrder = field ? 2 : 4; group.add(pts);
    }
    group.traverse(o => { o.frustumCulled = false; }); this.root.add(group); this.drawn.set(l.id, { loaded, group, pos, spot, bin });
  }
  remove(id: string) { const d = this.drawn.get(id); if (!d) return; this.root.remove(d.group); d.bin.forEach(x => x.dispose()); this.drawn.delete(id); }
  /** El registro más cercano al toque. Los símbolos ganan a los campos. `hidden` descarta lo que está detrás. */
  pick(camera: THREE.Camera, w: number, h: number, x: number, y: number, hidden: (p: THREE.Vector3) => boolean = () => false): Hit3D | null {
    let best: Hit3D | null = null, score = Infinity; for (const d of this.drawn.values()) { if (!d.pos) continue; const reach = d.spot ? 15 : 9, rank = d.spot ? 0 : 20; for (let i = 0; i < d.loaded.rows.length; i++) { this.v.fromArray(d.pos, i * 3); if (Number.isNaN(this.v.x) || hidden(this.v)) continue; this.v.project(camera); if (this.v.z > 1) continue; const q = Math.hypot((this.v.x + 1) / 2 * w - x, (1 - this.v.y) / 2 * h - y); if (q < reach && q + rank < score) { score = q + rank; best = { loaded: d.loaded, row: i, far: q }; } } } return best;
  }
  dispose() { for (const id of [...this.drawn.keys()]) this.remove(id); this.root.removeFromParent(); }
}
