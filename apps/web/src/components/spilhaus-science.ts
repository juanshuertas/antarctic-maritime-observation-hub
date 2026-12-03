type Point = [number, number, number, number, string, string];
export interface PolarScience {
  sites: Record<string,[number,number,string][]>;
  layers: Record<string, Point[]>;
  breeding_stocks?: Record<string, {stock:string; source:string; basis:string}>;
  hypotheses: Record<string,[string,number,number,number|null]>;
  grid: { west:number; north:number; step:number; rows:number; cols:number; fields:string[]; filename:string; sha256:string };
}

const palette: Record<string,string> = {
  fauna_density_heatmap:'255,174,60', whales_heatmap:'59,192,255', penguin_heatmap:'246,209,100',
  species_migration_heatmap:'170,138,255', seismic_heatmap:'255,100,65',
  microplastics_southern_ocean_heatmap:'247,114,189', all_antarctic_species_heatmap:'61,224,170',
};

export function drawHeat(ctx:CanvasRenderingContext2D, data:PolarScience, active:string[], month:number, taxon:string,
  screen:(x:number,y:number)=>[number,number], width:number, height:number) {
  for(const key of active){
    const points=data.layers[key];
    if(!points) continue;
    const color=palette[key];
    const peak=points.reduce((v,p)=>Math.max(v,p[2]),1);
    const kernel=document.createElement('canvas');
    kernel.width=kernel.height=32;
    const brush=kernel.getContext('2d')!;
    const g=brush.createRadialGradient(16,16,0,16,16,16);
    g.addColorStop(0,'rgba('+color+',.85)');g.addColorStop(.5,'rgba('+color+',.35)');g.addColorStop(1,'rgba('+color+',0)');
    brush.fillStyle=g;brush.fillRect(0,0,32,32);
    ctx.save();
    for(const [px,py,value,m,species,group] of points){
      if(key==='species_migration_heatmap' && month && m!==month)continue;
      if(key==='all_antarctic_species_heatmap' && taxon && taxon!=='species:'+species && taxon!=='group:'+group)continue;
      const [x,y]=screen(px,py);
      if(x < -16 || x>width+16 || y < -16 || y>height+16)continue;
      ctx.globalAlpha=.2+.8*Math.log1p(value)/Math.log1p(peak);
      ctx.drawImage(kernel,x-16,y-16);
    }
    ctx.restore();
  }
}

export function inspectFields(data:PolarScience, bytes:Int16Array,x:number,y:number,en:boolean,geo:readonly number[]|null){
  const g=data.grid, n=g.fields.length;
  const u=(x-g.west)/g.step-.5,v=(g.north-y)/g.step-.5;
  const get=(col:number,row:number,key:string)=>{
    if(col<0||row<0||col>=g.cols||row>=g.rows)return null;
    const v=bytes[(row*g.cols+col)*n+g.fields.indexOf(key)];
    return v===-32768?null:v;
  };
  const mask=get(Math.round(u),Math.round(v),'mask');
  const labels=en?['Ocean','Ice-free land','Grounded ice','Floating ice','Lake']:['Océano','Tierra sin hielo','Hielo apoyado','Hielo flotante','Lago'];
  const result=mask===null||!labels[mask]?[]:[labels[mask]];
  for(const [key,label,unit] of [['bed','BedMachine · '+(en?'bed':'lecho'),'m'],['ice','BedMachine · '+(en?'ice thickness':'espesor de hielo'),'m'],['ibcso','IBCSO v2','m'],['mag','ADMAP-2B','nT'],['gravity','AntGG2021 Δg','mGal'],['bouguer','AntGG2021 Bouguer','mGal'],['thetao','Copernicus θ · 2026-11-03','°C'],['so','Copernicus S · 2026-11-03','PSU'],['uo','Copernicus U · 2026-11-03','m/s'],['vo','Copernicus V · 2026-11-03','m/s']]){
    if(key==='ibcso' && mask!==0 && mask!==3)continue;
    let sum=0,total=0;
    for(const col of [Math.floor(u),Math.floor(u)+1])for(const row of [Math.floor(v),Math.floor(v)+1]){
      const value=get(col,row,key);
      if(value===null||((['ice','bed','ibcso'].includes(key)) && (mask===null || get(col,row,'mask')!==mask)))continue;
      const weight=1/Math.max(1e-10,(col-u)**2+(row-v)**2);
      sum+=weight*value;total+=weight;
    }
    if(total)result.push(label+' '+(sum/total/(({thetao:100,so:100,uo:1000,vo:1000} as Record<string,number>)[key] || 1)).toFixed(['thetao','so','uo','vo'].includes(key)?2:0)+' '+unit);
  }
  if(result.length)result.push('IDW · '+(en?'25 km grid':'malla de 25 km'));
  if(geo)for(const [network,points] of Object.entries(data.sites)){
    const rad=Math.PI/180;
    let nearest=Infinity, name='';
    for(const [lon,lat,label] of points){
      const chord=Math.sin((lat-geo[1])*rad/2)**2+Math.cos(lat*rad)*Math.cos(geo[1]*rad)*Math.sin((lon-geo[0])*rad/2)**2;
      const km=12742*Math.asin(Math.sqrt(Math.min(1,chord)));
      if(km<nearest){nearest=km;name=label;}
    }
    if(name)result.push((network==='ASPA' ? (en?'ASPA reference centre':'Centro de referencia ASPA') : network)+' · '+name+' · '+Math.round(nearest)+' km');
  }
  return result.join(' · ');
}

