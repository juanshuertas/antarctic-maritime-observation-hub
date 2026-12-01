import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { openDB } from 'idb';
import exifr from 'exifr';
import { polarBed } from '../lib/polar-grid-point';

const REPO = 'juanshuertas/antarctic-maritime-observation-hub';
const BASE_PATH = 'research/olea_catalog/field_ground_truth';
const EXTENSIONS: Record<string,string> = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp','image/heic':'heic'};

async function base64(blob:Blob):Promise<string> {
  const bytes=new Uint8Array(await blob.arrayBuffer());
  let binary='';
  for(let i=0;i<bytes.length;i+=0x8000) binary+=String.fromCharCode(...bytes.subarray(i,i+0x8000));
  return btoa(binary);
}
async function putContent(token:string, path:string, content:string, message:string) {
  const response=await fetch(`https://api.github.com/repos/${REPO}/contents/${path}`,{method:'PUT',
    headers:{Authorization:`Bearer ${token}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28'},
    body:JSON.stringify({message,content,branch:'main'})});
  if(!response.ok) throw new Error(`GitHub ${response.status}`);
}
/** Direct publication through the GitHub REST API with a fine-grained PAT (contents: write on this repo only).
 *  The token lives only in component memory; it is never written to storage. */
async function publishToGitHub(token:string, entry:Entry) {
  const ext=EXTENSIONS[entry.photo.type] ?? 'jpg';
  const media=`media/fieldfly-${entry.id}.${ext}`;
  await putContent(token, `${BASE_PATH}/${media}`, await base64(entry.photo), `FieldFly: foto ${entry.id}`);
  const {fix,sha256}=entry;
  const feature={type:'Feature',id:entry.id,geometry:{type:'Point',coordinates:[fix.lon,fix.lat]},
    properties:{source:fix.source,altitude:fix.altitude,heading:fix.heading,timestamp:fix.timestamp,sha256,media}};
  await putContent(token, `${BASE_PATH}/records/fieldfly-${entry.id}.json`,
    await base64(new Blob([JSON.stringify(feature,null,2)])), `FieldFly: registro ${entry.id}`);
}

type Fix = {lat:number; lon:number; altitude:number|null; heading:number|null; source:'EXIF'|'GNSS'; timestamp:string|null};
type Entry = {id:string; fix:Fix; photo:File; sha256:string};
const db = () => openDB('olea-fieldfly',1,{upgrade(database){database.createObjectStore('observations',{keyPath:'id'});}});
const finite = (v:unknown):number|null => typeof v === 'number' && Number.isFinite(v) ? v : null;
function githubUrl(entry:Entry) {
  const {id,fix,sha256}=entry;
  const feature={type:'Feature',id,geometry:{type:'Point',coordinates:[fix.lon,fix.lat]},properties:{source:fix.source,altitude:fix.altitude,heading:fix.heading,timestamp:fix.timestamp,sha256}};
  const query=new URLSearchParams({filename:'fieldfly-'+id+'.json',value:JSON.stringify(feature,null,2)});
  return 'https://github.com/juanshuertas/antarctic-maritime-observation-hub/new/main/research/olea_catalog/field_ground_truth/records?'+query;
}
export default function FieldFly() {
  const [token,setToken]=useState(''), [published,setPublished]=useState<Record<string,boolean>>({}), [bed,setBed]=useState<number|null>(null);
  const [entries,setEntries]=useState<Entry[]>([]), [photo,setPhoto]=useState<File>(), [fix,setFix]=useState<Fix>(), [busy,setBusy]=useState(false), [message,setMessage]=useState('');
  useEffect(()=>{db().then(d=>d.getAll('observations')).then(setEntries).catch(()=>setMessage('No se pudo abrir el archivo local.'));},[]);
  useEffect(()=>{setBed(null);if(fix)void polarBed(fix.lat,fix.lon).then(v=>setBed(v?.bed??null)).catch(()=>{});},[fix]);
  async function publish(entry:Entry){
    if(!token){setMessage('Pega un token fine-grained con permiso contents:write sobre el repositorio.');return;}
    if(!navigator.onLine){setMessage('Sin conexión: la captura sigue en la cola local.');return;}
    setBusy(true);
    try{await publishToGitHub(token,entry);setPublished(old=>({...old,[entry.id]:true}));setMessage('Publicado en GitHub. Aparecerá en el mapa tras el despliegue de Pages.');}
    catch(error){setMessage('No se pudo publicar ('+(error as Error).message+'). Usa «Proponer en GitHub» como respaldo.');}
    finally{setBusy(false);}
  }
  async function select(file?:File) {
    setPhoto(file);setFix(undefined);setMessage('');
    if(!file)return;
    setBusy(true);
    try {
      const tags=await exifr.parse(file);
      if(finite(tags?.latitude)===null || finite(tags?.longitude)===null) throw new Error();
      const alt=finite(tags.GPSAltitude);
      setFix({lat:tags.latitude,lon:tags.longitude,altitude:alt===null?null:tags.GPSAltitudeRef===1?-alt:alt,heading:finite(tags.GPSImgDirection),source:'EXIF',timestamp:null});
    }catch{setMessage('La foto no contiene una posición GPS legible. Puedes registrar tu ubicación actual.');}
    finally{setBusy(false);}
  }
  function locate(){
    if(!navigator.geolocation){setMessage('GPS no disponible.');return;}
    setBusy(true);
    navigator.geolocation.getCurrentPosition(p=>{
      setFix({lat:p.coords.latitude,lon:p.coords.longitude,altitude:p.coords.altitude,heading:finite(p.coords.heading),source:'GNSS',timestamp:new Date(p.timestamp).toISOString()});
      setMessage('Ubicación actual del dispositivo.');setBusy(false);
    },()=>{setMessage('No se obtuvo permiso o señal GPS.');setBusy(false);},{enableHighAccuracy:true,timeout:15000});
  }
  async function save(){
    if(!photo || !fix)return;
    setBusy(true);
    try {
      const bytes=await crypto.subtle.digest('SHA-256',await photo.arrayBuffer());
      const entry={id:crypto.randomUUID(),fix,photo,sha256:Array.from(new Uint8Array(bytes),v=>v.toString(16).padStart(2,'0')).join('')};
      await (await db()).add('observations',entry);setEntries(old=>[entry,...old]);setPhoto(undefined);setFix(undefined);setMessage('Guardado en este dispositivo.');
    }catch{setMessage('No se pudo guardar la captura. Comprueba el espacio disponible.');}
    finally{setBusy(false);}
  }
  return <main className="mx-auto max-w-xl space-y-5 rounded-2xl bg-slate-950 p-6 text-white">
    <h1 className="text-2xl font-bold">OLEA FieldFly</h1>
    <label className="block">Fotografía de campo<input key={entries.length} type="file" accept="image/*" disabled={busy} onChange={e=>select(e.target.files?.[0])} className="mt-2 block"/></label>
    {photo && <button disabled={busy} onClick={locate}>Usar mi posición actual</button>}
    {fix && <p>{fix.source} · {fix.lat.toFixed(5)}°, {fix.lon.toFixed(5)}° · Altitud {fix.altitude??'—'} m · Rumbo {fix.heading??'—'}°</p>}
    {fix && bed!==null && <p data-testid="fieldfly-bed">Lecho IBCSO v2 (celda 100 km): {bed.toLocaleString('es-CO')} m</p>}
    {fix && photo && <button disabled={busy} onClick={save}>Guardar captura en este dispositivo</button>}
    <p role="status">{message}</p>
    {entries.length>0 && <section><h2>Capturas locales</h2><p className="text-sm">La propuesta por enlace comparte coordenadas y huella; la foto queda en el dispositivo. La publicación directa sube también la foto (con sus metadatos EXIF) al repositorio público.</p>
      <label className="block text-sm">Token GitHub fine-grained (opcional, solo en memoria)<input type="password" autoComplete="off" value={token} onChange={e=>setToken(e.target.value.trim())} className="mt-1 block w-full rounded bg-slate-900 px-2 py-1"/></label>
      <ul>{entries.map(entry=><li key={entry.id} className="my-3 space-x-3"><span>{entry.photo.name}</span>
        <Link to={'/observatory/?z=4&c='+entry.fix.lat+','+entry.fix.lon}>Inspeccionar punto</Link>
        <a href={githubUrl(entry)} target="_blank" rel="noreferrer">Proponer en GitHub</a>
        {token && <button disabled={busy||published[entry.id]} onClick={()=>publish(entry)}>{published[entry.id]?'Publicado':'Publicar'}</button>}</li>)}</ul></section>}
  </main>;
}
