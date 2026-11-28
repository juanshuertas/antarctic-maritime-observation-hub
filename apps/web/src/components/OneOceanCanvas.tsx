import { useEffect, useRef, useState } from 'react';

type XY = [number, number];
type Track = [string, number, number][];
interface Data {
  half: number; nodes: number; tracks: Record<string, Track>;
  currents: [number, number, number, number, string, number][];
}
interface Atlas { layers: Record<string, XY[][]>; terrain: { samples: number[][] } }
const base = import.meta.env.BASE_URL + 'data/science/';
const pole: XY = [-166880,-3341388];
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

export default function OneOceanCanvas({english}:{english:boolean}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  const [track,setTrack]=useState(''),[flow,setFlow]=useState(false),[z,setZ]=useState(0),[contours,setContours]=useState(false);
  const [names,setNames]=useState<string[]>([]),[detail,setDetail]=useState(''),[failed,setFailed]=useState(false);
  const opts=useRef({track,flow,z,contours});
  useEffect(()=>{opts.current={track,flow,z,contours};},[track,flow,z,contours]);
  useEffect(()=>{
    const el=canvas.current!, ctx=el.getContext('2d');
    if(!ctx) return;
    const abort=new AbortController();
    const get=async(name:string)=>{const r=await fetch(base+name,{signal:abort.signal});if(!r.ok)throw Error(name);return r;};
    let cleanup=()=>{};
    async function start(){
      const [data,atlas,bytes,img,relief,isobaths]=await Promise.all([
        get('one_ocean_canvas.json').then(r=>r.json() as Promise<Data>),
        get('spilhaus_atlas.json').then(r=>r.json() as Promise<Atlas>),
        get('one_ocean_nav.bin').then(r=>r.arrayBuffer()),
        get('one_ocean_land.png').then(r=>r.blob()).then(b=>createImageBitmap(b)),
        get('one_ocean_relief.png').then(r=>r.blob()).then(b=>createImageBitmap(b)),
        get('one_ocean_isobaths.json').then(r=>r.json() as Promise<XY[][]>),
      ]);
      if(abort.signal.aborted){img.close();relief.close();return;}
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
      read();setNames(Object.keys(data.tracks).sort());
      const lines=Object.entries(atlas.layers).map(([name,parts])=>{
        const path=new Path2D(); for(const part of parts)part.forEach(([x,y],i)=>i?path.lineTo(x,y):path.moveTo(x,y));return {name,path};
      });
      const xy=(x:number,y:number):XY=>[w/2+(x-center[0])*scale,h/2-(y-center[1])*scale];
      function draw(time:number){
        const {track,flow,z,contours}=opts.current;
        const key=track+'|'+flow+'|'+z+'|'+contours;
        if(dirty||key!==previous||flow||track){
          const c=ctx!; previous=key;dirty=false;w=el.clientWidth;h=el.clientHeight;
          const dpr=Math.min(window.devicePixelRatio||1,3);
          if(el.width!==Math.round(w*dpr)||el.height!==Math.round(h*dpr)){el.width=Math.round(w*dpr);el.height=Math.round(h*dpr);}
          scale=Math.min(w,h)/(2*half)*2**(zoom-1.63);
          c.setTransform(dpr,0,0,dpr,0,0);c.fillStyle='#05111b';c.fillRect(0,0,w,h);
          const [left,top]=xy(-half,half);
          c.drawImage(img,left,top,2*half*scale,2*half*scale);
          c.drawImage(relief,left,top,2*half*scale,2*half*scale);
          c.save();c.translate(w/2-center[0]*scale,h/2+center[1]*scale);c.scale(scale,-scale);
          for(const {name,path} of lines){c.strokeStyle=name.includes('graticules')?'#71c4d64a':name.includes('ice')?'#defaff':'#b4ceca';c.lineWidth=(name.includes('graticules')?.6:1)/scale;c.stroke(path);}
          if(contours){c.strokeStyle='#b4efff99';c.lineWidth=.65/scale;c.stroke(depthLines);}
          c.restore();
          if(z) for(const p of atlas.terrain.samples){
            const [x,y]=xy(p[0],p[1]); const height=p[2]*scale*z;
            c.strokeStyle=p[2]<0?'#68cbdb99':'#edfaff';c.beginPath();c.moveTo(x,y);c.lineTo(x,y-height);c.stroke();
          }
          function segment(ax:number,ay:number,bx:number,by:number,color:string,phase:number){
            const a=xy(ax,ay),b=xy(bx,by);c.strokeStyle=color;c.beginPath();c.moveTo(...a);c.lineTo(...b);c.stroke();
            c.fillStyle=color;c.beginPath();c.arc(a[0]+(b[0]-a[0])*phase,a[1]+(b[1]-a[1])*phase,1.7,0,2*Math.PI);c.fill();
          }
          if(flow) for(const [x,y,u,v,,speed] of data.currents)segment(x,y,u,v,'#62e6db',(time*speed/6000)%1);
          for(const [id,points] of Object.entries(data.tracks)){
            if(track!=='*' && id!==track)continue;
            for(let i=1;i<points.length;i++){
              const [day,x,y]=points[i], [prev,a,b]=points[i-1];
              if(Date.parse(day)-Date.parse(prev)===86400000 && Math.hypot(x-a,y-b)<1000000)segment(a,b,x,y,'#ffc56d',(time/4000)%1);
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
          const geo=geography(nav,nodes,half,x,y);let nearest:number[]|undefined,dist=75000;
          for(const p of atlas.terrain.samples){const d=Math.hypot(p[0]-x,p[1]-y);if(d<dist){dist=d;nearest=p;}}
          setDetail(geo ? geo[1].toFixed(2)+'°, '+geo[0].toFixed(2)+'° · ESRI:54099 '+Math.round(x)+', '+Math.round(y)+' m · '+(nearest?'IBCSO v2 '+nearest[2]+' m ('+(dist/1000).toFixed(1)+' km) · '+nearest[3]+'°':english?'No nearby depth sample':'Sin muestra batimétrica próxima'):'');
        } else save(); drag=null;
      };
      const cancel=()=>{drag=null;};
      const wheel=(e:WheelEvent)=>{e.preventDefault();zoom=Math.min(10,Math.max(0,zoom-Math.sign(e.deltaY)*.25));dirty=true;save();};
      const keydown=(e:KeyboardEvent)=>{if(e.key==='+'||e.key==='-'){zoom=Math.max(0,Math.min(10,zoom+(e.key==='+'?.5:-.5)));dirty=true;save();}};
      const observer=new ResizeObserver(()=>{dirty=true;});observer.observe(el);
      el.addEventListener('wheel',wheel,{passive:false});el.addEventListener('keydown',keydown);el.addEventListener('pointerdown',down);el.addEventListener('pointermove',move);el.addEventListener('pointerup',up);el.addEventListener('pointercancel',cancel);window.addEventListener('popstate',read);
      frame=requestAnimationFrame(draw);el.dataset.ready='true';
      cleanup=()=>{observer.disconnect();img.close();relief.close();cancelAnimationFrame(frame);el.removeEventListener('wheel',wheel);el.removeEventListener('keydown',keydown);el.removeEventListener('pointerdown',down);el.removeEventListener('pointermove',move);el.removeEventListener('pointerup',up);el.removeEventListener('pointercancel',cancel);window.removeEventListener('popstate',read);};
    }
    start().catch(()=>{if(!abort.signal.aborted)setFailed(true);});
    return ()=>{abort.abort();cleanup();};
  },[english]);
  return <section className="absolute inset-0 bg-[#05111b]" aria-label="Spilhaus One-Ocean">
    <canvas ref={canvas} tabIndex={0} aria-label="Spilhaus One-Ocean ESRI:54099" className="block w-full h-full touch-none cursor-grab"/>
    <div className="absolute left-3 bottom-24 flex max-w-[80vw] flex-col gap-2"><details className="order-2 rounded-xl bg-[#071923ef] px-3 py-2 text-xs text-white">
      <summary>{english?'Ocean layers':'Capas oceánicas'}</summary>
      <label className="block py-2">RAATD · {english?'Whales':'Ballenas'} <select value={track} onChange={e=>setTrack(e.target.value)}><option value="">—</option><option value="*">{english?'All tracks':'Todos los recorridos'}</option>{names.map(n=><option key={n}>{n}</option>)}</select></label>
      <label className="block"><input type="checkbox" checked={flow} onChange={e=>setFlow(e.target.checked)}/> Open-Meteo · {english?'Currents':'Corrientes'} · 2026-11-28 UTC</label>
      <label className="block"><input type="checkbox" checked={contours} onChange={e=>setContours(e.target.checked)}/> IBCSO v2 · {english?"Depth contours":"Isóbatas"} (500–4.000 m)</label>
      <label className="block py-2">IBCSO v2 · Z ×{z} <input type="range" min="0" max="100" value={z} onChange={e=>setZ(Number(e.target.value))}/></label>
      <small>Natural Earth · RAATD / Quantarctica · IBCSO v2</small>
    </details>
    {(failed||detail)&&<button onClick={()=>setDetail('')} className="order-1 max-w-sm rounded-lg bg-[#06171e] p-3 text-xs text-white" aria-live="polite">{failed?(english?'Atlas unavailable':'Atlas no disponible'):detail+' ×'}</button>}
    </div>
  </section>;
}
