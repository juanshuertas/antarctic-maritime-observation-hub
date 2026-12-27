// SPDX-License-Identifier: AGPL-3.0-or-later
// Superficie del mar por FFT en la GPU (WebGL2), con la arquitectura de 2Retr0/GodotOceanWaves
// (MIT, Ethan Truong; ver THIRD_PARTY_NOTICES.md): espectro TMA direccional, cascadas de escala,
// evolución temporal, IFFT de Stockham, desplazamiento horizontal y espuma por jacobiano.
// Reescrito para WebGL2 a partir de las ecuaciones (Tessendorf 2001, Horvath 2015); no incluye
// código de Godot. La energía del oleaje es la de ocean-wave-spectrum.ts: la altura significativa
// de la malla se comprueba contra la del espectro.
import { directionalSpectrum, dispersionOmega, type SpectrumParams } from './ocean-wave-spectrum';

export interface SeaState extends SpectrumParams { /** Hacia dónde va el oleaje, radianes en el plano x–z. */ heading: number }
const TAU = Math.PI * 2;

/** Azar reproducible (mulberry32): el mismo estado del mar da siempre la misma superficie. */
function random(seed: number) {
  return () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export interface CascadeSpectrum { size: number; length: number; h0: Float32Array; k: Float32Array; m0: number }

/**
 * Amplitudes iniciales de una cascada. kMin/kMax reparten los números de onda entre cascadas para no
 * contar dos veces la misma energía. m0 es la varianza de la superficie que aporta (m²).
 */
export function cascadeSpectrum(sea: SeaState, size: number, length: number, kMin: number, kMax: number, seed: number): CascadeSpectrum {
  const h0 = new Float32Array(size * size * 4), kw = new Float32Array(size * size * 4), dk = TAU / length, next = random(seed);
  const own = new Float32Array(size * size * 2);
  let m0 = 0;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const kx = (i < size / 2 ? i : i - size) * dk, kz = (j < size / 2 ? j : j - size) * dk, k = Math.hypot(kx, kz), at = j * size + i;
    const a = Math.sqrt(-2 * Math.log(1 - next())), b = TAU * next();
    if (k < 1e-6 || k < kMin || k >= kMax || i === size / 2 || j === size / 2) continue;
    const w = dispersionOmega(k, sea.depth), dw = (dispersionOmega(k * 1.001, sea.depth) - w) / (k * 0.001);
    let theta = Math.atan2(kz, kx) - sea.heading; theta = Math.atan2(Math.sin(theta), Math.cos(theta));
    // S(ω,θ) → S(kx,kz): jacobiano (dω/dk)/k.
    const energy = directionalSpectrum(w, theta, sea) * dw / k * dk * dk;
    const amplitude = Math.sqrt(energy / 2) * Math.SQRT1_2;
    own[at * 2] = a * Math.cos(b) * amplitude; own[at * 2 + 1] = a * Math.sin(b) * amplitude;
    kw.set([kx, kz, k, w], at * 4); m0 += energy;
  }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const at = (j * size + i), mirror = ((size - j) % size) * size + (size - i) % size;
    h0.set([own[at * 2], own[at * 2 + 1], own[mirror * 2], -own[mirror * 2 + 1]], at * 4);
    if (!kw[at * 4 + 2] && kw[mirror * 4 + 2]) kw.set([-kw[mirror * 4], -kw[mirror * 4 + 1], kw[mirror * 4 + 2], kw[mirror * 4 + 3]], at * 4);
  }
  return { size, length, h0, k: kw, m0 };
}

/** Longitudes de parche (m) y sus límites de número de onda. */
export function cascadeBands(size: number, peakK: number) {
  const first = Math.max(180, Math.min(2600, 5 * TAU / Math.max(peakK, 1e-3)));
  const lengths = [first, first / 6.7, first / 43];
  const split = lengths.map(l => Math.PI * size / l * 0.55);
  return lengths.map((length, i) => ({ length, kMin: i ? split[i - 1] : 0, kMax: i === lengths.length - 1 ? 1e9 : split[i], seed: 20261227 + i }));
}

const QUAD = `#version 300 es
void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0.,1.);}`;
const EVOLVE = `#version 300 es
precision highp float;precision highp sampler2D;
uniform sampler2D h0,wave;uniform float t;layout(location=0)out vec4 a;layout(location=1)out vec4 b;
vec2 mul(vec2 p,vec2 q){return vec2(p.x*q.x-p.y*q.y,p.x*q.y+p.y*q.x);}
vec2 im(vec2 p){return vec2(-p.y,p.x);}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);vec4 h=texelFetch(h0,c,0),k=texelFetch(wave,c,0);
 float s=sin(k.w*t),q=cos(k.w*t);vec2 n=mul(h.xy,vec2(q,s))+mul(h.zw,vec2(q,-s));
 vec2 u=k.z>0.?k.xy/k.z:vec2(0.);
 vec2 dx=-im(n)*u.x,dz=-im(n)*u.y,sx=im(n)*k.x,sz=im(n)*k.y;
 vec2 xx=n*u.x*k.x,zz=n*u.y*k.y,xz=n*u.x*k.y;
 // Dos campos reales por número complejo: la mitad de transformadas.
 a=vec4(n+im(dx),dz+im(xz));b=vec4(sx+im(sz),xx+im(zz));}`;
const FFT = `#version 300 es
precision highp float;precision highp sampler2D;
uniform sampler2D p,q;uniform int size,half_,vertical;layout(location=0)out vec4 a;layout(location=1)out vec4 b;
vec2 mul(vec2 p,vec2 q){return vec2(p.x*q.x-p.y*q.y,p.x*q.y+p.y*q.x);}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);int i=vertical==1?c.y:c.x;int block=i/(half_*2),j=i%(half_*2);bool low=j<half_;int m=j%half_;
 int even=block*half_+m,odd=even+size/2;float w=6.283185307179586*float(m)/float(half_*2);vec2 t=vec2(cos(w),sin(w))*(low?1.:-1.);
 ivec2 e=vertical==1?ivec2(c.x,even):ivec2(even,c.y),o=vertical==1?ivec2(c.x,odd):ivec2(odd,c.y);
 vec4 pe=texelFetch(p,e,0),po=texelFetch(p,o,0),qe=texelFetch(q,e,0),qo=texelFetch(q,o,0);
 a=pe+vec4(mul(po.xy,t),mul(po.zw,t));b=qe+vec4(mul(qo.xy,t),mul(qo.zw,t));}`;
const ASSEMBLE = `#version 300 es
precision highp float;precision highp sampler2D;
uniform sampler2D p,q,old;uniform float dt,chop;layout(location=0)out vec4 move;layout(location=1)out vec4 slope;
void main(){ivec2 c=ivec2(gl_FragCoord.xy);vec4 a=texelFetch(p,c,0),b=texelFetch(q,c,0);
 float j=(1.+chop*b.z)*(1.+chop*b.w)-chop*chop*a.w*a.w;
 float was=texelFetch(old,c,0).w*exp(-dt*.55);
 move=vec4(chop*a.y,a.x,chop*a.z,max(was,clamp((.62-j)*1.7,0.,1.)));
 slope=vec4(b.x,b.y,chop*b.z,chop*b.w);}`;
const SEA_V = `#version 300 es
precision highp float;precision highp sampler2D;
layout(location=0)in vec2 at;uniform mat4 view;uniform vec3 eye;uniform vec3 scale;uniform sampler2D m0,m1,m2;out vec3 world;out vec2 flat_;out float far;
void main(){vec2 g=at+floor(eye.xz);far=length(at);vec3 d=texture(m0,g/scale.x).xyz*exp(-far/9000.)+texture(m1,g/scale.y).xyz*exp(-far/1100.)+texture(m2,g/scale.z).xyz*exp(-far/160.);
 world=vec3(g.x,0.,g.y)+d;flat_=g;gl_Position=view*vec4(world-eye,1.);}`;
const SKY = `vec3 sky(vec3 d,vec3 sun){float h=max(d.y,0.);vec3 c=mix(vec3(.62,.71,.78),vec3(.16,.32,.52),pow(h,.48));float s=max(dot(d,sun),0.);return c+vec3(1.,.82,.6)*(pow(s,900.)*9.+pow(s,18.)*.16);}`;
const SEA_F = `#version 300 es
precision highp float;precision highp sampler2D;
in vec3 world;in vec2 flat_;in float far;uniform vec3 eye,sun,scale;uniform sampler2D m0,m1,m2,s0,s1,s2;out vec4 color;
${SKY}
void main(){vec4 a=texture(s0,flat_/scale.x),b=texture(s1,flat_/scale.y),c=texture(s2,flat_/scale.z)*exp(-far/700.);vec4 s=a+b+c;
 vec3 n=normalize(vec3(-s.x/(1.+s.z),1.,-s.y/(1.+s.w)));vec3 v=normalize(eye-world);n=normalize(mix(n,vec3(0.,1.,0.),smoothstep(300.,6000.,far)*.75));
 float nv=max(dot(n,v),.02),f=.02+.98*pow(1.-nv,5.);vec3 r=reflect(-v,n);r.y=abs(r.y);
 vec3 l=sun,h=normalize(l+v);float rough=mix(.055,.22,smoothstep(20.,3000.,far)),a2=rough*rough*rough*rough,nh=max(dot(n,h),0.),d=nh*nh*(a2-1.)+1.;float spec=a2/(3.14159*d*d)*f*.25/max(nv,.12);
 float crest=clamp(world.y*.16+.35,0.,1.);vec3 deep=vec3(.008,.055,.085),lit=vec3(.02,.24,.26);
 vec3 water=mix(deep,lit,crest*(.35+.65*pow(max(dot(v,-l)*.5+.5,0.),3.))*max(l.y+.35,0.));
 float foam=clamp(texture(m0,flat_/scale.x).w*.9+texture(m1,flat_/scale.y).w*.75+texture(m2,flat_/scale.z).w*.3*exp(-far/200.),0.,1.);
 vec3 o=mix(water,sky(r,sun),f)+vec3(1.,.86,.68)*min(spec,6.)*max(l.y,0.)*3.;o=mix(o,vec3(.86,.91,.94)*(.55+.45*max(dot(n,l),0.)),smoothstep(.12,.9,foam)*.92);
 o=mix(o,sky(normalize(vec3(-v.x,.012,-v.z)),sun),1.-exp(-far*far/3.4e7));color=vec4(pow(o/(o+.72)*1.55,vec3(1./1.35)),1.);}`;
const SKY_F = `#version 300 es
precision highp float;uniform mat4 inverse_;uniform vec2 px;uniform vec3 sun;out vec4 color;
${SKY}
void main(){vec4 p=inverse_*vec4(gl_FragCoord.xy/px*2.-1.,1.,1.);vec3 o=sky(normalize(p.xyz/p.w),sun);color=vec4(pow(o/(o+.72)*1.55,vec3(1./1.35)),1.);}`;

type Target = { fbo: WebGLFramebuffer; a: WebGLTexture; b: WebGLTexture };
interface Cascade { length: number; h0: WebGLTexture; k: WebGLTexture; ping: [Target, Target]; out: [Target, Target]; flip: number }

export interface View { yaw: number; pitch: number; height: number }
export class OceanRenderer {
  private gl: WebGL2RenderingContext; private programs: Record<string, { p: WebGLProgram; u: Record<string, WebGLUniformLocation | null> }> = {};
  private cascades: Cascade[] = []; private mesh: { vao: WebGLVertexArrayObject; count: number }; private empty: WebGLVertexArrayObject;
  readonly size: number; private time = 0;
  /** Altura significativa de la malla, 4·√m0, en metros. */
  hs = 0;

  constructor(canvas: HTMLCanvasElement, size = 256) {
    const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('EXT_color_buffer_float')) throw new Error('WebGL2 con texturas flotantes no disponible');
    this.gl = gl; this.size = size;
    this.programs = { evolve: this.build(QUAD, EVOLVE), fft: this.build(QUAD, FFT), assemble: this.build(QUAD, ASSEMBLE), sea: this.build(SEA_V, SEA_F), sky: this.build(QUAD, SKY_F) };
    this.empty = gl.createVertexArray()!; this.mesh = this.grid();
  }
  private build(v: string, f: string) {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, code] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]] as const) {
      const s = gl.createShader(type)!; gl.shaderSource(s, code); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
      gl.attachShader(p, s);
    }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p) ?? 'programa');
    const u: Record<string, WebGLUniformLocation | null> = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) { const n = gl.getActiveUniform(p, i)!.name; u[n] = gl.getUniformLocation(p, n); }
    return { p, u };
  }
  /** Malla radial: densa cerca de la cámara y rala en el horizonte. Se crea una vez. */
  private grid() {
    const gl = this.gl, rings = 260, turns = 320, points = new Float32Array((rings + 1) * turns * 2), index = new Uint32Array(rings * turns * 6);
    for (let r = 0; r <= rings; r++) for (let a = 0; a < turns; a++) { const d = r ? .6 * (Math.exp(r / rings * 10) - 1) : 0, q = a / turns * TAU; points.set([d * Math.cos(q), d * Math.sin(q)], (r * turns + a) * 2); }
    let k = 0; for (let r = 0; r < rings; r++) for (let a = 0; a < turns; a++) { const b = (a + 1) % turns, i = r * turns; index.set([i + a, i + turns + a, i + b, i + b, i + turns + a, i + turns + b], k); k += 6; }
    const vao = gl.createVertexArray()!; gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, index, gl.STATIC_DRAW); gl.bindVertexArray(null);
    return { vao, count: index.length };
  }
  private texture(half: boolean, data: Float32Array | null = null) {
    const gl = this.gl, t = gl.createTexture()!; gl.bindTexture(gl.TEXTURE_2D, t);
    if (half) gl.texStorage2D(gl.TEXTURE_2D, Math.log2(this.size) + 1, gl.RGBA16F, this.size, this.size);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, this.size, this.size, 0, gl.RGBA, gl.FLOAT, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, half ? gl.LINEAR_MIPMAP_LINEAR : gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, half ? gl.LINEAR : gl.NEAREST);
    return t;
  }
  private target(half: boolean): Target {
    const gl = this.gl, a = this.texture(half), b = this.texture(half), fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, a, 0); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, b, 0);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Texturas flotantes no admitidas');
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    return { fbo, a, b };
  }
  setSea(sea: SeaState, peakK: number) {
    const gl = this.gl; let m0 = 0;
    const next = cascadeBands(this.size, peakK).map((band, i) => {
      const s = cascadeSpectrum(sea, this.size, band.length, band.kMin, band.kMax, band.seed); m0 += s.m0;
      const old = this.cascades[i]; if (old) { gl.deleteTexture(old.h0); gl.deleteTexture(old.k); }
      return { length: band.length, h0: this.texture(false, s.h0), k: this.texture(false, s.k), ping: old?.ping ?? [this.target(false), this.target(false)] as [Target, Target], out: old?.out ?? [this.target(true), this.target(true)] as [Target, Target], flip: old?.flip ?? 0 };
    });
    this.cascades = next; this.hs = 4 * Math.sqrt(m0);
  }
  private bind(unit: number, t: WebGLTexture, where: WebGLUniformLocation | null) { const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(where, unit); }
  step(dt: number, chop: number) {
    const gl = this.gl, { evolve, fft, assemble } = this.programs; this.time += dt;
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, this.size, this.size); gl.bindVertexArray(this.empty);
    for (const c of this.cascades) {
      let now = 0;
      gl.bindFramebuffer(gl.FRAMEBUFFER, c.ping[0].fbo); gl.useProgram(evolve.p);
      this.bind(0, c.h0, evolve.u.h0); this.bind(1, c.k, evolve.u.wave); gl.uniform1f(evolve.u.t, this.time); gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.useProgram(fft.p); gl.uniform1i(fft.u.size, this.size);
      for (const vertical of [0, 1]) for (let half = 1; half < this.size; half *= 2) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, c.ping[1 - now].fbo); this.bind(0, c.ping[now].a, fft.u.p); this.bind(1, c.ping[now].b, fft.u.q);
        gl.uniform1i(fft.u.half_, half); gl.uniform1i(fft.u.vertical, vertical); gl.drawArrays(gl.TRIANGLES, 0, 3); now = 1 - now;
      }
      const old = c.out[c.flip], fresh = c.out[1 - c.flip];
      gl.bindFramebuffer(gl.FRAMEBUFFER, fresh.fbo); gl.useProgram(assemble.p);
      this.bind(0, c.ping[now].a, assemble.u.p); this.bind(1, c.ping[now].b, assemble.u.q); this.bind(2, old.a, assemble.u.old);
      gl.uniform1f(assemble.u.dt, dt); gl.uniform1f(assemble.u.chop, chop); gl.drawArrays(gl.TRIANGLES, 0, 3); c.flip = 1 - c.flip;
      for (const t of [fresh.a, fresh.b]) { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); }
    }
  }
  draw(view: View) {
    const gl = this.gl, w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, { sky, sea } = this.programs;
    const cy = Math.cos(view.yaw), sy = Math.sin(view.yaw), cp = Math.cos(view.pitch), sp = Math.sin(view.pitch);
    const f = [sy * cp, sp, -cy * cp], r = [cy, 0, sy], u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]], near = .3, far = 30_000;
    const s = 1 / Math.tan(.5), a = s / Math.max(.75, w / h), d = (far + near) / (near - far), e = 2 * far * near / (near - far);
    const m = new Float32Array([a * r[0], s * u[0], -d * f[0], f[0], a * r[1], s * u[1], -d * f[1], f[1], a * r[2], s * u[2], -d * f[2], f[2], 0, 0, e, 0]);
    // Inversa de la rotación con proyección, suficiente para la dirección de cada píxel del cielo.
    const inverse = new Float32Array([r[0] / a, r[1] / a, r[2] / a, 0, u[0] / s, u[1] / s, u[2] / s, 0, 0, 0, 0, 0, f[0], f[1], f[2], 1]);
    const sunward = [.52, .30, -.80], eye = [0, view.height, 0];
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, w, h); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.disable(gl.DEPTH_TEST); gl.bindVertexArray(this.empty); gl.useProgram(sky.p);
    gl.uniformMatrix4fv(sky.u.inverse_, false, inverse); gl.uniform2f(sky.u.px, w, h); gl.uniform3fv(sky.u.sun, sunward); gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST); gl.useProgram(sea.p); gl.bindVertexArray(this.mesh.vao);
    gl.uniformMatrix4fv(sea.u.view, false, m); gl.uniform3fv(sea.u.eye, eye); gl.uniform3fv(sea.u.sun, sunward);
    gl.uniform3f(sea.u.scale, this.cascades[0].length, this.cascades[1].length, this.cascades[2].length);
    this.cascades.forEach((c, i) => { this.bind(i, c.out[c.flip].a, sea.u[`m${i}`]); this.bind(i + 3, c.out[c.flip].b, sea.u[`s${i}`]); });
    gl.drawElements(gl.TRIANGLES, this.mesh.count, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
  }
  /** Altura significativa leída de la GPU en este instante (para comprobar la transformada). */
  measuredHs(): number {
    const gl = this.gl, n = this.size; let variance = 0;
    for (const c of this.cascades) {
      const data = new Float32Array(n * n * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, c.out[c.flip].fbo); gl.readBuffer(gl.COLOR_ATTACHMENT0); gl.readPixels(0, 0, n, n, gl.RGBA, gl.FLOAT, data);
      let sum = 0, mean = 0; for (let i = 1; i < data.length; i += 4) { sum += data[i] ** 2; mean += data[i]; } variance += sum / (n * n) - (mean / (n * n)) ** 2;
    }
    return 4 * Math.sqrt(variance);
  }
  dispose() { this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
