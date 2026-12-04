"use strict";
const assert = require("node:assert/strict");
const {readFileSync}=require("node:fs");
const {runInNewContext}=require("node:vm");
const app=readFileSync(__dirname + "/diagnostico.js","utf8");
function fixture(secure=true){
  const doc = new EventTarget();
  const byId = {};
  class Element extends EventTarget {
    constructor(tag){ super(); this.tag=tag; this.textContent=""; this.children=[]; }
    set id(value){byId[value]=this;}
    append(...els){this.children.push(...els);}
    setAttribute(){}
    remove(){}
    click(){ if(!this.disabled)this.dispatchEvent(new Event("click")); }
    async play(){this.videoWidth=960; this.videoHeight=540; this.readyState=4; this.dispatchEvent(new Event("loadeddata"));}
  }
  doc.createElement = tag=>new Element(tag);
  doc.querySelector = sel=>byId[sel.slice(1)];
  for(const id of ["contexto","sensores","detener","borrar","exportar","aviso"]) byId[id]=new Element(id);
  doc.body=new Element();
  const win = new EventTarget();
  const calls = {permissions:0,media:0,location:0,locationStops:0,cameraStops:0};
  const timers = new Map(); let n=0;
  Object.assign(win,{isSecureContext:secure,
    setTimeout:(fn,ms)=>{timers.set(++n,{fn,ms});return n;}, clearTimeout:k=>timers.delete(k),
    DeviceMotionEvent:{requestPermission:async()=>{calls.permissions++;return "granted";}},
    DeviceOrientationEvent:{requestPermission:async()=>{calls.permissions++;return "denied";}}});
  let blob, mediaPending;
  const stream = {getTracks:()=>[track],getVideoTracks:()=>[track]};
  const track = {stop:()=>calls.cameraStops++, getSettings:()=>({frameRate:30,facingMode:"environment",deviceId:"private"})};
  const location = {watchPosition:(pass,fail,opts)=>{calls.location++;location.pass=pass;location.fail=fail;return 4;},
    clearWatch:id=>{assert.equal(id,4);calls.locationStops++;}};
  const nav = {mediaDevices:{getUserMedia:async opts=>{
    calls.media++;assert.equal(opts.audio,false);return mediaPending ?? stream;
  }},geolocation:location};
  const context = {window:win,navigator:nav,document:doc,AbortController,Blob,
    URL:{createObjectURL:b=>{blob=b;return "blob:example";},revokeObjectURL:()=>{}}};
  runInNewContext(app,context,{filename:"diagnostico.js"});
  return {byId, win, nav, calls, timers, doc, stream,
    read:()=>blob.text().then(JSON.parse), holdMedia:p=>{mediaPending=p;}};
}
const flush = () => new Promise(resolve=>setImmediate(resolve));
const signal=(name,props) => Object.assign(new Event(name),props);
(async()=>{
  const {byId,win,nav,calls,timers,doc,read,stream,holdMedia}=fixture();
  const click=id=>byId[id].click();
  assert.equal(calls.permissions+calls.media+calls.location,0);
  click("probar-motion"); await flush();
  win.dispatchEvent(signal("devicemotion",{acceleration:{x:null,y:null,z:null}}));
  assert.equal(byId["motion-state"].textContent,"en curso");
  win.dispatchEvent(signal("devicemotion",{acceleration:{x:0,y:9.81,z:.1}}));
  assert.equal(byId["motion-state"].textContent,"muestra confirmada");
  click("probar-orientation"); await flush();
  assert.equal(byId["orientation-state"].textContent,"sin acceso");
  click("probar-location");
  nav.geolocation.pass({coords:{latitude:22.222,longitude:33.333,accuracy:12.3,altitude:null}});
  assert.equal(calls.locationStops,1);
  click("probar-camera"); await flush();
  assert.equal(byId["camera-state"].textContent,"flujo de vídeo confirmado");
  doc.hidden=true;doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(calls.cameraStops,1);
  click("exportar");
  const data = await read();
  assert.equal(data.resultados.motion.muestra.aceleracion_ms2.y,9.81);
  assert.equal(data.resultados.location.muestra.precision_horizontal_m,12.3);
  assert.equal(data.resultados.camera.muestra.ancho_px,960);
  assert.ok(!/22\.222|33\.333|private|deviceId|latitude|longitude/.test(JSON.stringify(data)));
  click("borrar");
  assert.equal(byId["location-sample"].textContent,"Ninguna");
  assert.equal(byId["camera-perm"].textContent,"no solicitado");
  click("probar-location");
  [...timers.values()].find(t=>t.ms===20000).fn();
  assert.equal(byId["location-state"].textContent,"sin muestra dentro del plazo");
  assert.equal(calls.locationStops,2);
  let release;
  holdMedia(new Promise(r=>{release=r;}));
  click("probar-camera");click("detener");release(stream);await flush();
  assert.equal(calls.cameraStops,2);
  assert.equal(byId["camera-state"].textContent,"detenido");
  const unsafe=fixture(false);
  assert.equal(unsafe.byId["probar-camera"].disabled,true);
  assert.equal(unsafe.byId["camera-state"].textContent,"requiere HTTPS o localhost");
  console.log("OK: 4 flujos simulados, permisos, muestras vacías, expiración, detención y exportación privada. DOM simulado.");
})().catch(e=>{console.error(e);process.exitCode=1;});
