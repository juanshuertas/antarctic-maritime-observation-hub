// SPDX-License-Identifier: AGPL-3.0-or-later
// Miradas: un solo paso de GLSL sobre la imagen ya dibujada. Son estilo, no medición: ninguna mide calor ni luz.
import * as THREE from 'three';
import type { Look } from './live-planes';
const MODE: Record<Look, number> = { '': 0, termica: 1, noche: 2, noir: 3, crt: 4 };
const FRAG = `precision highp float;varying vec2 u_;uniform sampler2D scene;uniform vec2 size;uniform float mode,time;
float rnd(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453);}
vec3 heat(float v){vec3 a=vec3(0.,0.,.14),b=vec3(.25,.02,.48),c=vec3(.62,.1,.5),d=vec3(.95,.38,.16),e=vec3(1.,.78,.1),f=vec3(1.,1.,.86);v*=5.;return v<1.?mix(a,b,v):v<2.?mix(b,c,v-1.):v<3.?mix(c,d,v-2.):v<4.?mix(d,e,v-3.):mix(e,f,v-4.);}
void main(){vec2 q=u_;vec3 c=texture2D(scene,q).rgb;SRGB
 float l=dot(c,vec3(.35,.5,.15)),edge=1.-smoothstep(.55,1.05,length((q-.5)*vec2(1.25,1.15))*1.35);
 if(mode>3.5){float s=.86+.14*sin(q.y*size.y*2.1);c=vec3(texture2D(scene,q+vec2(1.4/size.x,0.)).r,c.g,texture2D(scene,q-vec2(1.4/size.x,0.)).b)*s*1.12;SPLIT c*=mix(.35,1.,edge);}
 else if(mode>2.5)c=vec3(smoothstep(.04,.94,pow(l,.92)))*mix(.3,1.,edge)+(rnd(floor(q*size))-.5)*.05;
 else if(mode>1.5)c=vec3(.12,1.,.24)*(.04+.8*l/(l+.42)*1.42*pow(l,.25))*mix(.2,1.,edge)+(rnd(floor(q*size*.7))-.5)*.09;
 else if(mode>.5)c=heat(clamp(l*1.08,0.,1.));
 gl_FragColor=vec4(c,1.);}`;
/** Dibuja en un lienzo aparte y lo pasa por el lente. Sin mirada no cuesta nada: se dibuja directo. */
export class Lens {
  private rt: THREE.WebGLRenderTarget | null = null; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private mat: THREE.ShaderMaterial; private mesh: THREE.Mesh; private linear: boolean;
  /** `linear`: la escena sale en luz lineal y aquí se pasa a pantalla. */
  constructor(linear: boolean) { this.linear = linear; const s = linear ? 'c=mix(c*12.92,1.055*pow(max(c,0.),vec3(.41667))-.055,step(.0031308,c));' : ''; this.mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { scene: { value: null }, size: { value: new THREE.Vector2(1, 1) }, mode: { value: 0 }, time: { value: 0 } }, vertexShader: 'varying vec2 u_;void main(){u_=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: FRAG.replace('SRGB', s).replace('SPLIT', s) }); this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); this.mesh.frustumCulled = false; this.scene.add(this.mesh); }
  /** Devuelve el lienzo donde hay que dibujar, o null si es la pantalla. */
  open(gl: THREE.WebGLRenderer, look: Look) { if (!look) return null; const v = gl.getDrawingBufferSize(this.mat.uniforms.size.value as THREE.Vector2); if (!this.rt) this.rt = new THREE.WebGLRenderTarget(v.x, v.y, { type: this.linear ? THREE.HalfFloatType : THREE.UnsignedByteType }); else if (this.rt.width !== v.x || this.rt.height !== v.y) this.rt.setSize(v.x, v.y); return this.rt; }
  close(gl: THREE.WebGLRenderer, look: Look, now: number) { if (!look || !this.rt) return; this.mat.uniforms.scene.value = this.rt.texture; this.mat.uniforms.mode.value = MODE[look]; this.mat.uniforms.time.value = now % 1000 / 1000; gl.setRenderTarget(null); gl.render(this.scene, this.cam); }
  dispose() { this.rt?.dispose(); this.mat.dispose(); this.mesh.geometry.dispose(); }
}
