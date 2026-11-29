import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { openDB } from 'idb';
import exifr from 'exifr';

type Fix = {lat:number; lon:number; altitude:number|null; heading:number|null; source:'EXIF'|'GNSS'; timestamp:string|null};
type Entry = {id:string; fix:Fix; photo:File; sha256:string};
const db = () => openDB('olea-fieldfly',1,{upgrade(database){database.createObjectStore('observations',{keyPath:'id'});}});
const finite = (v:unknown):number|null => typeof v === 'number' && Number.isFinite(v) ? v : null;
function githubUrl(entry:Entry) {
  const {id,fix,sha256}=entry;
  const feature={type:'Feature',id,geometry:{type:'Point',coordinates:[fix.lon,fix.lat]},properties:{source:fix.source,altitude:fix.altitude,heading:fix.heading,timestamp:fix.timestamp,sha256}};
  const query=new URLSearchParams({filename:'fieldfly-'+id+'.json',value:JSON.stringify(feature,null,2)});
  return 'https://github.com/juanshuertas/antarctic-maritime-observation-hub/new/main/research/olea_catalog/field_ground_truth?'+query;
}
export default function FieldFly() {
  const [entries,setEntries]=useState<Entry[]>([]), [photo,setPhoto]=useState<File>(), [fix,setFix]=useState<Fix>(), [busy,setBusy]=useState(false), [message,setMessage]=useState('');
  useEffect(()=>{db().then(d=>d.getAll('observations')).then(setEntries).catch(()=>setMessage('No se pudo abrir el archivo local.'));},[]);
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
    {fix && photo && <button disabled={busy} onClick={save}>Guardar captura en este dispositivo</button>}
    <p role="status">{message}</p>
    {entries.length>0 && <section><h2>Capturas locales</h2><p className="text-sm">Al proponer una captura en GitHub se comparten sus coordenadas y la huella del archivo. La fotografía permanece en este dispositivo.</p>
      <ul>{entries.map(entry=><li key={entry.id} className="my-3 space-x-3"><span>{entry.photo.name}</span>
        <Link to={'/observatory/?z=4&c='+entry.fix.lat+','+entry.fix.lon}>Inspeccionar punto</Link>
        <a href={githubUrl(entry)} target="_blank" rel="noreferrer">Proponer en GitHub</a></li>)}</ul></section>}
  </main>;
}
