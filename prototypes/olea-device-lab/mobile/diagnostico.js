"use strict";
const win = window;
const nav = navigator;
const result = {};
const views = {};
const motionAxes = v => ({x: rounded(v?.x), y: rounded(v?.y), z: rounded(v?.z)});
const rounded = v => Number.isFinite(v) ? Math.round(v * 1000) / 1000 : null;
const hasNumber = o => Object.values(o).some(v => Number.isFinite(v) || (v !== null && typeof v === "object" && hasNumber(v)));
const field = (tag, txt) => Object.assign(document.createElement(tag), {textContent: txt});
const secure = win.isSecureContext;
const getMedia = () => Boolean(nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === "function");
const spec = {
  camera: ["Cámara", getMedia, "Abre temporalmente la vista trasera si está disponible. No toma fotos ni graba."],
  motion: ["Movimiento", () => "DeviceMotionEvent" in win, "Inclina el teléfono suavemente. Mide eventos de aceleración y rotación del navegador."],
  orientation: ["Orientación", () => "DeviceOrientationEvent" in win, "Inclina y gira el dispositivo. Los ángulos pueden ser relativos, no una brújula calibrada."],
  location: ["Ubicación", () => Boolean(nav.geolocation), "Hace una lectura puntual. Guarda solo precisión y si se obtuvo altitud, sin coordenadas."]
};

const active = new Map();
const begin = id => {
  end(id, false);
  const state = { controller: new AbortController(), stop: null };
  active.set(id, state);
  result[id] = { api_expuesta: true, permiso: "pendiente", estado: "en curso", muestra: null };
  render(id);
  return state;
};
function end(id, update = true) {
  const state = active.get(id);
  if (!state) return;
  active.delete(id);
  state.controller.abort();
  state.stop?.();
  if (update) {
    if (result[id].estado === "en curso") result[id].estado = "detenido";
    render(id);
  }
}
function done(id, state, changes) {
  if (active.get(id) !== state) return false;
  Object.assign(result[id], changes);
  render(id);
  return true;
}
function expire(id, state, ms) {
  const timer = win.setTimeout(() => {
    if (!done(id, state, {estado: "sin muestra dentro del plazo"})) return;
    end(id);
  }, ms);
  state.controller.signal.addEventListener("abort", () => win.clearTimeout(timer), {once: true});
}
function permissionError(id, state, err) {
  const denied = err?.name === "NotAllowedError" || err?.name === "SecurityError";
  done(id, state, {permiso: denied ? "denegado o bloqueado" : "no confirmado",
    estado: denied ? "sin acceso" : "error de API",
    error: denied ? "permiso_o_politica" : (["NotFoundError","NotReadableError","AbortError","InvalidStateError"].includes(err?.name) ? err.name : "otro")});
  end(id);
}
async function camera() {
  const id = "camera", state = begin(id), vid = views[id].video;
  const overall = win.setTimeout(() => {
    done(id, state, {estado: "sin cámara dentro del plazo"});
    end(id);
  }, 25000);
  state.controller.signal.addEventListener("abort", () => win.clearTimeout(overall), {once: true});
  try {
    const stream = await nav.mediaDevices.getUserMedia({audio:false, video:{facingMode:{ideal:"environment"}}});
    if (active.get(id) !== state) { stream.getTracks().forEach(t => t.stop()); return; }
    state.stop = () => {stream.getTracks().forEach(t => t.stop()); vid.srcObject = null; vid.hidden = true;};
    const track = stream.getVideoTracks()[0];
    if (!track) { done(id,state,{estado:"sin pista de vídeo",permiso:"concedido para esta prueba"}); end(id); return; }
    vid.hidden = false;
    const ready = () => {
      if (vid.videoWidth <= 0 || vid.videoHeight <= 0) return;
      const st = track.getSettings?.() ?? {};
      if (!done(id,state,{permiso:"concedido para esta prueba", estado:"flujo de vídeo confirmado",
        muestra:{ ancho_px:vid.videoWidth, alto_px:vid.videoHeight,
          fps_configurados:rounded(st.frameRate), orientacion:["user","environment","left","right"].includes(st.facingMode) ? st.facingMode : null}})) return;
      win.clearTimeout(overall);
      const previewTimer = win.setTimeout(() => end(id), 5000);
      state.controller.signal.addEventListener("abort", () => win.clearTimeout(previewTimer), {once:true});
    };
    vid.addEventListener("loadeddata", ready, {once:true,signal:state.controller.signal});
    vid.srcObject = stream;
    done(id,state,{permiso:"concedido para esta prueba"});
    await vid.play();
    if (active.get(id) === state && result[id].muestra === null && vid.readyState >= 2) ready();
  } catch (err) {if (active.get(id) === state) permissionError(id,state,err);}
}
async function imu(id) {
  const state = begin(id);
  const motion = id === "motion";
  const klass = motion ? win.DeviceMotionEvent : win.DeviceOrientationEvent;
  expire(id,state,18000);
  try {
    const gated = typeof klass?.requestPermission === "function";
    const answer = gated ? await klass.requestPermission() : null;
    if (active.get(id) !== state) return;
    if (gated && answer !== "granted") {
      done(id,state,{permiso:answer === "denied" ? "denegado" : "no confirmado", estado:"sin acceso"});
      end(id); return;
    }
    const perm = gated ? "concedido para esta prueba" : "API sin consulta explícita";
    done(id,state,{permiso:perm});
    win.addEventListener(motion ? "devicemotion" : "deviceorientation", e => {
      const sample = motion ? {
        aceleracion_ms2: motionAxes(e.acceleration),
        aceleracion_con_gravedad_ms2: motionAxes(e.accelerationIncludingGravity),
        rotacion_deg_s:{alpha:rounded(e.rotationRate?.alpha),beta:rounded(e.rotationRate?.beta),gamma:rounded(e.rotationRate?.gamma)},
      } : {alpha_deg:rounded(e.alpha),beta_deg:rounded(e.beta),gamma_deg:rounded(e.gamma),absoluta:e.absolute === true};
      if (!hasNumber(sample)) return;
      done(id,state,{estado:"muestra confirmada",muestra:sample});
      end(id);
    }, {signal:state.controller.signal});
  } catch(err) {if (active.get(id) === state) permissionError(id,state,err);}
}
function locate() {
  const id = "location", state = begin(id);
  expire(id,state,20000);
  let watch;
  try {
    watch = nav.geolocation.watchPosition(p => {
      if (active.get(id) !== state) return;
      done(id,state,{permiso:"concedido para esta prueba",estado:"muestra confirmada",
        muestra:{precision_horizontal_m:rounded(p.coords.accuracy),altitud_disponible:Number.isFinite(p.coords.altitude)}});
      end(id);
    }, err => {
      if (active.get(id) !== state) return;
      done(id,state,{permiso:err.code===1?"denegado o bloqueado":"no confirmado",
        estado:err.code===1?"sin acceso":err.code===3?"sin muestra dentro del plazo":"posición no disponible"});
      end(id);
    }, {enableHighAccuracy:false,timeout:15000,maximumAge:0});
    state.stop = () => nav.geolocation.clearWatch(watch);
    if (state.controller.signal.aborted) state.stop();
  } catch(err) {if (active.get(id) === state) permissionError(id,state,err);}
}

const fresh = id => ({api_expuesta:spec[id][1](),permiso:"no solicitado",
  estado:!secure?"requiere HTTPS o localhost":spec[id][1]()?"sin probar":"API no expuesta",muestra:null});
function render(id) {
  const entry = result[id], v = views[id];
  v.api.textContent = entry.api_expuesta ? "Sí" : "No";
  v.perm.textContent = entry.permiso;
  v.state.textContent = entry.estado;
  v.sample.textContent = entry.muestra === null ? "Ninguna" : JSON.stringify(entry.muestra);
  v.btn.disabled = !secure || !entry.api_expuesta || active.has(id);
}
document.querySelector("#contexto").textContent = secure
  ? "Contexto seguro detectado. API expuesta no significa sensor instalado ni permiso concedido."
  : "Este origen no es seguro. Sirve la página por HTTPS para probar desde el celular.";
for (const [id,[title,,info]] of Object.entries(spec)) {
  const a = field("article","");
  a.append(field("h2",title),field("p",info));
  const btn = field("button","Probar " + title.toLowerCase());
  btn.type = "button"; btn.id = "probar-" + id;
  btn.addEventListener("click",() => id === "camera" ? camera() : id === "location" ? locate() : imu(id));
  a.append(btn);
  const dl = field("dl","");
  const v = {btn};
  for (const [key,label] of Object.entries({api:"API expuesta",perm:"Permiso",state:"Resultado",sample:"Muestra"})) {
    const dd = field("dd","");
    dd.id = id + "-" + key;
    if (key === "state") dd.setAttribute("role","status");
    v[key] = dd;
    dl.append(field("dt",label),dd);
  }
  a.append(dl);
  if (id === "camera") {
    const video = document.createElement("video"); video.playsInline=true; video.muted=true; video.hidden=true;
    v.video = video; a.append(video);
  }
  views[id] = v;
  result[id] = fresh(id);
  document.querySelector("#sensores").append(a);
  render(id);
}
function stopAll() {for(const id of [...active.keys()])end(id);}
document.querySelector("#detener").addEventListener("click",stopAll);
document.querySelector("#borrar").addEventListener("click",() => {
  stopAll();
  for(const id of Object.keys(spec)){result[id]=fresh(id);render(id);}
  document.querySelector("#aviso").textContent="Resultados borrados de esta página; no cambia los permisos del navegador.";
});
document.querySelector("#exportar").addEventListener("click",() => {
  const data={esquema:"olea.browser-diagnostic.v1", contexto_seguro:secure, resultados:result};
  const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)], {type:"application/json"}));
  const a=document.createElement("a"); a.href=url; a.download="olea-diagnostico.json";
  document.body.append(a);a.click();a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url),2000);
  document.querySelector("#aviso").textContent="Exportación generada localmente.";
});
win.addEventListener("pagehide",stopAll);
document.addEventListener("visibilitychange",() => {if(document.hidden)stopAll();});
