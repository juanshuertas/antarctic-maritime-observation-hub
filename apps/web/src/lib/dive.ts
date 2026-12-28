// SPDX-License-Identifier: AGPL-3.0-or-later
// Bajo el hielo: animales hechos de puntos de luz. Cada cuerpo se arma con su silueta (largo, ancho y aletas) y nada solo.
import * as THREE from 'three';

type V = [number, number, number];
const rgb = (h: string): V => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255) as V, mix = (a: V, b: V, t: number): V => a.map((v, i) => v + (b[i] - v) * t) as V, R = Math.random, clamp = (v: number) => Math.max(0, Math.min(1, v));
/** Interpola una silueta dada como pares [posición de la cabeza a la cola, valor]. */
const curve = (pts: [number, number][]) => (u: number) => { let i = 1; while (i < pts.length - 1 && u > pts[i][0]) i++; const [a, va] = pts[i - 1], [b, vb] = pts[i], t = clamp((u - a) / (b - a)), s = t * t * (3 - 2 * t); return va + (vb - va) * s; };

/** Nube: posición, normal, color y cómo se mueve cada punto (u a lo largo del cuerpo, aleteo de las aletas). */
export class Cloud {
  p: number[] = []; n: number[] = []; c: number[] = []; k: number[] = [];
  add(p: V, n: V, c: V, light: number, u = 0, flap = 0, big = 1) { this.p.push(...p); this.n.push(...n); this.c.push(c[0], c[1], c[2], light); this.k.push(u, flap, R(), big); }
  /** Cuerpo de revolución aplastado. */
  body(count: number, len: number, w: (u: number) => number, h: (u: number) => number, paint: (u: number, up: number, a: number) => [V, number], arch: (u: number) => number = () => 0) {
    for (let i = 0; i < count; i++) { const u = R() ** .92, a = R() * 6.2832, y = Math.cos(a), z = Math.sin(a), ww = w(u) * len, hh = h(u) * len, [c, l] = paint(u, y, a), e = .01, slope = (w(Math.min(1, u + e)) - w(Math.max(0, u - e))) / (2 * e), m = Math.hypot(1, slope); this.add([len * (.5 - u), y * hh + arch(u) * len, z * ww], [slope / m, y / m, z / m], c, l, u); }
  }
  /** Aleta: triángulo con filo curvo. */
  fin(count: number, root: V, tip: V, chord: V, c: V, light: number, u: number, flap = 0, taper = .75) {
    for (let i = 0; i < count; i++) { const s = R() ** .8, q = (R() - .5) * (1 - s * taper) * (1 - .25 * s * s), p: V = [root[0] + tip[0] * s + chord[0] * q - Math.abs(tip[0]) * .12 * s * s, root[1] + tip[1] * s + chord[1] * q, root[2] + tip[2] * s + chord[2] * q]; this.add(p, [0, .2, 0], c, light * (Math.abs(q) > (.5 - s * .3) * .86 ? 1.7 : .8), u, flap * s); }
  }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('face', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('tint', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('kind', new THREE.Float32BufferAttribute(this.k, 4)); return g; }
}

const VERTEX = `attribute vec3 face;attribute vec4 tint;attribute vec4 kind;uniform float t,px,glow,far;uniform vec4 swim;varying vec4 c;
void main(){vec3 p=position,n=face;float u=kind.x,w=swim.x*pow(u,1.7)*sin(u*swim.y-t*swim.z);
 if(swim.w>.5)p.y+=w;else p.z+=w;                                     // ballenas y focas ondulan de arriba abajo; los peces, de lado
 p.y+=kind.y*sin(t*swim.z*.8);                                        // aleteo
 vec4 v=modelViewMatrix*vec4(p,1.);vec3 m=normalize(normalMatrix*n),e=normalize(-v.xyz);float d=dot(m,e),solid=length(n)<.5?.8:smoothstep(-.25,.35,d),rim=length(n)<.5?.3:pow(1.-abs(d),2.);
 float fog=exp(-max(0.,-v.z-2.)*far);c=vec4(tint.rgb*(.75+1.1*rim),min(1.,tint.a*1.75)*solid*fog*glow*(.8+.2*sin(t*2.+kind.z*40.)));
 gl_Position=projectionMatrix*v;gl_PointSize=clamp(px*kind.w*(1.+kind.z)*2.6/max(.3,-v.z),1.4,30.);}`;
const FRAGMENT = `varying vec4 c;void main(){float d=length(gl_PointCoord-.5);if(d>.5)discard;gl_FragColor=vec4(c.rgb,c.a*smoothstep(.5,.08,d));}`;
export interface Swim { amp: number; wave: number; speed: number; up: boolean }
export const luminous = (s: Swim = { amp: 0, wave: 0, speed: 1, up: true }) => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, px: { value: 9 }, glow: { value: 1 }, far: { value: .07 }, swim: { value: new THREE.Vector4(s.amp, s.wave, s.speed, s.up ? 1 : 0) } } });

const BLUE = rgb('#3f78ff'), PALE = rgb('#dbe9ff'), ICE = rgb('#8fd8ff'), GOLD = rgb('#ffc766'), ROSE = rgb('#ff8f9c'), VIOLET = rgb('#a98bff'), GREEN = rgb('#58f0c8'), GREY = rgb('#8ea6c8'), WHITE = rgb('#ffffff');

export function whale() {
  const c = new Cloud(), L = 7, w = curve([[0, .012], [.05, .055], [.2, .092], [.36, .105], [.6, .066], [.82, .022], [.96, .01], [1, .006]]), h = curve([[0, .012], [.05, .05], [.2, .085], [.38, .112], [.6, .074], [.82, .032], [.96, .018], [1, .01]]);
  c.body(30000, L, w, h, (u, y, a) => { const belly = clamp(-y * 1.5 - .1) * clamp((.62 - u) * 6), groove = belly * (.5 + .5 * Math.sin(a * 46)); return [mix(BLUE, PALE, clamp(belly + (R() < .05 ? .5 : 0))), .13 + .5 * groove + (u < .16 && R() < .06 ? .8 : 0)]; }, u => -.02 * Math.sin(u * 3));
  for (const s of [1, -1]) { c.fin(2600, [L * .2, -.35, s * .62], [-1.15, -.5, s * 2.05], [.62, 0, 0], mix(PALE, BLUE, .25), .32, .3, .34); c.fin(2400, [-L * .46, 0, s * .05], [-.55, .02, s * 1.32], [.78, 0, 0], mix(BLUE, PALE, .5), .4, .97, 0, .8); }
  c.fin(600, [-L * .14, .52, 0], [-.3, .3, 0], [.62, 0, 0], BLUE, .4, .64); return c;
}
export function seal(tone = GREY, L = 2.6, spots = true, slim = 1) {
  const c = new Cloud(), w = curve([[0, .03], [.07, .058], [.15, .056], [.4, .118 * slim], [.62, .1 * slim], [.86, .035], [1, .014]]), h = curve([[0, .028], [.07, .056], [.15, .055], [.42, .112 * slim], [.62, .092 * slim], [.86, .032], [1, .012]]);
  c.body(9500, L, w, h, (u, y) => [mix(tone, PALE, clamp(-y * .9 + .1)), .16 + (spots && R() < .12 ? .55 : 0) + (u < .1 ? .1 : 0)]);
  for (const s of [1, -1]) { c.fin(700, [L * .2, -.12, s * .2], [-.32, -.2, s * .36], [.24, 0, 0], tone, .35, .3, .09); c.fin(700, [-L * .47, 0, s * .03], [-.42, 0, s * .2], [.08, .16, 0], tone, .4, 1); for (let i = 0; i < 40; i++) c.add([L * .455, .045, s * .095], [0, 0, s], WHITE, .9, .05, 0, 1.6); }
  return c;
}
export function penguin(kind: 'emperor' | 'adelie' = 'emperor') {
  const c = new Cloud(), L = kind === 'emperor' ? 1.5 : 1.1, w = curve([[0, .004], [.08, .012], [.13, .062], [.22, .068], [.3, .07], [.55, .145], [.8, .1], [.95, .03], [1, .01]]);
  c.body(3600, L, w, w, (u, y) => { const front = clamp(-y * 3 + .2), head = u < .27; if (kind === 'emperor' && u > .17 && u < .33 && Math.abs(y) < .75) return [GOLD, .6]; if (u < .09) return [kind === 'emperor' ? ROSE : GREY, .6]; return [head ? BLUE : mix(BLUE, WHITE, front), head ? .22 : .16 + .42 * front]; });
  for (const s of [1, -1]) { c.fin(520, [L * .14, .02, s * .15], [-.24, -.02, s * .42], [.17, 0, 0], mix(BLUE, PALE, .4), .5, .3, .3 * L); c.fin(110, [-L * .47, -.02, s * .06], [-.14, 0, s * .06], [.05, 0, .05], GOLD, .6, 1); }
  return c;
}
export function toothfish(tone = GREY, L = 2.7, light = false) {
  const c = new Cloud(), w = curve([[0, .02], [.1, .07], [.25, .085], [.5, .062], [.8, .026], [1, .008]]), h = curve([[0, .025], [.1, .08], [.25, .105], [.5, .085], [.8, .038], [.93, .024], [1, .03]]);
  c.body(6500, L, w, h, (u, y, a) => [mix(tone, PALE, clamp(-y * .8)), .15 + (Math.abs(y) < .06 ? .55 : 0) + (Math.sin(a * 30) * Math.sin(u * 150) > .75 ? .35 : 0) + (light && y < -.6 && Math.sin(u * 80) > .92 ? 2.5 : 0)]);
  c.fin(900, [-L * .49, 0, 0], [-.36, 0, 0], [0, .34, 0], tone, .5, 1, 0, -.9); c.fin(1500, [-L * .06, L * .085, 0], [-.2, .3, 0], [1.35, 0, 0], tone, .34, .5, 0, .5); c.fin(1000, [-L * .16, -L * .07, 0], [-.15, -.2, 0], [.95, 0, 0], tone, .34, .6, 0, .5);
  for (const s of [1, -1]) { c.fin(800, [L * .22, -.08, s * .2], [-.42, -.1, s * .4], [0, .42, 0], tone, .4, .25, .07, .1); for (let i = 0; i < 60; i++) { const a = R() * 6.3; c.add([L * .4 + .06 * Math.cos(a), .12 + .06 * Math.sin(a), s * .17], [0, 0, s], GOLD, .8, .08, 0, 1.3); } }
  return c;
}
export function squid() {
  const c = new Cloud(), L = 3.6, w = curve([[0, .004], [.1, .05], [.35, .105], [.7, .1], [.82, .07], [.9, .085], [1, .05]]);
  c.body(9000, L, w, w, (u, _y, a) => [mix(ROSE, VIOLET, clamp(.5 + .5 * Math.sin(a * 3 + u * 9))), .14 + (R() < .1 ? .55 : 0)]);
  for (const s of [1, -1]) { c.fin(2200, [L * .36, 0, s * .08], [-.35, 0, s * .82], [1.35, 0, 0], ROSE, .34, .1, .12, .55); for (let i = 0; i < 260; i++) { const a = R() * 6.3, q = .17 * Math.sqrt(R()); c.add([-L * .4 + q * Math.cos(a), q * Math.sin(a), s * .33], [0, 0, s], q > .11 ? GREEN : WHITE, .9, .85, 0, 1.3); } }
  for (let k = 0; k < 10; k++) { const a = k / 10 * 6.2832, long = k % 5 === 0 ? 3.4 : 1.9; for (let i = 0; i < (k % 5 ? 620 : 900); i++) { const s = R(), r = .17 * (1 - .4 * s) + .12 * Math.sin(s * 5 + k), th = .055 * (1 - s * .85) + (long > 3 && s > .9 ? .07 : 0), q = R() * 6.3; c.add([-L * .5 - long * s, r * Math.sin(a) + th * Math.sin(q), r * Math.cos(a) * 1.4 + th * Math.cos(q)], [0, Math.sin(q), Math.cos(q)], mix(ROSE, PALE, s * .5), .25 + (R() < .16 ? .6 : 0), 1 + s * .9); } }
  return c;
}
export function jelly() {
  const c = new Cloud(); for (let i = 0; i < 5200; i++) { const v = R() ** .6, a = R() * 6.2832, r = 1.05 * Math.sin(v * 1.62), y = .62 * Math.cos(v * 1.62), rib = Math.pow(.5 + .5 * Math.cos(a * 16), 6); c.add([r * Math.cos(a), y, r * Math.sin(a)], [Math.sin(v * 1.6) * Math.cos(a), Math.cos(v * 1.6), Math.sin(v * 1.6) * Math.sin(a)], mix(ROSE, GOLD, v * .5), .13 + .5 * rib + (v > .96 ? .5 : 0), 0, .1 * v); }
  for (let k = 0; k < 46; k++) { const a = k / 46 * 6.2832 + R() * .1, L = 2.4 + R() * 2.6, r0 = k % 4 ? .92 : .3; for (let i = 0; i < 170; i++) { const s = R() ** .8; c.add([(r0 - .2 * s) * Math.cos(a) + .13 * Math.sin(s * 9 + k), -s * L, (r0 - .2 * s) * Math.sin(a) + .13 * Math.cos(s * 8 + k * 2)], [0, 0, 0], k % 4 ? ROSE : PALE, .42 * (1 - s * .7), s * 1.4); } }
  return c;
}
/** Enjambre: el mismo animalito muchas veces, cada uno con su rumbo. */
export function swarm(kind: 'krill' | 'silver' | 'lantern', count: number, box: V) {
  const c = new Cloud(); for (let k = 0; k < count; k++) {
    const r = Math.cbrt(R()), a = R() * 6.2832, b = Math.acos(2 * R() - 1), o: V = [box[0] * r * Math.sin(b) * Math.cos(a), box[1] * r * Math.cos(b), box[2] * r * Math.sin(b) * Math.sin(a)], yaw = (R() - .5) * .8, tilt = (R() - .5) * .5, s = .8 + R() * .5, put = (x: number, y: number, z: number, t: V, l: number, u: number, g = 1) => { const X = x * Math.cos(yaw) - z * Math.sin(yaw), Z = x * Math.sin(yaw) + z * Math.cos(yaw); c.add([o[0] + s * (X * Math.cos(tilt) - y * Math.sin(tilt)), o[1] + s * (X * Math.sin(tilt) + y * Math.cos(tilt)), o[2] + s * Z], [0, 0, 0], t, l, u + R() * .02, 0, g); };
    if (kind === 'krill') { for (let i = 0; i < 17; i++) { const u = i / 16; put(.2 - .42 * u, .035 * Math.sin(u * 3.1) - .05 * u * u, 0, mix(ROSE, GOLD, u * .4), .55, u); if (i > 4 && i < 13) put(.2 - .42 * u, -.05 - .02 * R(), 0, ROSE, .3, u, .7); } put(.19, .03, .012, WHITE, 1, 0, 1.3); for (let i = 0; i < 5; i++) put(.22 + .05 * i, .03 + .012 * i, .01, ROSE, .22, 0, .6); if (R() < .3) put(-.02, -.03, 0, ICE, 1, .5, 2.2); }
    else { const L = kind === 'silver' ? .42 : .3; for (let i = 0; i < 16; i++) { const u = i / 15, h = .055 * Math.sin(Math.min(1, u * 1.15) * 3.14) + .006; put(L * (.5 - u), h, 0, kind === 'silver' ? PALE : VIOLET, .5, u); put(L * (.5 - u), -h, 0, kind === 'silver' ? ICE : BLUE, .4, u); if (kind === 'lantern' && i % 3 === 1) put(L * (.5 - u), -h * .7, 0, GREEN, 1.2, u, 2.4); } put(L * .42, .012, 0, WHITE, .9, 0, 1.4); put(-L * .56, .05, 0, PALE, .4, 1); put(-L * .56, -.05, 0, PALE, .4, 1); }
  }
  return c;
}
export function salps() {
  const c = new Cloud(); for (let k = 0; k < 17; k++) { const q = k / 16, o: V = [3.2 - 6.4 * q, .9 * Math.sin(q * 5), .7 * Math.cos(q * 4)]; for (let i = 0; i < 330; i++) { const u = R(), a = R() * 6.2832, r = .2 * Math.sin(Math.min(1, u * 1.05) * 3.1) + .04; c.add([o[0] + .5 * (u - .5), o[1] + r * Math.cos(a), o[2] + r * Math.sin(a)], [0, Math.cos(a), Math.sin(a)], Math.sin(u * 30) > .7 ? WHITE : ICE, Math.sin(u * 30) > .7 ? .5 : .13, q); } for (let i = 0; i < 26; i++) c.add([o[0] - .12 + R() * .06, o[1] - .08 + R() * .06, o[2] + R() * .06], [0, 0, 0], GOLD, .9, q, 0, 1.3); }
  return c;
}
const hash = (x: number, z: number) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); }, noise = (x: number, z: number) => { const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v); return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b; };
/** Techo de hielo visto desde abajo: placas, grietas de luz y crestas que cuelgan. */
export function ceiling() {
  const c = new Cloud(); for (let i = 0; i < 46000; i++) { const x = (R() - .5) * 46, z = 8 - R() * 40, k = noise(x * .3 + 9, z * .3), crack = Math.abs(noise(x * .22, z * .22 + 5) - .5) < .022, hang = Math.max(0, noise(x * .7, z * .7) - .62) * 5.5 + noise(x * 2.4, z * 2.4) * .24; c.add([x, 1.5 - hang * (.6 + k), z], [0, -1, 0], crack ? WHITE : mix(ICE, BLUE, k), crack ? 1.1 : .1 + .22 * k * R(), 0, 0, crack ? 1.6 : 1); } return c;
}
/** Fondo de la plataforma: sedimento, esponjas, estrellas, erizos y anémonas. */
export function seabed() {
  const c = new Cloud(), y = (x: number, z: number) => .7 * noise(x * .35, z * .35) + .12 * noise(x * 2, z * 2); for (let i = 0; i < 42000; i++) { const x = (R() - .5) * 34, z = 5 - R() * 26; c.add([x, y(x, z), z], [0, 1, 0], mix(rgb('#6a5cff'), GREEN, noise(x * .5, z * .5 + 3) * .6), .22 + .5 * R() ** 3, 0); }
  for (let k = 0; k < 26; k++) { const x = (R() - .5) * 22, z = 2 - R() * 14, h = 1.1 + R() * 2.1, y0 = y(x, z), t = k % 3 ? PALE : GOLD; for (let i = 0; i < 900; i++) { const u = R(), a = R() * 6.2832, r = h * (.1 + .24 * Math.sin(u * 2.5)) * (1 + .06 * Math.sin(a * 9)); c.add([x + r * Math.cos(a), y0 + u * h, z + r * Math.sin(a)], [Math.cos(a), .1, Math.sin(a)], t, u > .96 ? 1.3 : .3 + (Math.sin(a * 12) * Math.sin(u * 34) > .5 ? .7 : 0)); } }
  for (let k = 0; k < 34; k++) { const x = (R() - .5) * 18, z = 3 - R() * 10, y0 = y(x, z) + .05, s = .24 + R() * .22, kind = k % 3, t = kind === 0 ? ROSE : kind === 1 ? VIOLET : GOLD; for (let i = 0; i < 260; i++) { const a = R() * 6.2832; if (kind === 0) { const r = s * R() * (.42 + .58 * Math.pow(Math.abs(Math.cos(a * 2.5)), 3)); c.add([x + r * Math.cos(a), y0 + .03, z + r * Math.sin(a)], [0, 1, 0], t, 1.1); } else { const b = R() * 1.5, r = s * (kind === 1 ? .35 + .65 * R() : .8); c.add([x + r * Math.sin(b) * Math.cos(a), y0 + r * Math.cos(b), z + r * Math.sin(b) * Math.sin(a)], [0, 0, 0], t, 1.05 * (1.2 - r / s * .6)); } } }
  return c;
}
/** Nieve marina: lo que cae despacio desde arriba y alimenta el fondo. */
export function snow(count: number) { const c = new Cloud(); for (let i = 0; i < count; i++) c.add([(R() - .5) * 26, (R() - .5) * 18, 5 - R() * 22], [0, 0, 0], R() < .12 ? GREEN : PALE, .1 + .5 * R() ** 4, 0, 0, .6 + R()); return c; }
export const TONES = { BLUE, PALE, ICE, GOLD, ROSE, VIOLET, GREEN, GREY, WHITE };
