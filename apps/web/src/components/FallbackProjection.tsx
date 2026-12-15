import { useId, useMemo, useRef, useState } from 'react';
import { geoGraticule10, geoMercator, geoOrthographic, geoPath } from 'd3-geo';
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson';
import geography from '../assets/fallback-land.json';

const land = geography as unknown as FeatureCollection<Polygon | MultiPolygon>;
const grid = geoGraticule10();
const sphere = { type: 'Sphere' } as const;
const wrap = (lon: number) => ((lon + 180) % 360 + 360) % 360 - 180;
const clamp = (lat: number) => Math.max(-85, Math.min(85, lat));
type Mode = 'globe' | 'classic';

export default function FallbackProjection({ mode, english }: { mode: Mode; english: boolean }) {
  const gradient = useId();
  const [center, setCenter] = useState<[number, number]>(() => mode === 'globe' ? [-45, -45] : [0, 0]);
  const [zoom, setZoom] = useState(1);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const title = mode === 'globe' ? (english ? 'Globe preview' : 'Vista del globo') : (english ? 'Mercator basemap' : 'Mapa base Mercator');
  const changeZoom = (factor: number) => setZoom(z => Math.max(1, Math.min(6, z * factor)));
  const pan = (lon: number, lat: number) => setCenter(([x, y]) => [wrap(x + lon), clamp(y + lat)]);

  const paths = useMemo(() => {
    const projection = mode === 'globe'
      ? geoOrthographic().translate([360, 360]).rotate([-center[0], -center[1]]).scale(237 * zoom).clipAngle(90)
      : geoMercator().translate([360, 360]).rotate([-center[0], 0]).center([0, center[1]]).scale(111 * zoom).clipExtent([[0, 0], [720, 720]]);
    const draw = geoPath(projection);
    return { land: draw(land) ?? '', grid: draw(grid) ?? '', sphere: draw(sphere) ?? '' };
  }, [mode, center, zoom]);

  return <div className="absolute inset-0 bg-[#071521]" data-fallback-projection={mode}>
    <svg className="h-full w-full touch-none cursor-grab active:cursor-grabbing" viewBox="0 0 720 720"
      tabIndex={0} role="img" aria-label={title}
      onPointerDown={event => {
        if (event.button !== 0 || drag.current) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
      }}
      onPointerMove={event => {
        const previous = drag.current;
        if (!previous || previous.id !== event.pointerId) return;
        const size = Math.min(event.currentTarget.clientWidth, event.currentTarget.clientHeight);
        if (!size) return;
        const step = 250 / size / zoom;
        pan((previous.x - event.clientX) * step, (event.clientY - previous.y) * step);
        drag.current = { id: previous.id, x: event.clientX, y: event.clientY };
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onKeyDown={event => {
        const direction: Record<string, [number, number]> = { ArrowUp: [0, 12], ArrowDown: [0, -12], ArrowLeft: [-12, 0], ArrowRight: [12, 0] };
        const delta = direction[event.key];
        if (delta) { event.preventDefault(); pan(...delta); }
        else if (event.key === '+' || event.key === '=') changeZoom(1.3);
        else if (event.key === '-') changeZoom(1 / 1.3);
      }}>
      <defs><radialGradient id={gradient} cx="35%" cy="28%" r="76%">
        <stop stopColor="#204f69" /><stop offset="1" stopColor="#092237" />
      </radialGradient></defs>
      <path d={paths.sphere} fill={mode === 'globe' ? 'url(#' + gradient + ')' : '#102f43'} stroke="#47809a" />
      <path d={paths.grid} fill="none" stroke="#43728d" strokeOpacity=".6" strokeWidth=".65" />
      <path d={paths.land} fill="#102330" stroke="#80aebb" strokeWidth=".9" strokeLinejoin="round" />
    </svg>
    <div className="absolute left-3 top-16 flex flex-col gap-1 text-white">
      <button type="button" className="rounded border border-cyan-800 bg-slate-950 px-3 py-1" aria-label={english ? 'Zoom in' : 'Acercar'} onClick={() => changeZoom(1.3)}>+</button>
      <button type="button" className="rounded border border-cyan-800 bg-slate-950 px-3 py-1" aria-label={english ? 'Zoom out' : 'Alejar'} onClick={() => changeZoom(1 / 1.3)}>−</button>
    </div>
    <span className="absolute bottom-2 right-3 pointer-events-none rounded bg-slate-950/80 px-2 py-1 text-[10px] text-slate-300">Natural Earth · 1:110m</span>
  </div>;
}
