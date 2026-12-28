// SPDX-License-Identifier: AGPL-3.0-or-later
// Sombreadores de la Antártida en 4D. Las manchas son gaussianas orientadas por la pendiente del terreno,
// con transparencia estocástica (sin ordenar). Después, una pasada convierte en caracteres lo que se elija.
// El alfa de la primera pasada no es opacidad: marca el material (1 hielo o tierra, 0,5 mar y subsuelo).
const HASH = 'float hash(vec2 p){return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5);}';

export const SPLAT_V = `attribute vec3 far;attribute vec4 way;attribute vec2 uv2;uniform float time,dense,px,tall;uniform vec3 lift;uniform sampler2D skin;uniform float floor_;varying vec3 c_;varying vec2 n_;varying float a_,k_;
float ease(float x){x=clamp(x,0.,1.);return 1.-pow(1.-x,3.);}
void main(){float on=ease((time-way.a)*5.),come=mix(on*.5,1.,dense);vec3 p=mix(position+far,position,max(come,dense*.999));p.y+=floor_<.5?lift.x:lift.y;
 vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;vec3 n=normalize(normalMatrix*way.xyz);float r=fract(way.a*913.7);
 gl_PointSize=clamp(tall/-v.z*mix(.008,mix(.013,.024,r),dense),1.5*px,46.*px);n_=n.xy/max(length(n.xy),1e-4)*(1.-max(abs(n.z),.28));
 float flash=exp(-max(0.,time-way.a)*7.)*step(way.a,time)*(1.-dense),sun=.9+.16*clamp(dot(normalize(way.xyz),normalize(vec3(-.55,.62,-.5))),-1.,1.);
 vec3 t=texture2D(skin,uv2).rgb;c_=t*sun*(.965+.07*r)*(1.+flash*1.6)+flash*.16;a_=mix(on*.85,1.,dense);k_=floor_<.5||t.r>t.b*.86?1.:.5;if(on<=0.&&dense<.02)gl_Position=vec4(2.,2.,2.,1.);}`;
export const SPLAT_F = `precision highp float;varying vec3 c_;varying vec2 n_;varying float a_,k_;uniform float dense;${HASH}
void main(){vec2 q=gl_PointCoord*2.-1.;q.y=-q.y;float l=length(n_);if(l>.01){vec2 d=n_/l;float s=dot(q,d);q+=d*s*(1./(1.-l)-1.);}float r=dot(q,q);if(r>1.)discard;float g=exp(-r*mix(1.,2.4,dense));if(dense>.02&&hash(gl_FragCoord.xy)>g*1.5*a_)discard;gl_FragColor=vec4(c_,k_);}`;

export const SKIN_V = 'attribute float ice;uniform vec3 lift;uniform float floor_;varying vec2 u_;varying vec3 w_;varying float i_;void main(){u_=uv;w_=position;i_=ice;vec3 p=position;p.y+=floor_<.5?lift.x:lift.y;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}';
export const SKIN_F = `precision highp float;varying vec2 u_;varying vec3 w_;varying float i_;uniform sampler2D skin;uniform float dense,floor_;${HASH}
void main(){float r=length(w_.xz);if(floor_<.5&&i_<.5||hash(gl_FragCoord.xy)>dense*1.05-.05||r>4.2-.12*hash(floor(w_.xz*90.)))discard;vec3 c=texture2D(skin,u_).rgb;gl_FragColor=vec4(c,floor_<.5||c.r>c.b*.86?1.:.5);}`;

/** Granos sin textura: columna de agua del borde, sedimento y roca magnética. `way` = piso, tamaño, brillo, azar. */
export const GRAIN_V = `attribute vec3 ink;attribute vec4 way;uniform float dense,px,tall;uniform vec3 lift;uniform float deep;varying vec3 c_;varying float a_;
void main(){vec3 p=position;p.y+=way.x<1.5?lift.y:lift.z;vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(tall/-v.z*way.y,1.2*px,30.*px);c_=ink;a_=way.z*dense*(way.x<1.5?1.:deep);}`;
export const GRAIN_F = `precision highp float;varying vec3 c_;varying float a_;${HASH}void main(){vec2 q=gl_PointCoord*2.-1.;float r=dot(q,q);if(r>1.||hash(gl_FragCoord.xy+gl_FragCoord.z*91.)>exp(-r*2.)*1.4*a_)discard;gl_FragColor=vec4(c_,.5);}`;

export const TYPE_V = 'varying vec2 u_;void main(){u_=uv;gl_Position=vec4(position.xy,0.,1.);}';
/** Asciify: cada celda toma el color de la escena y elige el carácter por su brillo. Conserva la profundidad. */
export const TYPE_F = `precision highp float;varying vec2 u_;uniform sampler2D scene,depth,font;uniform vec2 size,cell;uniform float mode,count,time;
void main(){vec4 base=texture2D(scene,u_);vec2 px=u_*size,id=floor(px/cell),in_=fract(px/cell);vec3 c=vec3(0.);float k=0.,w=0.;
 for(int j=0;j<3;j++)for(int i=0;i<3;i++){vec4 s=texture2D(scene,(id+(vec2(i,j)+.5)/3.)*cell/size);float o=step(.2,s.a);c+=s.rgb*o;k+=s.a*o;w+=o;}
 float z=texture2D(depth,u_).r;vec3 seen=base.a<.2?vec3(.008,.012,.04):base.rgb;gl_FragDepth=z;if(w<3.){gl_FragColor=vec4(seen,1.);return;}c/=w;k/=w;
 float sea=1.-smoothstep(.62,.88,k),on=mode<1.?mode*sea:mix(sea,1.,mode-1.),lum=dot(c,vec3(.3,.55,.15)),level=clamp(mix(pow(clamp((lum-.5)/.44,0.,1.),1.5),pow(lum,.62)*1.12,max(sea,1.-smoothstep(.45,.6,lum))),.12,.999);
 float n=floor(level*count),ink=texture2D(font,vec2((n+in_.x)/count,in_.y)).r;vec3 bright=c*1.35+vec3(.05,.1,.17)*sea+c*c*.5;
 vec3 page=mix(seen*mix(.74,1.,1.-sea),c*.13,clamp(mode-1.,0.,1.));gl_FragColor=vec4(mix(seen,mix(page,bright,ink),on),1.);}`;

/** Símbolos de actividades. `way` = piso, dibujo, tamaño, día del año (-1 sin fecha). */
export const MARK_V = `attribute vec3 ink;attribute vec4 way;attribute float sort;uniform float px,day,near,show[12],dense;uniform vec3 lift;varying vec3 c_;varying float a_,g_,f_;
void main(){vec3 p=position;p.y+=way.x<.5?lift.x:way.x<1.5?lift.y:lift.z;vec4 v=modelViewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_Position.z-=.0012*gl_Position.w;float age=way.w<0.?99.:mod(day-way.w+365.,365.);f_=exp(-age*.35);
 float on=show[int(sort+.5)]*dense;gl_PointSize=px*way.z*near*(1.+1.5*f_)*2.;c_=mix(ink,vec3(1.),f_*.5);a_=on*(way.w<0.?1.:.62+.38*f_);g_=way.y;if(on<.01)gl_Position=vec4(2.,2.,2.,1.);}`;
export const MARK_F = `precision highp float;varying vec3 c_;varying float a_,g_,f_;uniform sampler2D icons;uniform float kinds;void main(){vec4 s=texture2D(icons,vec2((g_+gl_PointCoord.x)/kinds,1.-gl_PointCoord.y));float halo=f_*.55*max(0.,1.-2.*length(gl_PointCoord-.5));float a=max(s.a,halo)*a_;if(a<.03)discard;gl_FragColor=vec4(mix(c_*.9*step(s.a,.01),c_*s.r+vec3(.01,.02,.06)*(1.-s.r),step(.01,s.a)),a);}`;
/** Líneas: haces, rutas, corrientes y estelas. */
export const LINE_V = 'attribute vec4 ink;attribute vec2 way;uniform float show[12],dense;uniform vec3 lift;varying vec4 c_;void main(){vec3 p=position;p.y+=way.x<.5?lift.x:way.x<1.5?lift.y:lift.z;c_=vec4(ink.rgb,ink.a*dense*(way.y<0.?1.:show[int(way.y+.5)]));gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);gl_Position.z-=.0006*gl_Position.w;}';
export const LINE_F = 'precision highp float;varying vec4 c_;void main(){if(c_.a<.01)discard;gl_FragColor=c_;}';
