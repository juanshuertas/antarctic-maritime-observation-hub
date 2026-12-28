// SPDX-License-Identifier: AGPL-3.0-or-later
import * as THREE from 'three';
import { buildScene, cameraAt, LOOP_SECONDS, PALETTES, recipe, toPly } from './scene.js';

const VERTEX = `
attribute vec3 pos,dir;attribute vec4 shape,tint,life;attribute float win;uniform float t,dissolve,pass_,px,night;uniform vec2 view;varying vec2 uv_;varying vec4 c;varying vec3 k;
void main(){float kind=shape.w;bool top=kind>2.5;if(top!=(pass_>.5)){gl_Position=vec4(2.,2.,2.,1.);return;}
 float q=(1.-cos(t*6.283185307))*.5*dissolve*life.z;bool go=life.y>0.;float s=clamp((fract((go?t:0.)+life.x)-.5)*abs(win)+.5,0.,1.),env=win<0.?smoothstep(life.x,life.x+.04,t)*(1.-smoothstep(.95,1.,t)):go?pow(sin(s*3.14159265),2.):1.,along=go?(s-.5)*life.y*(1.+q):0.;
 vec3 p=pos+dir*along;p.y+=q*life.w*life.w*(kind<.5?.1:.34)*((kind<.5&&life.w<.7)?0.:1.);
 vec4 a=projectionMatrix*modelViewMatrix*vec4(p,1.);
 // En la disolución las hebras de flujo se inclinan hacia arriba.
 vec3 d=normalize(dir+vec3(0.,(kind<.5?.15:1.1)*q*(life.w-.2),0.));vec4 b=projectionMatrix*modelViewMatrix*vec4(p+d*.01,1.);
 // De noche el relieve deja un rastro que se aleja de quien mira; el agua y el viento siguen su propio rumbo.
 if(night>.5&&kind<.5){vec4 v=modelViewMatrix*vec4(p,1.);v.z-=.02;b=projectionMatrix*v;}
 vec2 e=(b.xy/b.w-a.xy/a.w)*view;float m=length(e);vec2 u=m>1e-5?e/m:vec2(1.,0.);
 // El largo se acorta con el escorzo; el ancho nunca baja de un pixel.
 float unit=projectionMatrix[1][1]*view.y/a.w*.5,len=max(shape.x*(1.+q*1.6)*unit*mix(.35,1.,clamp(m/(.01*unit*2.),0.,1.)),.8*px),wide=max(shape.y*unit,.7*px);if(night>.5){float far=length(a.xy/a.w);len=kind<.5?px*(1.+13.*far*(.3+life.w)/max(1.,a.w*.62)):len*.8;wide=kind>2.5?1.15*px:.78*px;}
 uv_=position.xy;vec2 off=u*position.x*len*2.+vec2(-u.y,u.x)*position.y*wide*2.;gl_Position=vec4(a.xy+off/view*2.*a.w,a.zw);
 float fog=smoothstep(2.2,6.4,a.w)*.45,close=smoothstep(.06,.5,a.w)*mix(.5,1.,smoothstep(.5,2.2,a.w));
 c=vec4(tint.rgb,tint.a*env*(1.-q*(kind<.5?.55:.35))*(1.-fog)*close);k=vec3(shape.z,len/wide,wide/px);if(night>.5){float spark=step(.9965,life.w);if(kind<.5)c.a=min(c.a*c.a*5.,.095)+spark*.45;else if(kind<2.5)c.a*=.55;else c.a*=.6;c.rgb=mix(c.rgb,vec3(1.,.93,.82),spark*.8);c.a*=.72+.28*sin(t*100.53+life.w*90.);}}`;
const FRAGMENT = `
precision highp float;varying vec2 uv_;varying vec4 c;varying vec3 k;uniform float pass_,px,night;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){if(night>.5){float x=uv_.x*.5+.5,head=pow(1.-x,1.7)*smoothstep(0.,.06,x),line=exp(-uv_.y*uv_.y*2.2);gl_FragColor=vec4(c.rgb*(1.+.5*head),min(1.,c.a*1.5)*head*line);return;}
 float g=exp(-dot(uv_*uv_,vec2(2.6,3.4)));if(g<.02)discard;
 float seed=k.x*97.,far=smoothstep(1.,3.5,k.z);                                   // el detalle aparece al acercarse
 float hair=n(vec2(uv_.x*1.6*sqrt(k.y)*.6+seed,uv_.y*9.+seed*3.)),dry=smoothstep(.18,.72,hair+.42*(1.-abs(uv_.x)));  // cerdas y pincel seco
 float paper=mix(.74,1.12,n(gl_FragCoord.xy/px*.55))*mix(.9,1.06,h(floor(gl_FragCoord.xy/px)));
 float mesh=1.-.16*smoothstep(3.,14.,k.z)*(.5+.5*sin(uv_.y*46.))*(.5+.5*sin(uv_.x*46.*min(k.y,6.)));
 float a=clamp(c.a*g*mix(1.,dry,.35+.6*far)*paper*mesh,0.,1.);
 gl_FragColor=pass_>.5?vec4(c.rgb,a):vec4(mix(vec3(1.),c.rgb,a),1.);}`;

export function start(root, data, input, options = {}) {
  const canvas = document.createElement('canvas'); root.append(canvas);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }), scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(34, 1, .01, 20), quiet = matchMedia('(prefers-reduced-motion: reduce)').matches;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace; THREE.ColorManagement.enabled = false;
  const quad = new THREE.BufferGeometry(); quad.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); quad.setIndex([0, 1, 2, 0, 2, 3]);
  const shared = { t: { value: 0 }, dissolve: { value: .7 }, view: { value: new THREE.Vector2() }, px: { value: 1 }, night: { value: 0 } }, materials = [0, 1].map(pass_ => new THREE.ShaderMaterial({ vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...shared, pass_: { value: pass_ } },
    // La tinta multiplica el papel: el resultado no depende del orden, así que no hay saltos al ordenar.
    ...(pass_ ? {} : { blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendEquation: THREE.AddEquation }) }));
  const state = { recipe: null, scene: null, mode: options.mode ?? (quiet ? 'still' : 'exhibition'), playing: !quiet, t: options.t ?? 0, az: 0, el: 0, zoom: 1, ratio: options.aspect ?? '' }; let geometry = null;
  const load = (d, input_, exp = null) => {
    data = d; state.exp = exp; state.recipe = recipe({ ...input_, region: d.region }); state.scene = buildScene(d, state.recipe, exp); geometry?.dispose(); scene.clear();
    geometry = new THREE.InstancedBufferGeometry(); geometry.index = quad.index; geometry.setAttribute('position', quad.attributes.position); geometry.instanceCount = state.scene.count;
    for (const [n, k, z] of [['pos', 'pos', 3], ['dir', 'dir', 3], ['shape', 'shape', 4], ['tint', 'color', 4], ['life', 'life', 4], ['win', 'win', 1]]) geometry.setAttribute(n, new THREE.InstancedBufferAttribute(state.scene[k], z));
    materials.forEach((m, i) => { const mesh = new THREE.Mesh(geometry, m); mesh.frustumCulled = false; mesh.renderOrder = i; scene.add(mesh); });
    shared.dissolve.value = state.recipe.dissolve_amount; const night = !!PALETTES[state.recipe.palette].night; shared.night.value = +night; document.body.classList.toggle('night', night);
    materials.forEach((m, i) => { m.blending = night ? THREE.AdditiveBlending : i ? THREE.NormalBlending : THREE.CustomBlending; m.needsUpdate = true; }); renderer.setClearColor(new THREE.Color(state.recipe.bg_tone), 1); root.style.background = state.recipe.bg_tone;
  };
  const size = (w, h, d) => { renderer.setPixelRatio(1); renderer.setSize(Math.round(w * d), Math.round(h * d), false); canvas.style.width = `${w}px`; canvas.style.height = `${h}px`; camera.aspect = w / h; camera.updateProjectionMatrix(); shared.view.value.set(w * d, h * d); shared.px.value = Math.max(1, h * d / 1100); };
  let detail = 1; const fit = () => { let w = innerWidth, h = innerHeight; const m = /^(\d+):(\d+)$/.exec(state.ratio); if (m) { const k = m[1] / m[2]; if (w / h > k) w = h * k; else h = w / k; } size(w, h, Math.min(devicePixelRatio, 2) * detail); };
  const draw = t => {
    state.t = t; shared.t.value = t; const c = cameraAt(t, state.mode, camera.aspect < .8, state.exp ? 1.14 : 1), az = c.az + state.az, el = Math.max(-.2, Math.min(1.45, c.el + state.el)), r = c.r * state.zoom * (shared.night.value ? .7 : 1);
    camera.position.set(r * Math.cos(el) * Math.sin(az), c.y + r * Math.sin(el), r * Math.cos(el) * Math.cos(az)); camera.lookAt(0, c.y + .05, 0); renderer.render(scene, camera);
  };
  load(data, input, options.exp); if (options.size) size(...options.size, 1); else { fit(); addEventListener('resize', fit); }
  let last = performance.now(), frames = 0, since = last, fps = 0;
  const loop = now => { requestAnimationFrame(loop); if (state.held) return; if (state.playing) state.t = (state.t + Math.min(.1, (now - last) / 1000) / LOOP_SECONDS) % 1; last = now; draw(state.t); frames++; if (now - since > 1000) { fps = Math.round(frames * 1000 / (now - since)); frames = 0; since = now; if (fps < 24 && detail > .5 && state.playing) { detail *= .75; fit(); } } }; // en equipos lentos baja la nitidez, nunca los datos
  if (!options.manual) requestAnimationFrame(loop); else draw(state.t);
  let drag = null; canvas.addEventListener('pointerdown', e => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); }); canvas.addEventListener('pointerup', () => { drag = null; });
  canvas.addEventListener('pointermove', e => { if (!drag) return; state.az -= (e.clientX - drag[0]) * .005; state.el += (e.clientY - drag[1]) * .004; drag = [e.clientX, e.clientY]; });
  canvas.addEventListener('wheel', e => { e.preventDefault(); state.zoom = Math.max(.12, Math.min(1.8, state.zoom * Math.exp(e.deltaY * .001))); }, { passive: false });
  return { state, draw, load, fit, size, maxSize: renderer.capabilities.maxTextureSize, canvas, fps: () => fps, ply: t => toPly(state.scene, t, state.recipe.dissolve_amount), data: () => data };
}

/** Fondo sonoro suave, apagado por defecto. Su brillo sigue la energía media real del corte. */
export function sound(stats) {
  const ctx = new AudioContext(), out = ctx.createGain(), filter = ctx.createBiquadFilter(), tape = ctx.createMediaStreamDestination(), energy = Math.min(1, stats.mean_wind_ms / 12 + stats.mean_current_ms);
  filter.type = 'lowpass'; filter.frequency.value = 280 + 1100 * energy; filter.Q.value = .4; out.gain.setValueAtTime(0, ctx.currentTime); out.gain.linearRampToValueAtTime(.11, ctx.currentTime + 4); filter.connect(out); out.connect(ctx.destination); out.connect(tape);
  [110, 164.81, 220, 246.94, 329.63].forEach((f, i) => { const o = ctx.createOscillator(), g = ctx.createGain(), l = ctx.createOscillator(), d = ctx.createGain(); o.type = i % 2 ? 'sine' : 'triangle'; o.frequency.value = f; o.detune.value = (i - 2) * 4; g.gain.value = .16; l.frequency.value = (i + 1) / LOOP_SECONDS; d.gain.value = .11; l.connect(d).connect(g.gain); o.connect(g).connect(filter); o.start(); l.start(); });
  return { stream: tape.stream, stop: () => { out.gain.linearRampToValueAtTime(0, ctx.currentTime + 1); setTimeout(() => ctx.close(), 1200); } };
}
export { PALETTES, recipe, LOOP_SECONDS };
