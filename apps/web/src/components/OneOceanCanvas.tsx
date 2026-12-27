import { useEffect, useRef, useState } from 'react';

import './one-ocean.css';
import { drawHeat, inspectFields, type PolarScience } from './spilhaus-science';
import { assessLiveWhaleVesselRisk, assessLiveFaunaVesselRisk, WHALE_VESSEL_RISK_KM } from '../lib/live-spatial-feeds';
import {
  buildNavIndex, projectIndexed, buildFluidCorridor, seasonalVisibility, streakAt, streakTailDays, streakAlpha,
  streakPaleMix, advanceAnnualClock, paleColor, MAPPED_EARTH_STREAK, countByGuild, countBySpecies, type MultispeciesDoc, type FluidCorridor, type GuildCount, type SpeciesCount,
} from '../lib/fluid-migration-engine';
import {
  loadCurrentField, sampleReal, simulatedSecondsPerSecond, CurrentParticles, CURRENT_SPEED_BINS, CURRENT_SPEED_COLORS,
  type CurrentField, type CurrentFieldMeta,
} from '../lib/ocean-current-field';
import FluidWavePanel from './FluidWavePanel';

type XY = [number, number];
type Track = [string, number, number][];
interface Data {
  terrainFaces: number[][]; corridorCandidates: Record<string,string|null>; schematicRoutes: Record<string, XY[]>; half: number; nodes: number; tracks: Record<string, Track>;
  currents: [number, number, number, number, string, number][];
}
interface Atlas { layers: Record<string, XY[][]>; terrain: { samples: number[][] } }
const base = import.meta.env.BASE_URL + 'data/science/';
const liveOcean = import.meta.env.BASE_URL + 'data/live/ocean/';
const pole: XY = [-166880,-3341388];
const colors: Record<string,string> = { A:'#38BDF8', G:'#2DD4BF', C:'#F59E0B', D:'#FB7185', 'E/F':'#A78BFA' };
const regions: [string,number,number][] = [
  ['SOUTH AMERICA',-59,-16], ['NORTH AMERICA',-103,42], ['AFRICA',22,4], ['EUROPE',22,53],
  ['INDIA',79,22], ['ASIA',94,50], ['ALASKA',-151,64], ['ANTARCTICA',44,-82],
];
// Nombres de océanos (convención cartográfica de los mapas Spilhaus): [es, en, lon, lat].
const oceanNames: [string,string,number,number][] = [
  ['OCÉANO AUSTRAL','SOUTHERN OCEAN',-115,-62], ['OCÉANO AUSTRAL','SOUTHERN OCEAN',75,-58],
  ['OCÉANO PACÍFICO','PACIFIC OCEAN',-135,-12], ['OCÉANO ATLÁNTICO','ATLANTIC OCEAN',-18,-22],
  ['OCÉANO ÍNDICO','INDIAN OCEAN',78,-22], ['PASO DRAKE','DRAKE PASSAGE',-64,-58.5],
];
const dayMs=86400000;
const yearStart=Date.UTC(2001,0,1);
function annualDay(iso:string) {
  const month=Number(iso.slice(5,7)), day=Number(iso.slice(8,10));
  return (Date.UTC(2001,month-1,month===2?Math.min(28,day):day)-yearStart)/dayMs;
}
const radians = Math.PI / 180;

function geography(nav: Int16Array, n: number, half: number, x: number, y: number): XY | null {
  const u = (x/half+1)*(n-1)/2, v = (y/half+1)*(n-1)/2;
  const i=Math.floor(u), j=Math.floor(v);
  if (i<0 || j<0 || i>=n-1 || j>=n-1) return null;
  const vec=[0,0,0];
  for(let dy=0;dy<=1;dy++) for(let dx=0;dx<=1;dx++) {
    const k=3*((j+dy)*n+i+dx);
    if (!nav[k] && !nav[k+1] && !nav[k+2]) return null;
    const w=(dx?u-i:1-u+i)*(dy?v-j:1-v+j);
    for(let d=0;d<3;d++) vec[d]+=w*nav[k+d];
  }
  return [Math.atan2(vec[1],vec[0])/radians, Math.atan2(vec[2],Math.hypot(vec[0],vec[1]))/radians];
}

function project(nav: Int16Array,n:number,half:number,lon:number,lat:number):XY {
  if(lat===-90) return pole;
  const target=[Math.cos(lat*radians)*Math.cos(lon*radians),Math.cos(lat*radians)*Math.sin(lon*radians),Math.sin(lat*radians)];
  let best=-Infinity, index=0;
  for(let k=0;k<nav.length;k+=3) {
    const score=target[0]*nav[k]+target[1]*nav[k+1]+target[2]*nav[k+2];
    if(score>best){best=score;index=k/3;}
  }
  let x=((index%n)/(n-1)*2-1)*half, y=(Math.floor(index/n)/(n-1)*2-1)*half;
  const error=(a:number,b:number)=>{const p=geography(nav,n,half,a,b);return p ? Math.hypot(Math.sin((p[0]-lon)*radians/2)*2*Math.cos(lat*radians), (p[1]-lat)*radians) : Infinity;};
  for(let step=half/(n-1);step>4;step/=2){
    const cx=x,cy=y;let distance=error(x,y);
    for(const dx of [-step,0,step]) for(const dy of [-step,0,step]){
      const d=error(cx+dx,cy+dy);if(d<distance){distance=d;x=cx+dx;y=cy+dy;}
    }
  }
  return [x,y];
}

// Great-circle points between two lon/lat positions (spherical slerp), every ~stepKm.
function greatCircle(a: XY, b: XY, stepKm = 100): XY[] {
  const toVec=([lon,lat]:XY)=>[Math.cos(lat*radians)*Math.cos(lon*radians),Math.cos(lat*radians)*Math.sin(lon*radians),Math.sin(lat*radians)];
  const p=toVec(a), q=toVec(b);
  const omega=Math.acos(Math.max(-1,Math.min(1,p[0]*q[0]+p[1]*q[1]+p[2]*q[2])));
  const n=Math.max(1,Math.ceil(omega*6371/stepKm));
  if(omega<1e-9)return [b];
  const out:XY[]=[];
  for(let i=1;i<n;i++){
    const t=i/n, s1=Math.sin((1-t)*omega)/Math.sin(omega), s2=Math.sin(t*omega)/Math.sin(omega);
    const v=[s1*p[0]+s2*q[0],s1*p[1]+s2*q[1],s1*p[2]+s2*q[2]];
    out.push([Math.atan2(v[1],v[0])/radians,Math.atan2(v[2],Math.hypot(v[0],v[1]))/radians]);
  }
  return out;
}

export default function OneOceanCanvas({english, active, month, taxon}:{english:boolean;active:string[];month:number;taxon:string}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const [track,setTrack]=useState(''),[flow,setFlow]=useState(false),[z,setZ]=useState(0),[contours,setContours]=useState(false);
  const [names,setNames]=useState<string[]>([]),[detail,setDetail]=useState(''),[failed,setFailed]=useState(false);
  const [day,setDay]=useState(0),[playing,setPlaying]=useState(()=>!window.matchMedia('(prefers-reduced-motion: reduce)').matches),[speed,setSpeed]=useState(1);
  const [field,setField]=useState(false);
  const [routes,setRoutes]=useState(true);
  const [corridors,setCorridors]=useState(false);
  const [riskCount,setRiskCount]=useState<number|null>(null);
  // Fase 3: corredores de fluidos multiespecie (RAATD vía Quantarctica v4) -- filtro por
  // especie/gremio y alternancia entre ruta completa animada y vista fenológica mensual.
  const [multispecies,setMultispecies]=useState(false);
  const [speciesFilter,setSpeciesFilter]=useState('all');
  const [fluidView,setFluidView]=useState<'completo'|'fenologico'>('completo');
  const [guildCounts,setGuildCounts]=useState<GuildCount[]>([]);
  const [speciesCounts,setSpeciesCounts]=useState<SpeciesCount[]>([]);
  const [faunaRiskCount,setFaunaRiskCount]=useState<number|null>(null);
  const [currentMeta,setCurrentMeta]=useState<CurrentFieldMeta|null>(null);
  const [flowDays,setFlowDays]=useState<number|null>(null);
  const [archiveState,setArchiveState]=useState<'idle'|'ready'|'unavailable'>('idle');
  const [waveFluids,setWaveFluids]=useState(false);
  const breedingStocks=useRef<NonNullable<PolarScience["breeding_stocks"]>>({});
  const candidates=useRef<PolarScience["hypotheses"]>({});
  const observedDays=useRef<Record<string,Set<number>>>({});
  const today=new Intl.DateTimeFormat(english?'en-GB':'es-CO',{month:'short',day:'numeric',timeZone:'UTC'}).format(yearStart+day*dayMs);
  useEffect(()=>{
    if(!playing)return;
    const timer=window.setInterval(()=>setDay(d=>(d+1)%365),500/speed);
    return ()=>clearInterval(timer);
  },[playing,speed]);
  const skip=()=>{
    const dates=observedDays.current[track || '*'];
    if(!dates?.size)return;
    for(let offset=7;offset<372;offset++){
      const next=(day+offset)%365;
      if(dates.has(next)){setDay(next);return;}
    }
  };
  const opts=useRef({track,flow,z,contours,day,routes,field,active,month,taxon,corridors,multispecies,speciesFilter,fluidView,speed,playing});
  useEffect(()=>{opts.current={track,flow,z,contours,day,routes,field,active,month,taxon,corridors,multispecies,speciesFilter,fluidView,speed,playing};},[track,flow,z,contours,day,routes,field,active,month,taxon,corridors,multispecies,speciesFilter,fluidView,speed,playing]);
  useEffect(()=>{
    const el=canvas.current!, ctx=el.getContext('2d');
    if(!ctx) return;
    const abort=new AbortController();
    const get=async(name:string)=>{const r=await fetch(base+name,{signal:abort.signal});if(!r.ok)throw Error(name);return r;};
    let cleanup=()=>{};
    async function start(){
      const [data,atlas,bytes,img,relief,isobaths,science,fieldBytes]=await Promise.all([
        get('one_ocean_canvas.json?v=annual-1').then(r=>r.json() as Promise<Data>),
        get('spilhaus_atlas.json').then(r=>r.json() as Promise<Atlas>),
        get('one_ocean_nav.bin').then(r=>r.arrayBuffer()),
        get('one_ocean_land.png').then(r=>r.blob()).then(b=>createImageBitmap(b)),
        get('one_ocean_relief.png').then(r=>r.blob()).then(b=>createImageBitmap(b)),
        get('one_ocean_isobaths.json').then(r=>r.json() as Promise<XY[][]>),
        get("spilhaus_fields.json").then(r=>r.json() as Promise<PolarScience>),
        get("spilhaus_fields.bin").then(r=>r.arrayBuffer()),
      ]);
      if(abort.signal.aborted){img.close();relief.close();return;}
      const fields=new Int16Array(fieldBytes);
      const overlay=document.createElement("canvas");
      const outgoingHeat=document.createElement("canvas");
      const outgoingHeatCtx=outgoingHeat.getContext("2d")!;
      const blendedHeat=document.createElement("canvas");
      const blendedHeatCtx=blendedHeat.getContext("2d")!;
      const blendHeat=(progress:number)=>{
        if(blendedHeat.width!==overlay.width || blendedHeat.height!==overlay.height){
          blendedHeat.width=overlay.width;blendedHeat.height=overlay.height;
        }
        blendedHeatCtx.clearRect(0,0,blendedHeat.width,blendedHeat.height);
        blendedHeatCtx.save();
        // Add weighted premultiplied colors and alpha before compositing over the map.
        blendedHeatCtx.globalCompositeOperation='lighter';
        blendedHeatCtx.globalAlpha=1-progress;
        blendedHeatCtx.drawImage(outgoingHeat,0,0);
        blendedHeatCtx.globalAlpha=progress;
        blendedHeatCtx.drawImage(overlay,0,0);
        blendedHeatCtx.restore();
        return blendedHeat;
      };
      const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
      const heatFadeMs=280;
      let heatFadeStart=-Infinity;
      let heatViewport='';
      let motionTime=0;
      // Reloj anual fraccional de la física Mapped Earth (día del año, 0..365).
      let migrationDay=0;
      let lastFrameTime:number|undefined;
      const resetFrameTime=()=>{lastFrameTime=undefined;};
      const background=document.createElement("canvas");
      const backgroundCtx=background.getContext("2d")!;
      let backgroundKey="";
      const routeOverlay=document.createElement("canvas");
      const routeCtx=routeOverlay.getContext("2d")!;
      let routeKey="";
      let overlayKey="";
      const depthLines=new Path2D();
      for(const part of isobaths) part.forEach(([x,y],i)=>i?depthLines.lineTo(x,y):depthLines.moveTo(x,y));
      const nav=new Int16Array(bytes),{half,nodes}=data;
      let center:XY=pole,zoom=1.63,frame=0,dirty=true,previous='',w=0,h=0,scale=1;
      function read(){
        const q=new URLSearchParams(location.search), c=q.get('c')?.split(',').map(Number);
        center=c?.length===2 && c.every(Number.isFinite) && Math.abs(c[0])<=90 && Math.abs(c[1])<=180 ? project(nav,nodes,half,c[1],c[0]) : pole;
        zoom=q.has('z') && Number.isFinite(Number(q.get('z'))) ? Math.max(0,Math.min(10,Number(q.get('z')))) : 1.63;
        dirty=true;
      }
      function save(){
        const geo=geography(nav,nodes,half,...center);
        if(!geo)return;
        const url=new URL(location.href);
        url.searchParams.set('c',geo[1].toFixed(4)+','+geo[0].toFixed(4));
        url.searchParams.set('z',zoom.toFixed(2));history.replaceState(history.state,'',url);
      }
      type FieldPoint={id:string;geometry:{coordinates:XY};properties:{source:string}};
      let stations:{id:string;source:string;point:XY}[]=[];
      get('../field_observations_spilhaus.geojson').then(r=>r.json()).then(data=>{
        if(abort.signal.aborted)return;
        stations=data.features.map((f:FieldPoint)=>({id:f.id,source:f.properties.source,point:project(nav,nodes,half,...f.geometry.coordinates)}));dirty=true;
      }).catch(()=>{});
      const labels=regions.map(([name,lon,lat])=>({name,point:project(nav,nodes,half,lon,lat)}));
      const oceanLabels=oceanNames.map(([es,en,lon,lat])=>({name:english?en:es,point:project(nav,nodes,half,lon,lat)}));
      // Campo de corrientes SMOC: primero la copia diaria (job «currents» de ocean-forecasts.yml),
      // luego la estática de data/science/. Opcional: si faltan ambas, la capa vuelve a las 93
      // muestras de one_ocean_canvas.json.
      let currentField:CurrentField|null=null;
      loadCurrentField([{base:liveOcean,init:{cache:'no-cache'}},{base}],abort.signal).then(({meta,field,base:from})=>{
        if(abort.signal.aborted)return;
        currentField=field;setCurrentMeta(meta);
        el.dataset.currentField=String(meta.sample_count);
        el.dataset.currentFieldSource=from===liveOcean?'live':'science';dirty=true;
      }).catch(()=>{});
      const trail=document.createElement('canvas');
      const trailCtx=trail.getContext('2d')!;
      let trailKey='';
      let particles:CurrentParticles|null=null;
      let shownDays=-1;
      // Continuous RAATD corridors: every daily fix, with long gaps (150–1000 km) densified along
      // the great circle and projected to ESRI:54099. Tracks without fixes south of 50 S are dashed.
      let corridorPaths:{id:string;sector:string;inferred:boolean;path:Path2D;end:XY}[]=[];
      get('raatd_unassigned.json').then(r=>r.json()).then((unassigned:{resolved_low_confidence?:{id:string;sector:string}[]})=>{
        if(abort.signal.aborted)return;
        const inferred=new Map((unassigned.resolved_low_confidence??[]).map(t=>[t.id,t.sector]));
        corridorPaths=Object.entries(data.tracks).map(([id,points])=>{
          const path=new Path2D();const sorted=[...points].sort((a,b)=>a[0].localeCompare(b[0]));
          sorted.forEach(([,x,y],i)=>{
            if(!i){path.moveTo(x,y);return;}
            const [,a,b]=sorted[i-1];const gap=Math.hypot(x-a,y-b);
            if(gap>=1000000){path.moveTo(x,y);return;}
            if(gap>150000){
              const ga=geography(nav,nodes,half,a,b),gb=geography(nav,nodes,half,x,y);
              if(ga&&gb)for(const [lon,lat] of greatCircle(ga,gb))path.lineTo(...project(nav,nodes,half,lon,lat));
            }
            path.lineTo(x,y);
          });
          const last=sorted[sorted.length-1];
          return {id,sector:science.hypotheses[id]?.[0] ?? inferred.get(id) ?? '',inferred:inferred.has(id),path,end:[last[1],last[2]] as XY};
        });
        el.dataset.corridors=String(corridorPaths.length);el.dataset.inferredCorridors=String(inferred.size);dirty=true;
      }).catch(()=>{});
      // Fase 2/3: corredores de fluidos multiespecie reales (RAATD vía Quantarctica v4,
      // scripts/build_multispecies_migrations.py). project() es O(nav.length) por punto --
      // demasiado lento para 45k+ fijos uno a uno, así que se siembra con un índice espacial
      // construido una sola vez sobre la misma malla real (ver buildNavIndex): el resultado
      // es matemáticamente idéntico a project(), solo más rápido de calcular en lote.
      const navIndex=buildNavIndex(nav);
      const projectFn=(lon:number,lat:number):XY=>projectIndexed(nav,nodes,half,lon,lat,navIndex,(x,y)=>geography(nav,nodes,half,x,y));
      const archivePaths:Path2D[]=[];
      let archiveRequested=false;
      type OrbitFeature={geometry?:{type?:string;coordinates?:unknown};properties?:{status?:string}};
      function loadArchive(){
        archiveRequested=true;
        get('olea_orbits_archive_20261218.geojson').then(r=>r.json()).then((doc:{features?:OrbitFeature[]})=>{
          if(abort.signal.aborted)return;
          if(!Array.isArray(doc.features)||doc.features.length>50)throw new Error('Archived orbit features');
          for(const f of doc.features){
            if(f.geometry?.type!=='LineString'||!Array.isArray(f.geometry.coordinates))continue;
            if(f.geometry.coordinates.length>800)continue;
            const path=new Path2D();
            let last:XY|null=null, drawn=false;
            for(const pair of f.geometry.coordinates){
              if(!Array.isArray(pair)||pair.length!==2||!pair.every(Number.isFinite)||Math.abs(pair[0])>180||pair[1]<-90||pair[1]>-48){last=null;continue;}
              const point=projectFn(pair[0],pair[1]);
              if(!point.every(Number.isFinite)){last=null;continue;}
              // Do not bridge a discontinuity of the Spilhaus projection.
              if(last&&Math.hypot(point[0]-last[0],point[1]-last[1])<=2000000){path.lineTo(...point);drawn=true;}
              else path.moveTo(...point);
              last=point;
            }
            if(drawn)archivePaths.push(path);
          }
          setArchiveState(archivePaths.length?'ready':'unavailable');
          dirty=true;
        }).catch(()=>{if(!abort.signal.aborted)setArchiveState('unavailable');});
      }
      let fluidCorridors:{corridor:FluidCorridor;paths:Path2D[];observations:XY[]}[]=[];
      let visibleCorridors=fluidCorridors;
      let visibleFilter='';
      let visibleSource=fluidCorridors;
      get('multispecies_migrations.json').then(r=>r.json() as Promise<MultispeciesDoc>).then(doc=>{
        if(abort.signal.aborted)return;
        fluidCorridors=doc.individuals.map(individual=>{
          const projected=new Map<string,XY>();
          const projectFix=(lon:number,lat:number):XY=>{
            const key=lon+','+lat;
            const point=projected.get(key) ?? projectFn(lon,lat);
            projected.set(key,point);
            return point;
          };
          const observations=individual.path.map(({lon,lat})=>projectFix(lon,lat));
          const corridor=buildFluidCorridor(individual,projectFix,4);
          const paths=corridor.segments.map(segment=>{
            const p=new Path2D();segment.curve.forEach(([x,y],i)=>i?p.lineTo(x,y):p.moveTo(x,y));return p;
          });
          return {corridor,paths,observations};
        });
        setGuildCounts(countByGuild(doc));setSpeciesCounts(countBySpecies(doc));
        el.dataset.fluidCorridors=String(fluidCorridors.length);dirty=true;
      }).catch(()=>{});
      let riskPoints:{point:XY;label:string}[]=[];
      let lastRiskMode=opts.current.multispecies;
      const refreshRisk=()=>(opts.current.multispecies ? assessLiveFaunaVesselRisk().then(result=>({
        count:result.risks.length,
        points:result.risks.map(r=>({point:project(nav,nodes,half,r.coordinates[0],r.coordinates[1]),label:`${r.speciesCommonEs} · ${r.vessel} · ${r.distanceKm} km · ${r.exposureLevel}`})),
      })) : assessLiveWhaleVesselRisk().then(result=>({
        count:result.risks.length,
        points:result.risks.map(r=>({point:project(nav,nodes,half,r.coordinates[0],r.coordinates[1]),label:`${r.vessel} · ${r.distanceKm} km`})),
      }))).then(result=>{
        if(abort.signal.aborted)return;
        riskPoints=result.points;
        el.dataset.whaleVesselRisks=String(riskPoints.length);setRiskCount(result.count);
        if(opts.current.multispecies)setFaunaRiskCount(result.count);
        dirty=true;
      }).catch(()=>{setRiskCount(null);setFaunaRiskCount(null);});
      void refreshRisk();
      const riskTimer=window.setInterval(()=>{void refreshRisk();},60000);
      const dates:Record<string,Set<number>>={'*':new Set()};
      for(const [id,points] of Object.entries(data.tracks)){
        dates[id]=new Set(points.map(([d])=>annualDay(d)));
        for(const d of dates[id])dates['*'].add(d);
      }
      observedDays.current=dates;candidates.current=science.hypotheses;breedingStocks.current=science.breeding_stocks ?? {};
      read();setNames(Object.keys(data.tracks).sort());
      const lines=Object.entries(atlas.layers).map(([name,parts])=>{
        const path=new Path2D(); for(const part of parts)part.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));return {name,path};
      });
      const xy=(x:number,y:number):XY=>[w/2+(x-center[0])*scale,h/2-(y-center[1])*scale];
      function draw(frameTime:number){
        const {track,flow,z,contours,day,routes,field,active,month,taxon,corridors,multispecies,speciesFilter,fluidView,speed,playing}=opts.current;
        const showArchive=active.includes('polar_satellites');
        if(showArchive&&!archiveRequested)loadArchive();
        if(multispecies!==lastRiskMode){lastRiskMode=multispecies;void refreshRisk();}
        const animate=!reducedMotion.matches;
        // El control de día avanza 1 día cada 500/speed ms: el reloj fluido usa la misma tasa.
        const daysPerSecond=2*speed;
        const fluidAnimated=multispecies && fluidView==='completo' && animate && playing;
        const delta=document.hidden || lastFrameTime===undefined?0:Math.max(0,frameTime-lastFrameTime);
        if(animate && flow)motionTime+=delta;
        // Resincroniza con el control de día al pausar, arrastrar el deslizador o desfasarse.
        if(!fluidAnimated || Math.abs(((migrationDay-day+365+182.5)%365)-182.5)>1.5)migrationDay=day;
        else migrationDay=advanceAnnualClock(migrationDay,delta,daysPerSecond);
        lastFrameTime=document.hidden?undefined:frameTime;
        const time=animate?motionTime:0;
        const key=track+'|'+flow+'|'+z+'|'+contours+'|'+day+'|'+routes+'|'+field+'|'+active.join(',')+'|'+month+'|'+taxon+'|'+corridors+'|'+multispecies+'|'+speciesFilter+'|'+fluidView+'|'+animate;
        if(dirty||key!==previous||(flow && animate)||fluidAnimated||Number.isFinite(heatFadeStart)){
          const c=ctx!; previous=key;dirty=false;w=el.clientWidth;h=el.clientHeight;
          const dpr=Math.min(window.devicePixelRatio||1,3);
          if(el.width!==Math.round(w*dpr)||el.height!==Math.round(h*dpr)){el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);}
          scale=Math.max(w,h)/(2*half)*2**(zoom-1.63);
          c.setTransform(dpr,0,0,dpr,0,0);
          const nextBackgroundKey=JSON.stringify([center,zoom,w,h,dpr,z,contours]);
          if(nextBackgroundKey!==backgroundKey){
            backgroundKey=nextBackgroundKey;
            background.width=el.width;
            background.height=el.height;
            const base=backgroundCtx;
            base.setTransform(dpr,0,0,dpr,0,0);base.fillStyle='#07182b';base.fillRect(0,0,w,h);
            const [left,top]=xy(-half,half);
            base.drawImage(img,left,top,2*half*scale,2*half*scale);
            base.globalAlpha=.85;base.drawImage(relief,left,top,2*half*scale,2*half*scale);base.globalAlpha=1;
            base.save();base.translate(w/2-center[0]*scale,h/2+center[1]*scale);base.scale(scale,-scale);
            for(const {name,path} of lines){base.strokeStyle=name.includes('graticules')?'rgba(148,197,233,.07)':name.includes('ice')?'#9cc7da66':'rgba(120,205,240,.38)';base.lineWidth=(name.includes('graticules')?.6:name.includes('coast')?1.1:1)/scale;base.stroke(path);}
            if(contours){base.strokeStyle='#b4efff99';base.lineWidth=.65/scale;base.stroke(depthLines);}
            base.restore();
            // Viñeta en pantalla (no es dato): oscurece los bordes para que el océano central respire.
            const vignette=base.createRadialGradient(w/2,h/2,Math.min(w,h)*.35,w/2,h/2,Math.hypot(w,h)*.62);
            vignette.addColorStop(0,'rgba(3,10,18,0)');vignette.addColorStop(1,'rgba(3,10,18,.55)');
            base.fillStyle=vignette;base.fillRect(0,0,w,h);
            if(z){
              // Connect measured grid neighbors, leaving unsampled areas open.
              const samples=atlas.terrain.samples;
              for(const face of data.terrainFaces){
                const sample=samples[face[0]];
                const depth=Math.max(0,Math.min(1,1+sample[2]/5500));
                const light=Math.min(1.25,Math.max(.75,1+12*(sample[7]-sample[8])));
                base.fillStyle=`rgb(${Math.round((9+29*depth)*light)},${Math.round((40+75*depth)*light)},${Math.round((67+94*depth)*light)})`;
                base.beginPath();
                face.forEach((index,i)=>{
                  const [px,py,bed]=samples[index], [x,y]=xy(px,py+bed*z);
                  if(i)base.lineTo(x,y);else base.moveTo(x,y);
                });
                base.closePath();base.fill();
              }
            }
          }
          if(w && h)c.drawImage(background,0,0,w,h);
          const viewportKey=JSON.stringify([center,zoom,w,h]);
          const heatKey=JSON.stringify([viewportKey,active,month,taxon]);
          if(heatKey!==overlayKey){
            if(animate && viewportKey===heatViewport && w && h){
              const previousAlpha=Math.min(1,(frameTime-heatFadeStart)/heatFadeMs);
              const previousHeat=previousAlpha===1?overlay:blendHeat(previousAlpha);
              outgoingHeat.width=overlay.width;outgoingHeat.height=overlay.height;
              outgoingHeatCtx.drawImage(previousHeat,0,0);
              heatFadeStart=frameTime;
            }else heatFadeStart=-Infinity;
            heatViewport=viewportKey;
            overlayKey=heatKey;
            overlay.width=w;overlay.height=h;
            drawHeat(overlay.getContext('2d')!,science,active,month,taxon,xy,w,h);
            el.dataset.heatmaps=active.filter(k=>k in science.layers).join(',');
          }
          if(w && h){
            const progress=animate?Math.min(1,(frameTime-heatFadeStart)/heatFadeMs):1;
            if(progress<1)c.drawImage(blendHeat(progress),0,0);
            else{
              heatFadeStart=-Infinity;
              c.drawImage(overlay,0,0);
            }
          }
          if(corridors){
            c.save();c.translate(w/2-center[0]*scale,h/2+center[1]*scale);c.scale(scale,-scale);
            for(const corridor of corridorPaths){
              c.strokeStyle=colors[corridor.sector] ?? '#eff6ff';c.globalAlpha=corridor.inferred?.95:.6;
              c.lineWidth=(corridor.inferred?1.6:1.1)/scale;c.setLineDash(corridor.inferred?[7/scale,5/scale]:[]);c.stroke(corridor.path);
            }
            c.restore();c.save();c.font='10px system-ui';c.fillStyle='#e9d5ff';
            for(const corridor of corridorPaths)if(corridor.inferred){const [ex,ey]=xy(...corridor.end);c.fillText((english?'low confidence · ':'baja confianza · ')+corridor.sector,ex+6,ey);}
            c.restore();
          }
          if(multispecies){
            if(visibleSource!==fluidCorridors || visibleFilter!==speciesFilter){
              visibleSource=fluidCorridors;
              visibleFilter=speciesFilter;
              visibleCorridors=fluidCorridors.filter(({corridor})=>
                speciesFilter==='all'||corridor.speciesCode===speciesFilter||corridor.guild===speciesFilter);
            }
            const visible=visibleCorridors;
            const fullView=fluidView==='completo';
            const nextRouteKey=JSON.stringify([center,zoom,w,h,dpr,speciesFilter,fluidView,fluidCorridors.length]);
            if(nextRouteKey!==routeKey && w && h){
              routeKey=nextRouteKey;
              routeOverlay.width=el.width;routeOverlay.height=el.height;
              routeCtx.setTransform(dpr,0,0,dpr,0,0);
              routeCtx.translate(w/2-center[0]*scale,h/2+center[1]*scale);routeCtx.scale(scale,-scale);
              const markers=new Map<string,Path2D>();
              let observationCount=0;
              for(const {corridor,paths,observations} of visible){
                // Capa base tenue: el movimiento (estelas) lleva la lectura, como en Mapped Earth.
                const opacity=corridor.confidenceLow?.09:.13;
                routeCtx.globalAlpha=fullView?opacity:opacity*.28;
                routeCtx.strokeStyle=corridor.color;routeCtx.lineWidth=1/scale;
                routeCtx.setLineDash(corridor.confidenceLow?[6/scale,4/scale]:[]);
                for(const path of paths)routeCtx.stroke(path);
                if(fullView){
                  const markerPath=markers.get(corridor.color) ?? new Path2D();
                  markers.set(corridor.color,markerPath);
                  const d=1.65/scale;
                  for(const [x,y] of observations)markerPath.rect(x-d/2,y-d/2,d,d);
                  observationCount+=observations.length;
                }
              }
              routeCtx.globalAlpha=.3;
              for(const [color,points] of markers){
                routeCtx.fillStyle=color;
                routeCtx.fill(points);
              }
              el.dataset.migrationParticles=String(observationCount);
            }
            if(w && h)c.drawImage(routeOverlay,0,0,w,h);
            c.save();c.translate(w/2-center[0]*scale,h/2+center[1]*scale);c.scale(scale,-scale);
            if(fullView){
              // Física Mapped Earth: cada individuo está donde dicen sus fechas reales en el
              // ciclo anual; la estela son posiciones pasadas suyas, agrupadas por color y
              // muestra para dibujar todo con ~6 trazos por especie.
              const tailDays=streakTailDays(daysPerSecond);
              const samples=MAPPED_EARTH_STREAK.samples;
              const heads=new Map<string,Path2D>(),tails=new Map<string,Path2D[]>();
              const headRadius=Math.max(1.6,Math.min(3.2,1.1+zoom*.4))/scale;
              let activeHeads=0;
              for(const {corridor} of visible){
                const streak=streakAt(corridor,migrationDay,tailDays);
                if(!streak)continue;
                const [hx,hy]=xy(...streak.head);
                if(hx<-24||hx>w+24||hy<-24||hy>h+24)continue;
                activeHeads++;
                let tailPaths=tails.get(corridor.color);
                if(!tailPaths){tailPaths=Array.from({length:samples},()=>new Path2D());tails.set(corridor.color,tailPaths);}
                let prev=streak.head;
                streak.tail.forEach((point,k)=>{tailPaths![k].moveTo(prev[0],prev[1]);tailPaths![k].lineTo(point[0],point[1]);prev=point;});
                const headPath=heads.get(corridor.color) ?? new Path2D();
                heads.set(corridor.color,headPath);
                headPath.moveTo(streak.head[0]+headRadius,streak.head[1]);
                headPath.arc(streak.head[0],streak.head[1],headRadius,0,2*Math.PI);
              }
              c.lineCap='round';c.lineWidth=1.25/scale;
              for(const [color,paths] of tails)paths.forEach((path,k)=>{
                const v=(k+.5)/samples;
                c.globalAlpha=streakAlpha(v);c.strokeStyle=paleColor(color,streakPaleMix(v));c.stroke(path);
              });
              c.globalAlpha=MAPPED_EARTH_STREAK.headAlpha;
              for(const [color,path] of heads){c.fillStyle=color;c.fill(path);}
              el.dataset.migrationHeads=String(activeHeads);
              el.dataset.migrationClock=migrationDay.toFixed(2);
            } else {
              // Vista fenológica mensual: cada fijo real se desvanece de entrada/salida con
              // seasonalVisibility() (smoothstep) en vez de un corte duro, para que el
              // corredor "crezca" y se encoja orgánicamente con el día del año.
              for(const {corridor} of visible){
                c.strokeStyle=corridor.color;c.fillStyle=corridor.color;
                for(const segment of corridor.segments){
                  for(let i=1;i<segment.rawFixes.length;i++){
                    const prev=segment.rawFixes[i-1],cur=segment.rawFixes[i];
                    const alpha=seasonalVisibility(cur.julianDay,day);
                    if(alpha<=0)continue;
                    c.globalAlpha=alpha;c.lineWidth=1.3/scale;
                    c.beginPath();c.moveTo(...prev.xy);c.lineTo(...cur.xy);c.stroke();
                    c.beginPath();c.arc(cur.xy[0],cur.xy[1],1.8/scale,0,2*Math.PI);c.fill();
                  }
                }
              }
            }
            c.globalAlpha=1;c.restore();
          }
          if(riskPoints.length){
            c.save();c.strokeStyle='#ff4d4f';c.fillStyle='#ff4d4f';c.lineWidth=2;c.font='10px system-ui';
            for(const risk of riskPoints){const [rx,ry]=xy(...risk.point);c.beginPath();c.arc(rx,ry,8,0,2*Math.PI);c.stroke();c.fillText(risk.label,rx+10,ry-6);}
            c.restore();
          }
          if(field)for(const station of stations){
            const [sx,sy]=xy(...station.point);c.fillStyle='#ffe276';c.strokeStyle='#182530';
            c.beginPath();c.arc(sx,sy,5,0,2*Math.PI);c.fill();c.stroke();
          }
          function segment(ax:number,ay:number,bx:number,by:number,color:string,phase:number){
            const a=xy(ax,ay),b=xy(bx,by);c.strokeStyle=color;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke();
            c.fillStyle=color;c.beginPath();c.arc(a[0]+(b[0]-a[0])*phase,a[1]+(b[1]-a[1])*phase,1.7,0,2*Math.PI);c.fill();
          }
          if(routes){
            // A seasonal illustration, independent of the observation timestamps.
            const progress=day<119?0:day<196?(day-119)/77:day<244?1:day<305?1-(day-244)/61:0;
            for(const [stock,path] of Object.entries(data.schematicRoutes)){
              const index=Math.round(progress*(path.length-1)), direction=day>=244?-1:1;
              const head=xy(...path[index]);
              c.save();c.lineWidth=1.4;c.strokeStyle=colors[stock];
              for(let age=1;age<=18;age++){
                const i=index-(age-1)*direction,j=i-direction;
                if(!path[i]||!path[j]||Math.hypot(path[i][0]-path[j][0],path[i][1]-path[j][1])>1000000)break;
                c.globalAlpha=(1-age/19)*.9;c.beginPath();c.moveTo(...xy(...path[i]));c.lineTo(...xy(...path[j]));c.stroke();
              }
              if(progress===0){c.globalAlpha=.45;c.beginPath();c.arc(...head,3+(day%14)/2,0,Math.PI*2);c.stroke();}
              c.globalAlpha=1;c.fillStyle=colors[stock];c.beginPath();c.arc(...head,3,0,Math.PI*2);c.fill();
              if(stock==='G'){const end=xy(...path[path.length-1]);c.strokeRect(end[0]-3,end[1]-3,6,6);c.font='11px system-ui';c.fillText('Colombia',end[0]+7,end[1]);}
              c.restore();
            }
          }
          if(!flow)trailKey='';
          if(flow && currentField && w && h){
            // Física del agua: trazadores advectados (RK2) por el campo SMOC congelado de una hora.
            // Cada partícula vive 2–5 s de animación; la estela es el desvanecimiento del lienzo.
            const field=currentField;
            const bounds:[number,number,number,number]=[
              Math.max(-half,center[0]-w/2/scale),Math.max(-half,center[1]-h/2/scale),
              Math.min(half,center[0]+w/2/scale),Math.min(half,center[1]+h/2/scale),
            ];
            const rate=simulatedSecondsPerSecond(scale);
            const rawDays=rate/86400, days=rawDays>=10?Math.round(rawDays):Math.round(rawDays*10)/10;
            if(days!==shownDays){shownDays=days;setFlowDays(days);}
            const viewKey=JSON.stringify([center,zoom,w,h,dpr,animate]);
            if(viewKey!==trailKey){
              trailKey=viewKey;trail.width=el.width;trail.height=el.height;
              particles=new CurrentParticles(animate?Math.round(Math.min(4500,Math.max(1200,w*h/220))):1800);
              particles.seed(field,bounds);
              if(!animate){
                // Sin movimiento: líneas de corriente estáticas de ~1,5 s de animación equivalente.
                trailCtx.setTransform(dpr,0,0,dpr,0,0);trailCtx.lineCap='round';trailCtx.lineWidth=1.1;
                const steps=16;
                for(let s=0;s<steps;s++){
                  particles.step(field,1.5/steps,rate,bounds,2/scale);
                  const paths=CURRENT_SPEED_COLORS.map(()=>new Path2D());
                  for(let k=0;k<particles.count;k++){
                    if(!particles.alive[k]||particles.age[k]===0)continue;
                    const [ax,ay]=xy(particles.px[k],particles.py[k]),[bx,by]=xy(particles.x[k],particles.y[k]);
                    paths[particles.bin[k]].moveTo(ax,ay);paths[particles.bin[k]].lineTo(bx,by);
                  }
                  trailCtx.globalAlpha=.25+.65*s/steps;
                  paths.forEach((path,b)=>{trailCtx.strokeStyle=CURRENT_SPEED_COLORS[b];trailCtx.stroke(path);});
                }
              }
            }
            if(animate && particles){
              const dtAnim=delta/1000;
              trailCtx.setTransform(1,0,0,1,0,0);
              trailCtx.globalCompositeOperation='destination-in';
              trailCtx.fillStyle=`rgba(0,0,0,${Math.pow(.9,dtAnim*60).toFixed(3)})`;
              trailCtx.fillRect(0,0,trail.width,trail.height);
              trailCtx.globalCompositeOperation='source-over';
              particles.step(field,dtAnim,rate,bounds,2/scale);
              const paths=CURRENT_SPEED_COLORS.map(()=>new Path2D());
              for(let k=0;k<particles.count;k++){
                if(!particles.alive[k]||(particles.px[k]===particles.x[k]&&particles.py[k]===particles.y[k]))continue;
                const [ax,ay]=xy(particles.px[k],particles.py[k]),[bx,by]=xy(particles.x[k],particles.y[k]);
                paths[particles.bin[k]].moveTo(ax,ay);paths[particles.bin[k]].lineTo(bx,by);
              }
              trailCtx.setTransform(dpr,0,0,dpr,0,0);trailCtx.lineCap='round';trailCtx.lineWidth=1.15;trailCtx.globalAlpha=.92;
              paths.forEach((path,b)=>{trailCtx.strokeStyle=CURRENT_SPEED_COLORS[b];trailCtx.stroke(path);});
            }
            c.drawImage(trail,0,0,w,h);
            el.dataset.currentParticles=String(particles?.count ?? 0);
          }else if(flow){
            // Respaldo sin campo SMOC: 93 muestras puntuales de one_ocean_canvas.json.
            // The projected endpoints encode a geodesic bearing with a 100 km reference length.
            // Integrate each frozen sample independently for up to 24 simulated hours.
            c.save();
            c.fillStyle='#62e6db';
            c.strokeStyle='#62e6db';
            const elapsedHours=time/500;
            for(const [x,y,u,v,,speedKmH] of data.currents){
              const [sx,sy]=xy(x,y);
              const [ex,ey]=xy(u,v);
              const vx=(ex-sx)*speedKmH/100,vy=(ey-sy)*speedKmH/100;
              c.globalAlpha=.58;
              c.fillRect(sx-1,sy-1,2,2);
              if(!animate){
                c.beginPath();c.moveTo(sx,sy);c.lineTo(sx+vx*24,sy+vy*24);c.stroke();
                continue;
              }
              for(let i=0;i<3;i++){
                const hours=(elapsedHours+i*8)%24;
                const tail=Math.max(0,hours-4);
                const fade=Math.min(1,hours/2,(24-hours)/3);
                const opacity=fade*fade*(3-2*fade);
                c.globalAlpha=opacity*.42;
                c.lineWidth=1;
                c.beginPath();
                c.moveTo(sx+vx*tail,sy+vy*tail);
                c.lineTo(sx+vx*hours,sy+vy*hours);
                c.stroke();
                c.globalAlpha=opacity*.93;
                c.fillRect(sx+vx*hours-1.4,sy+vy*hours-1.4,2.8,2.8);
              }
            }
            c.restore();
            el.dataset.currentSamples=String(data.currents.length);
          }
          if(showArchive&&archivePaths.length){
            c.save();c.translate(w/2-center[0]*scale,h/2+center[1]*scale);c.scale(scale,-scale);
            c.lineWidth=1.2/scale;c.setLineDash([3/scale,3/scale]);c.strokeStyle='rgba(216,169,255,.77)';
            for(const path of archivePaths)c.stroke(path);
            c.restore();
          }
          el.dataset.archiveOrbitPaths=String(showArchive?archivePaths.length:0);
          // Rótulos encima de las capas animadas: océanos en cursiva espaciada, continentes en versalitas.
          c.save();
          c.textAlign='center';c.textBaseline='middle';
          const placed:XY[]=[];
          const halo=(text:string,x:number,y:number)=>{c.strokeText(text,x,y);c.fillText(text,x,y);};
          c.lineJoin='round';c.strokeStyle='rgba(5,17,27,.75)';c.lineWidth=3;
          c.font='italic 500 11px system-ui';(c as CanvasRenderingContext2D&{letterSpacing?:string}).letterSpacing='2.5px';
          c.fillStyle='rgba(125,196,222,.62)';
          for(const {name,point} of oceanLabels){
            const [x,y]=xy(...point);
            if(x<60||x>w-60||y<16||y>h-16||placed.some(([a,b])=>Math.abs(a-x)<140&&Math.abs(b-y)<18))continue;
            placed.push([x,y]);halo(name,x,y);
          }
          c.font='600 10px system-ui';(c as CanvasRenderingContext2D&{letterSpacing?:string}).letterSpacing='1.5px';
          c.fillStyle='#a9c6d4';
          for(const {name,point} of labels){
            const [x,y]=xy(...point);
            if(x<35||x>w-35||y<14||y>h-14||placed.some(([a,b])=>Math.abs(a-x)<75&&Math.abs(b-y)<15))continue;
            placed.push([x,y]);halo(name,x,y);
          }
          c.restore();
          for(const [id,points] of Object.entries(data.tracks)){
            if(track!=='*' && id!==track)continue;
            for(let i=1;i<points.length;i++){
              const [iso,x,y]=points[i], [prev,a,b]=points[i-1];
              const age=(day-annualDay(iso)+365)%365;
              if(age>20 || Date.parse(iso)-Date.parse(prev)!==dayMs || Math.hypot(x-a,y-b)>=1000000)continue;
              c.globalAlpha=1-age/22;segment(a,b,x,y,colors[science.hypotheses[id]?.[0] ?? ''] ?? '#eff6ff',1);c.globalAlpha=1;
            }
          }
        }
        frame=requestAnimationFrame(draw);
      }
      let drag:{x:number;y:number;start:XY;id:number}|null=null;
      const down=(e:PointerEvent)=>{drag={x:e.clientX,y:e.clientY,start:center,id:e.pointerId};el.setPointerCapture(e.pointerId);};
      const move=(e:PointerEvent)=>{if(!drag||drag.id!==e.pointerId)return; const next:XY=[drag.start[0]-(e.clientX-drag.x)/scale,drag.start[1]+(e.clientY-drag.y)/scale];if(geography(nav,nodes,half,...next)){center=next;dirty=true;}};
      const up=(e:PointerEvent)=>{if(!drag || drag.id!==e.pointerId)return;
        if(Math.hypot(e.clientX-drag.x,e.clientY-drag.y)<4){
          const rect=el.getBoundingClientRect(),x=center[0]+(e.clientX-rect.left-w/2)/scale,y=center[1]-(e.clientY-rect.top-h/2)/scale;
          const geo=geography(nav,nodes,half,x,y);const result=inspectFields(science,fields,x,y,english,geo);
          const station=opts.current.field && stations.find(s=>Math.hypot(s.point[0]-x,s.point[1]-y)*scale<10);
          const water=opts.current.flow && currentField ? sampleReal(currentField,x,y) : null;
          const waterText=water ? (english?'Surface current ':'Corriente superficial ')+water.speed.toFixed(2).replace('.',english?'.':',')+' m/s '+(english?'toward ':'hacia ')+Math.round(water.toward)+'° · ' : '';
          setDetail(geo ? (station ? station.id+' · '+station.source+' · ' : '')+geo[1].toFixed(2)+'°, '+geo[0].toFixed(2)+'° · ESRI:54099 '+Math.round(x)+', '+Math.round(y)+' m · '+waterText+(result || (english?'Outside sampled coverage':'Fuera de la cobertura muestreada')):'');
        } else save(); drag=null;
      };
      const cancel=()=>{drag=null;};
      const wheel=(e:WheelEvent)=>{e.preventDefault();zoom=Math.min(10,Math.max(0,zoom-Math.sign(e.deltaY)*.25));dirty=true;save();};
      const keydown=(e:KeyboardEvent)=>{if(e.key==='+'||e.key==='-'){zoom=Math.max(0,Math.min(10,zoom+(e.key==='+'?.5:-.5)));dirty=true;save();}};
      const observer=new ResizeObserver(()=>{dirty=true;});observer.observe(el);
      el.addEventListener('wheel',wheel,{passive:false});el.addEventListener('keydown',keydown);el.addEventListener('pointerdown',down);el.addEventListener('pointermove',move);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',cancel);window.addEventListener('popstate',read);
      frame=requestAnimationFrame(draw);el.dataset.ready='true';
      document.addEventListener('visibilitychange',resetFrameTime);
      cleanup=()=>{document.removeEventListener('visibilitychange',resetFrameTime);clearInterval(riskTimer);observer.disconnect();img.close();relief.close();cancelAnimationFrame(frame);el.removeEventListener('wheel',wheel);el.removeEventListener('keydown',keydown);el.removeEventListener('pointerdown',down);el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);el.removeEventListener('pointercancel',cancel);window.removeEventListener('popstate',read);};
    }
    start().catch(()=>{if(!abort.signal.aborted)setFailed(true);});
    return ()=>{abort.abort();cleanup();};
  },[english]);
  const stockEvidence = breedingStocks.current[track];
  return <section className="absolute inset-0 bg-[#05111b]" aria-label="Spilhaus One-Ocean">
    <canvas ref={canvas} tabIndex={0} aria-label="Spilhaus One-Ocean ESRI:54099" className="block w-full h-full touch-none cursor-grab"/>
    {active.includes('polar_satellites') && archiveState!=='idle' && <p role="status" className="absolute top-11 right-3 z-[230] max-w-[18rem] rounded-full border border-violet-500/40 bg-[#071923f5] px-3 py-1 text-xs text-violet-100">
      {archiveState==='ready'?(english?'SGP4 archive · 18 Dec 2026, 06:00–12:00 UTC · not live':'Archivo SGP4 · 18 dic 2026, 06:00–12:00 UTC · no en vivo'):(english?'Archived orbits unavailable':'Órbitas de archivo no disponibles')}
    </p>}
    <div className="one-ocean-hud"><details className="ocean-glass ocean-settings">
      <summary>{english?'Ocean layers':'Capas oceánicas'}</summary>
      <label className="block py-2">RAATD · {english?'Whales':'Ballenas'} <select value={track} onChange={e=>setTrack(e.target.value)}><option value="">—</option><option value="*">{english?'All tracks':'Todos los recorridos'}</option>{names.map(n=><option key={n}>{n}</option>)}</select></label>
      {track && track!=='*' && <small className="block">{english?'Feeding sector hypothesis':'Hipótesis por sector de alimentación'} · {candidates.current[track]?.[0] ?? (english?'Undetermined':'Indeterminada')}</small>}
      {track && track!=='*' && <small className="block">{stockEvidence ? <a href={stockEvidence.source} target="_blank" rel="noreferrer">{english?'Published breeding stock':'Stock reproductivo publicado'} · {stockEvidence.stock}</a> : (english?'Breeding stock unverified':'Stock reproductivo sin verificar')}</small>}
      {candidates.current[track] && <small className="block">{candidates.current[track][1]}/{candidates.current[track][2]} · {english?'Net track bearing':'Rumbo neto observado'} {candidates.current[track][3] ?? '—'}°</small>}
      <label className="block"><input type="checkbox" checked={flow} onChange={e=>setFlow(e.target.checked)}/> {currentMeta ? <>SMOC 0,08° · {english?'Currents':'Corrientes'} · {currentMeta.valid_time_utc.slice(0,10)} {currentMeta.valid_time_utc.slice(11,16)} UTC</> : <>Open-Meteo · {english?'Currents':'Corrientes'} · 2026-11-28 UTC</>}</label>
      {flow && currentMeta && <div className="ocean-flow-legend" data-testid="current-legend">
        <div className="ocean-flow-ramp" aria-hidden="true">{CURRENT_SPEED_COLORS.map(color=><span key={color} style={{background:color}}/>)}</div>
        <div className="ocean-flow-ticks"><span>0</span>{CURRENT_SPEED_BINS.map(v=><span key={v}>{String(v).replace('.',english?'.':',')}</span>)}<span>m/s</span></div>
        <small className="block">{english
          ?`Total surface current (Eulerian + waves + tides) from MeteoFrance SMOC via Open-Meteo, ${currentMeta.sample_count.toLocaleString('en')} samples for one hour. Tracers follow that frozen field: 1 s of animation ≈ ${flowDays?.toLocaleString('en') ?? '—'} days of drift at this zoom. Not a drift forecast. Samples are 2.5–3° apart, so eddies and narrow boundary currents are not resolved, and swirls smaller than ~600 km may be sampling artefacts.`
          :`Corriente superficial total (euleriana + oleaje + marea) del modelo SMOC de Météo-France vía Open-Meteo, ${currentMeta.sample_count.toLocaleString('es-CO')} muestras de una sola hora. Los trazadores siguen ese campo congelado: 1 s de animación ≈ ${flowDays?.toLocaleString('es-CO') ?? '—'} días de deriva a este zoom. No es un pronóstico de deriva. Las muestras están cada 2,5–3°: no resuelve remolinos ni corrientes de borde estrechas, y giros menores de ~600 km pueden ser efecto del muestreo.`}</small>
      </div>}
      {flow && !currentMeta && <small className="block">{english?'Passive drift over 24 simulated hours at each sampled velocity. Single snapshot, no forecast.':'Deriva pasiva de 24 horas simuladas a la velocidad de cada punto muestreado. Instantánea sin pronóstico.'}</small>}
      <label className="block"><input type="checkbox" checked={contours} onChange={e=>setContours(e.target.checked)}/> IBCSO v2 · {english?"Depth contours":"Isóbatas"} (500–4.000 m)</label>
      <label className="block py-2">IBCSO v2 · Z ×{z} <input type="range" min="0" max="100" value={z} onChange={e=>setZ(Number(e.target.value))}/></label>
      <label className="block"><input type="checkbox" checked={field} onChange={e=>setField(e.target.checked)}/> {english?'Field observations':'Observaciones de campo'}</label>
      <label className="block"><input type="checkbox" checked={routes} onChange={e=>setRoutes(e.target.checked)}/> {english?'Illustrative seasonal corridors':'Corredores estacionales ilustrativos'}</label>
      <label className="block"><input type="checkbox" checked={corridors} onChange={e=>setCorridors(e.target.checked)}/> RAATD · {english?'57 observed corridors (dashed = low confidence)':'57 corredores observados (discontinuo = baja confianza)'}</label>
      <small className="block" data-testid="whale-vessel-risk">{english?'AIS vessels':'Buques AIS'} &lt; {WHALE_VESSEL_RISK_KM} km {english?'of a RAATD fix':'de un fijo RAATD'}: {multispecies ? (faunaRiskCount ?? (english?'feed unavailable':'feed no disponible')) : (riskCount ?? (english?'feed unavailable':'feed no disponible'))}</small>
      <div className="ocean-key">{Object.entries(colors).map(([stock,color])=><span key={stock} style={{color}}>● {stock}</span>)}</div>
      <hr className="my-2 opacity-20"/>
      <label className="block"><input type="checkbox" checked={multispecies} onChange={e=>setMultispecies(e.target.checked)}/> RAATD · {english?`Multispecies fluid corridors (${speciesCounts.reduce((n,s)=>n+s.count,0)} tracks, ${speciesCounts.length} species)`:`Corredores de fluidos multiespecie (${speciesCounts.reduce((n,s)=>n+s.count,0)} recorridos, ${speciesCounts.length} especies)`}</label>
      {multispecies && <div className="pl-3 space-y-1" data-testid="multispecies-panel">
        <label className="block py-1">{english?'Species / guild':'Especie / gremio'} <select value={speciesFilter} onChange={e=>setSpeciesFilter(e.target.value)}>
          <option value="all">{english?`All species (${speciesCounts.reduce((n,s)=>n+s.count,0)})`:`Todas las especies (${speciesCounts.reduce((n,s)=>n+s.count,0)})`}</option>
          {guildCounts.map(g=><option key={g.guild} value={g.guild}>{english?g.label_en:g.label_es} ({g.count})</option>)}
          {speciesCounts.map(s=><option key={s.code} value={s.code}>— {english?s.common_en:s.common_es} ({s.count})</option>)}
        </select></label>
        <div className="ocean-key" data-testid="multispecies-legend">{speciesCounts.map(s=><span key={s.code} style={{color:s.color}}>● {english?s.common_en:s.common_es}</span>)}</div>
        <div className="ocean-row" role="group" aria-label={english?'Corridor view':'Vista de corredor'}>
          <button type="button" aria-pressed={fluidView==='completo'} onClick={()=>setFluidView('completo')}>{english?'Full tracks · fixes and flow':'Recorridos completos · puntos y flujo'}</button>
          <button type="button" aria-pressed={fluidView==='fenologico'} onClick={()=>setFluidView('fenologico')}>{english?'Monthly phenology':'Fenológica mensual'}</button>
        </div>
        <small className="block">{english?'Mapped Earth-style motion: each dot moves by the real dates of its RAATD fixes (constant speed between daily fixes); tracks from different years share one annual cycle. The trail shows its own last days, not drift or currents.':'Movimiento al estilo Mapped Earth: cada punto avanza según las fechas reales de sus fijos RAATD (velocidad constante entre fijos diarios); recorridos de años distintos comparten un ciclo anual. La estela muestra sus propios últimos días, no deriva ni corrientes.'}</small>
      </div>}
      <hr className="my-2 opacity-20"/>
      <label className="block"><input type="checkbox" checked={waveFluids} onChange={e=>setWaveFluids(e.target.checked)}/> {english?'Fluids / Waves (TMA/JONSWAP, experimental)':'Fluidos / Oleaje (TMA/JONSWAP, experimental)'}</label>
      {waveFluids && <FluidWavePanel english={english}/>}
      <button type="button" onClick={skip}>{english?'Skip to next week with observations':'Saltar a la próxima semana con observaciones'}</button>
      <small className="block">Natural Earth · RAATD / Quantarctica · IBCSO v2{currentMeta ? ' · Open-Meteo / Copernicus Marine SMOC (CC BY 4.0)' : ''}</small>
    </details>
    <div className="ocean-glass ocean-clock">
      <div className="ocean-row"><button aria-label={playing?(english?'Pause':'Pausar'):(english?'Play':'Reproducir')} onClick={()=>setPlaying(!playing)}>{playing?'Ⅱ':'▶'}</button>
      <strong>{today}</strong><span>{english?'Illustrative cycle':'Ciclo ilustrativo'}</span>
      {[.5,1,4].map((v,i)=><button key={v} aria-pressed={speed===v} onClick={()=>setSpeed(v)}>{(english?['Slow','Steady','Fast']:['Lento','Continuo','Rápido'])[i]}</button>)}</div>
      <input aria-label={english?'Day of year':'Día del año'} type="range" min="0" max="364" value={day} onChange={e=>{setPlaying(false);setDay(Number(e.target.value));}}/>
      <div className="ocean-months" aria-hidden="true">{(english?'JFMAMJJASOND':'EFMAMJJASOND').split('').map((m,i)=><span key={i}>{m}</span>)}</div>
    </div>
    {(failed||detail)&&<button onClick={()=>setDetail('')} className="order-1 max-w-sm rounded-lg bg-[#06171e] p-3 text-xs text-white" aria-live="polite">{failed?(english?'Atlas unavailable':'Atlas no disponible'):detail+' ×'}</button>}
    </div>
  </section>;
}
