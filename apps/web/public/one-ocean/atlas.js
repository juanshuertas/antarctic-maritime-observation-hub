const get = id => document.getElementById(id);
async function data(name) {
  const response = await fetch("../data/science/" + name + ".json");
  if (!response.ok) throw new Error(String(response.status));
  return response.json();
}
async function setupMap() {
  const atlas = await data("spilhaus_atlas");
  const canvas = document.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  const layers = Object.entries(atlas.layers);
  const points = atlas.terrain.samples;
  let bound = 0;
  for (const [,lines] of layers) for (const line of lines) for (const [x,y] of line)
    bound = Math.max(bound, Math.abs(x), Math.abs(y));
  const units = {2:"m",3:"°",4:"°",5:"m⁻¹",6:"m²/m²",9:""};
  let selection;
  function value(p, key) {
    if (key !== 9) return p[key];
    const az = Number(get("az").value)*Math.PI/180;
    return Math.max(0,(1-p[7]*Math.sin(az)-p[8]*Math.cos(az))/Math.sqrt(2*(1+p[7]**2+p[8]**2)));
  }
  function draw() {
    const size = Math.round(canvas.clientWidth * devicePixelRatio);
    if (!size) return;
    canvas.width = canvas.height = size;
    const scale = size/(2*bound);
    const screen = ([x,y]) => [size/2+x*scale,size/2-y*scale];
    const key = Number(get("metric").value);
    const values = points.map(p=>value(p,key)).filter(v=>v!==null);
    const min = Math.min(...values), max = Math.max(...values);
    get("legend").textContent = min.toLocaleString("es",{maximumSignificantDigits:4})+" — "+max.toLocaleString("es",{maximumSignificantDigits:4})+" "+units[key];
    get("solar").hidden = key !== 9;
    for (const p of points) {
      const v = value(p,key);
      if (v === null) continue;
      const t = (v-min)/(max-min || 1);
      ctx.fillStyle = "hsl("+ (230-170*t) +" 72% "+(30+t*42)+"%)";
      const [x,y] = screen(p);
      ctx.fillRect(x,y,Math.max(size/650,1),Math.max(size/650,1));
    }
    for (const [name,lines] of layers) {
      ctx.strokeStyle = name.includes("graticules") ? "#345968" : name.includes("ice") ? "#81d7eb" : "#c9e2dd";
      ctx.lineWidth = size / (name.includes("graticules") ? 1600 : 900);
      ctx.beginPath();
      for (const line of lines) line.forEach((p,i)=>{const [x,y]=screen(p); if(i)ctx.lineTo(x,y);else ctx.moveTo(x,y);});
      ctx.stroke();
    }
    if (selection) {
      const [x,y]=screen(selection);ctx.beginPath();ctx.arc(x,y,size/140,0,2*Math.PI);ctx.strokeStyle="#fff";ctx.stroke();
      get("sample").textContent = "IBCSO v2 · "+get("metric").selectedOptions[0].text+" · "+(value(selection,key) ?? "Sin orientación")+" "+units[key];
    }
  }
  canvas.onclick = event => {
    const rect = canvas.getBoundingClientRect();
    const x = ((event.clientX-rect.left)/rect.width-.5)*2*bound;
    const y = (.5-(event.clientY-rect.top)/rect.height)*2*bound;
    let distance = 125000;
    selection = undefined;
    for(const p of points){const d=Math.hypot(x-p[0],y-p[1]);if(d<distance){distance=d;selection=p;}}
    if(!selection)get("sample").textContent="Sin celda batimétrica próxima.";
    draw();
  };
  new ResizeObserver(draw).observe(canvas);
  get("metric").onchange=get("az").oninput=draw;
  draw();
}
async function setupTopics() {
  const catalog = await data("warehouse_topics");
  const selector = get("topic");
  for(const key of Object.keys(catalog.topics))selector.add(new Option(key,key));
  let offset=0;
  function render() {
    const records=catalog.topics[selector.value] || [];
    get("count").textContent=records.length.toLocaleString("es")+" DOI en el catálogo local";
    get("records").replaceChildren(...records.slice(offset,offset+10).map(doi=>{
      const li=document.createElement("li"), link=document.createElement("a");
      link.href="https://doi.org/"+doi;link.textContent=doi;li.append(link);return li;
    }));
    get("previous").disabled=offset===0;get("next").disabled=offset+10>=records.length;
  }
  selector.onchange=()=>{offset=0;render();};
  get("previous").onclick=()=>{offset-=10;render();};
  get("next").onclick=()=>{offset+=10;render();};
  render();
}
setupMap().catch(()=>get("sample").textContent="No se pudo cargar el atlas.");
setupTopics().catch(()=>get("count").textContent="Catálogo no disponible.");

data("mapped_earth_migrations").then(routes => {
  for (const route of routes) {
    const link = document.createElement("a");
    link.href = route.source;
    link.textContent = route.route;
    const item = document.createElement("li");
    item.append(link);
    get("migrations").append(item);
  }
}).catch(() => get("migrations").textContent = "Catálogo de corredores no disponible.");
