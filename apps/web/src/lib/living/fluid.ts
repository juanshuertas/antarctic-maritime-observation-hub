// SPDX-License-Identifier: AGPL-3.0-or-later
// El océano como fluido. Cada píxel sigue la corriente medida hacia atrás y mezcla el grano que
// encuentra: salen hebras más largas donde el agua va más rápido. El color es la temperatura del
// mar del mismo día. Dato: scripts/build_polar_fluid.py. Sin dato (hielo, tierra) no se pinta nada.
import type { PlaneField } from './flow';
import { POLAR_EDGE } from './frame';

export interface FluidMeta { half: number; step: number; n: number; nodata: number; current: { time_utc: string; source: string; what: string }; sst: { time_utc: string; source: string; what: string } }
export interface Fluid { meta: FluidMeta; field: PlaneField; sst: Float32Array }
/** Escala fija: el mismo color es la misma temperatura todos los días. */
export const SEA = { lo: -2, hi: 14, colors: ['#4038d8', '#0072f0', '#00a5c8', '#33c481', '#d3dc2c', '#ffa41b', '#e3242b'] };

export async function loadFluid(bases: string[], signal?: AbortSignal): Promise<Fluid> {
  let last: unknown;
  for (const base of bases) try {
    const [m, b] = await Promise.all(['json', 'bin'].map(q => fetch(`${base}polar_fluid.${q}`, { signal, cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r; })));
    const meta = await m.json() as FluidMeta, raw = new Int16Array(await new Response(b.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()), { n, half, step } = meta, k = n * n; if (raw.length !== 3 * k) throw new Error('polar_fluid: tamaño inesperado');
    const u = new Float32Array(k).fill(NaN), v = u.slice(), sst = u.slice();
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const q = j * n + i; if (raw[2 * k + q] !== meta.nodata) sst[q] = raw[2 * k + q] / 100; if (raw[q] === meta.nodata || raw[k + q] === meta.nodata) continue;
      // Este y norte pasan al plano polar: en EPSG:3031 el norte mira hacia afuera del polo.
      const x = -half + i * step, y = -half + j * step, r = Math.hypot(x, y) || 1, e = raw[q] / 1000, o = raw[k + q] / 1000; u[q] = (e * y + o * x) / r; v[q] = (-e * x + o * y) / r;
    }
    return { meta, field: { half, step, n, u, v }, sst };
  } catch (e) { if (signal?.aborted) throw e; last = e; }
  throw last;
}

const VERT = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0.,1.);}`;
const FRAG = `#version 300 es
precision highp float;precision highp sampler2D;
uniform sampler2D field,grain,ramp;uniform vec2 size,center;uniform float scale,half_,span,time,dpr,push;out vec4 color;
vec4 at(vec2 w){vec2 q=(w+half_)/span;vec4 f=texture(field,q);return vec4(f.xyz/max(f.a,.01),f.a);}
void main(){
  vec2 px=gl_FragCoord.xy-size*.5,w=center+px/scale;vec4 f=at(w);if(f.a<.3||abs(w.x)>half_||abs(w.y)>half_||length(w)>${POLAR_EDGE.toFixed(1)}){color=vec4(0);return;}
  float speed=length(f.xy),a=fract(time),b=fract(time+.5);vec2 p=px;float sa=0.,sb=0.,na=0.,nb=0.;const int N=34,K=20;float shift=float(N-K);
  for(int i=0;i<N;i++){
    vec4 g=at(center+p/scale);if(g.a<.3)break;vec2 s=g.xy*push;float l=length(s);if(l>2.6*dpr)s*=2.6*dpr/l;p-=s;
    float n=texture(grain,(p+center*scale)/(dpr*1.35)/512.).r,k=float(i);
    float wa=smoothstep(0.,3.,k-a*shift)*(1.-smoothstep(float(K)-3.,float(K),k-a*shift)),wb=smoothstep(0.,3.,k-b*shift)*(1.-smoothstep(float(K)-3.,float(K),k-b*shift));
    sa+=n*wa;na+=wa;sb+=n*wb;nb+=wb;}
  float m=.5-.5*cos(6.28318*a),t=mix(sb/max(nb,1.),sa/max(na,1.),m),fast=smoothstep(.02,.55,speed);
  float gain=mix(2.2,4.6,fast)/sqrt(m*m+(1.-m)*(1.-m)),line=clamp(.5+(t-.5)*gain,0.,1.);
  vec3 c=texture(ramp,vec2(clamp(f.b,0.,1.),.5)).rgb;
  float light=mix(.3,1.2,line)*mix(.8,1.18,fast);c=c*light+pow(line,7.)*fast*.38;
  float edge=smoothstep(.35,.85,f.a);color=vec4(min(c,1.),1.)*edge*mix(.46,.82,fast);
}`;

export class FluidView {
  /** Sin tarjeta gráfica el lienzo se pone blanco y tapa el mapa: se esconde y el agua vuelve a dibujarse con hilos. */
  lost = false; private losses = 0; private fluid: Fluid;
  private gl: WebGL2RenderingContext; private at: Record<string, WebGLUniformLocation | null> = {}; private meta: FluidMeta; private clock = 0;
  private static can: boolean | undefined;
  /** Se pregunta una sola vez: cada prueba gasta un contexto y el navegador apaga los más viejos al pasar de 16. */
  static supported = () => FluidView.can ??= (() => { try { const g = document.createElement('canvas').getContext('webgl2'); g?.getExtension('WEBGL_lose_context')?.loseContext(); return !!g && 'DecompressionStream' in window; } catch { return false; } })();
  private canvas: HTMLCanvasElement;
  constructor(canvas: HTMLCanvasElement, fluid: Fluid, keep = false) {
    this.canvas = canvas; this.fluid = fluid; const gl = canvas.getContext('webgl2', { premultipliedAlpha: true, antialias: false, alpha: true, preserveDrawingBuffer: keep })!; if (!gl) throw new Error('webgl2'); this.gl = gl; this.meta = fluid.meta; this.setup();
    canvas.style.visibility = ''; canvas.addEventListener('webglcontextlost', this.onLost); canvas.addEventListener('webglcontextrestored', this.onBack);
  }
  private onLost = (e: Event) => { this.lost = true; this.canvas.style.visibility = 'hidden'; if (++this.losses < 3) e.preventDefault(); };
  private onBack = () => { try { this.setup(); this.lost = false; this.canvas.style.visibility = ''; } catch { this.lost = true; } };
  private setup() {
    const gl = this.gl, fluid = this.fluid;
    const make = (type: number, text: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, text); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) ?? 'shader'); return s; };
    const p = gl.createProgram()!; gl.attachShader(p, make(gl.VERTEX_SHADER, VERT)); gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error('program'); gl.useProgram(p); gl.bindVertexArray(gl.createVertexArray());
    for (const q of ['field', 'grain', 'ramp', 'size', 'center', 'scale', 'half_', 'span', 'time', 'dpr', 'push']) this.at[q] = gl.getUniformLocation(p, q);
    const tex = (unit: number, filter: number, wrap: number) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture()); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap); };
    const { n } = this.meta, d = new Float32Array(n * n * 4); for (let i = 0; i < n * n; i++) { const u = fluid.field.u[i], t = fluid.sst[i], ok = !Number.isNaN(u); d[i * 4] = ok ? u : 0; d[i * 4 + 1] = ok ? fluid.field.v[i] : 0; d[i * 4 + 2] = ok ? ((Number.isNaN(t) ? SEA.lo : t) - SEA.lo) / (SEA.hi - SEA.lo) : 0; d[i * 4 + 3] = ok ? 1 : 0; }
    tex(0, gl.LINEAR, gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, n, n, 0, gl.RGBA, gl.FLOAT, d);
    const g = new Uint8Array(512 * 512); let s = 7; for (let i = 0; i < g.length; i++) { s = Math.imul(s ^ s >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; g[i] = (s >>> 11) & 255; } tex(1, gl.LINEAR, gl.REPEAT); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 512, 512, 0, gl.RED, gl.UNSIGNED_BYTE, g);
    const c = document.createElement('canvas'); c.width = 256; c.height = 1; const k = c.getContext('2d')!, l = k.createLinearGradient(0, 0, 256, 0); SEA.colors.forEach((q, i) => l.addColorStop(i / (SEA.colors.length - 1), q)); k.fillStyle = l; k.fillRect(0, 0, 256, 1); tex(2, gl.LINEAR, gl.CLAMP_TO_EDGE); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c);
    gl.uniform1i(this.at.field, 0); gl.uniform1i(this.at.grain, 1); gl.uniform1i(this.at.ramp, 2); const { half, step } = this.meta; gl.uniform1f(this.at.half_, half + step / 2); gl.uniform1f(this.at.span, 2 * half + step);
  }
  /** `scale` en píxeles de pantalla por metro. El tiempo va acelerado: es para ver el dibujo del agua, no su reloj. */
  draw(w: number, h: number, scale: number, cx: number, cy: number, ms: number, sharp: number) {
    if (this.lost) return; if (this.gl.isContextLost()) { this.lost = true; this.canvas.style.visibility = 'hidden'; return; }
    // Tope de píxeles: en pantallas grandes baja la nitidez antes que ahogar la tarjeta gráfica.
    const gl = this.gl, d = Math.min(1.5, window.devicePixelRatio || 1, Math.sqrt(1_300_000 / (w * h))) * sharp, W = Math.round(w * d), H = Math.round(h * d); if (this.canvas.width !== W || this.canvas.height !== H) { this.canvas.width = W; this.canvas.height = H; } this.clock = (this.clock + ms / 2600) % 1;
    gl.viewport(0, 0, W, H); gl.uniform2f(this.at.size, W, H); gl.uniform2f(this.at.center, cx, cy); gl.uniform1f(this.at.scale, scale * d); gl.uniform1f(this.at.time, this.clock); gl.uniform1f(this.at.dpr, d); gl.uniform1f(this.at.push, 5.5 * d); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  hide() { this.gl.clearColor(0, 0, 0, 0); this.gl.clear(this.gl.COLOR_BUFFER_BIT); }
  dispose() { this.canvas.removeEventListener('webglcontextlost', this.onLost); this.canvas.removeEventListener('webglcontextrestored', this.onBack); this.gl.getExtension('WEBGL_lose_context')?.loseContext(); }
}
