// SPDX-License-Identifier: AGPL-3.0-or-later
// «Ojo Polar»: un solo mapa, en plano polar (EPSG:3031) o Spilhaus (ESRI:54099), con todos los datos reales del repositorio. El catálogo
// (science/living_catalog.json) se calcula de los archivos publicados; aquí solo se dibuja lo que
// existe. El movimiento de los animales es el de mapped.earth reimplementado en fluid-migration-engine.ts.
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { useSearchParams } from 'react-router-dom';
import './one-ocean.css';
import { earn } from '../lib/achievements';
import { loadPolarSmoc, samplePolarSmoc, toPolar, type PolarSmoc } from '../lib/polar-smoc-field';
import { loadCurrentField, sampleReal, type CurrentField } from '../lib/ocean-current-field';
import { loadEtopo, loadEtopoGrid, loadSpilhausNav, type Frame } from '../lib/living/frame';
import type { ReliefGrids, View as ReliefView } from '../lib/living/relief-engine';
import type { ReliefAnswer, ReliefAsk } from '../lib/living/relief-worker';
import { flocks, rimMarks, type Flock, type RimMark } from '../lib/living/planes';
import { loadFrozenWind, sampleFrozenWind } from '../lib/olea-frozen-gfs-preview';
import { advanceAnnualClock, buildFluidCorridor, streakAlpha, streakAt, streakTailDays, MAPPED_EARTH_STREAK, type FluidCorridor, type MultispeciesDoc } from '../lib/fluid-migration-engine';
import { FluidView, loadFluid, type Fluid } from '../lib/living/fluid';
import { FLOW, GUST, formatNumber, formatTime, glyphSprite, rampColor, scaleOf, type Catalog, type CatalogLayer } from '../lib/living/catalog';
import { Tracers, advect, fibonacciCap, planeField, samplePlane, tracerAlpha, type PlaneField } from '../lib/living/flow';
import { DATA, cellCorners, distanceToShape, insideShape, loadLayer, rowName, showValue, type Loaded, type Props } from '../lib/living/store';
import { clip, takeShot, type Box, type SatSpec, type SatState, type Shot } from '../lib/living/satellites';
import LivingPanel from './LivingPanel';
import LivingCard, { type Hit, type Photo, type Picked } from './LivingCard';
import type { Area, Condition, Track } from '../lib/reports/build';
import LivingFeed, { type FeedItem, type TrackStatus } from './LivingFeed';
import { openFile } from '../lib/living/local';
import { LIVE_EVERY, LIVE_NORTH, apart, askLive, readPlace, readShare, toward, writeShare, type LiveAnswer, type Look } from '../lib/living/live-planes';
import { hear, loadCatalog, readRaw, setLayers, setPick, setSpot, toggleLayers, useHub } from '../lib/living/hub';
import { HEAVY, PRESETS, layersOf } from '../lib/living/presets';
import type { Contact } from './LivingAround';
import { findStation, loadStations, nearestCam, slug, type Station } from '../lib/living/stations';
import { FrameGate } from '../lib/living/frame-gate';
import { MODES, type Mode, type Target } from '../lib/living/track';
import LivingView from './LivingView';
import { ANY_BASE, baseGlyph, keepsBase, keepsTrack, type BaseFilter, type TrafficFilter } from '../lib/living/bases';

const TrackView = lazy(() => import('./TrackView'));
const BridgeView = lazy(() => import('./BridgeView'));
const GalleryHall = lazy(() => import('./GalleryHall'));
const LivingGallery = lazy(() => import('./LivingGallery'));
const LivingGoals = lazy(() => import('./LivingGoals'));
const LivingCameras = lazy(() => import('./LivingCameras'));
const LivingSatellite = lazy(() => import('./LivingSatellite'));
const LivingData = lazy(() => import('./LivingData'));
const ReportCenter = lazy(() => import('./ReportCenter'));

type XY = [number, number];
export type Start = 'datos' | 'reportes' | 'camaras' | 'obras' | 'sala' | 'puente' | 'ods' | 'satelites' | 'satelital' | 'batimetria' | 'geofisica' | 'redes';
interface PhotoBook { species: Record<string, Photo>; satellites: Record<string, Photo>; stations: Record<string, Photo>; vessels: Record<string, Photo> }
interface Placed { x: number; y: number; layer: CatalogLayer; rows: number[]; photo?: Photo }
interface Mover { at: XY; title: string; layer: CatalogLayer; props: Props; follow: string; photo?: Photo; heading?: number; from?: XY; horizonKm?: number; color?: string }

const ONLY: Record<string, [string, string]> = { EMPE: ['Solo pingüinos emperador', 'Emperor penguins only'], CRAS: ['Solo focas cangrejeras', 'Crabeater seals only'], HUWH: ['Solo ballenas jorobadas', 'Humpback whales only'], WESE: ['Solo focas de Weddell', 'Weddell seals only'], SOES: ['Solo elefantes marinos', 'Elephant seals only'] };
const SEA = [[-7000, 3, 14, 34], [-4000, 7, 34, 66], [-1500, 14, 58, 96], [-300, 30, 92, 126], [0, 44, 112, 142]];
const LAND = [[0, 30, 36, 40], [600, 40, 45, 46], [2000, 58, 60, 58], [5000, 92, 92, 90]];
const ICE = [[0, 158, 184, 202], [800, 186, 206, 220], [2500, 214, 228, 238], [4200, 236, 244, 250]];
const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const EARTH_M = 6371008.8;
/** El encuadre con el que abre cada mapa. */
const home_ = (frame: Frame): [number, number, number] => [...frame.inverse(...frame.home), 1];

function ramp(table: number[][], z: number, out: number[]) {
  let i = 1;
  while (i < table.length - 1 && z > table[i][0]) i++;
  const a = table[i - 1], b = table[i], t = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0])));
  for (let k = 0; k < 3; k++) out[k] = a[k + 1] + (b[k + 1] - a[k + 1]) * t;
}

/** Relieve sombreado para un rectángulo del plano (x0,y0 = esquina noroeste, en metros). Se hace por filas y
 * cede el paso cada pocas filas: quien lo pide decide cuánto tiempo darle por cuadro, así el mapa no se traba. */
function* reliefRows(frame: Frame, elevation: (lon: number, lat: number) => number, w: number, h: number, x0: number, y0: number, step: number): Generator<void, HTMLCanvasElement> {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(w, h), z = new Float32Array(w * h).fill(NaN), rgb = [0, 0, 0], land = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const at = frame.inside(x0 + i * step, y0 - j * step);
      if (!at) continue;
      z[j * w + i] = elevation(at[0], at[1]); if (at[1] > -60) land[j * w + i] = 1;
    }
    if ((j & 7) === 7) yield;
  }
  // La pendiente se mide a lo largo de una celda de IBCSO (~5 km): más fino solo se ven escalones.
  const reach = Math.max(1, Math.ceil(5000 / step)), data = image.data;
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const k = j * w + i, here = z[k];
      if (Number.isNaN(here)) continue;
      const east = z[j * w + Math.min(w - 1, i + reach)], south = z[Math.min(h - 1, j + reach) * w + i];
      const slope = ((Number.isNaN(east) ? 0 : here - east) + (Number.isNaN(south) ? 0 : here - south)) / (step * reach);
      const light = Math.max(0.6, Math.min(1.4, 1 - slope * 9 * Math.max(1, Math.min(4, step / 6000))));
      ramp(here < 0 ? SEA : land[k] ? LAND : ICE, here, rgb);
      data[k * 4] = rgb[0] * light; data[k * 4 + 1] = rgb[1] * light; data[k * 4 + 2] = rgb[2] * light; data[k * 4 + 3] = 255;
    }
    if ((j & 31) === 31) yield;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
/** El mismo relieve de una vez (para los reportes, que esperan la imagen completa). */
function paintRelief(...args: Parameters<typeof reliefRows>) {
  const job = reliefRows(...args); let r = job.next(); while (!r.done) r = job.next(); return r.value;
}
/** Metros de plano por píxel de relieve, como mínimo. IBCSO tiene celdas de ~5 km y ETOPO de ~18 km: más
 * fino solo repite el mismo dato interpolado y cuesta hasta 25 veces más al acercarse. */
const RELIEF_STEP = 1500;
/** Píxeles de margen a cada lado: un arrastre corto no obliga a repintar el relieve. */
const RELIEF_PAD = 96;

const greatCircle = (a: XY, b: XY) => {
  const r = Math.PI / 180, h = Math.sin((b[1] - a[1]) * r / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin((b[0] - a[0]) * r / 2) ** 2;
  return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(h)));
};

const FEED_STATUS: Record<string, string> = { ok: 'conectado', sin_clave: 'requiere clave en entorno', error: 'desconectado', sin_detecciones: 'conectado, sin detecciones' };
const externalFeeds = (catalog: Catalog, tracks: TrackStatus | null) => [
  ...(tracks ? tracks.providers.map(p => ({ name: p.provider, status: FEED_STATUS[p.status] ?? p.status })) : [{ name: 'Colector de aviones y barcos', status: 'desconectado: aún no publica datos' }]),
  ...catalog.not_drawn.filter(d => d.status.startsWith('requiere clave')).map(d => ({ name: d.id, status: d.status })),
];

export default function LivingMap({ english, frame, start, onStartClosed, onSea }: { english: boolean; frame: Frame; start?: Start; onStartClosed?: () => void; onSea?: (lon: number, lat: number, open?: boolean) => void }) {
  const sea = useRef(onSea); sea.current = onSea;
  const relief = useRef<HTMLCanvasElement>(null), flow = useRef<HTMLCanvasElement>(null), fluidRef = useRef<HTMLCanvasElement>(null), overRef = useRef<HTMLCanvasElement>(null), marks = useRef<HTMLCanvasElement>(null), tip = useRef<HTMLDivElement>(null);
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const sent = useRef(readShare(new URLSearchParams(location.search))), [look, setLook] = useState<Look>(sent.current.look), [boxes, setBoxes] = useState(sent.current.boxes), [mirar, setMirar] = useState(false), [close_, setClose] = useState<{ target: Target; mode?: Mode } | null>(null), [places, setPlaces] = useState<Station[]>([]), eager = useRef(sent.current.camera as Mode | undefined), [sky, setSky] = useState('');
  const on = useHub(q => q.on), pick = useHub(q => q.pick), setOn = setLayers;
  const [status, setStatus] = useState<Record<string, string>>({});
  const [times, setTimes] = useState<Record<string, string>>({});
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [day, setDay] = useState(() => useHub.getState().day);
  const [labels, setLabels] = useState(true), [photos, setPhotos] = useState(true), [measuring, setMeasuring] = useState(false);
  const [distance, setDistance] = useState('');
  const [picked, setPicked] = useState<Picked | null>(null);
  const [failed, setFailed] = useState(false);
  const [drawer, setDrawer] = useState(false), [cams, setCams] = useState<string | null>(null), [goals, setGoals] = useState(false), [gallery, setGallery] = useState(false), [hall, setHall] = useState(false), [bridge, setBridge] = useState<string | null>(null), [painting, setPainting] = useState(''), [studio, setStudio] = useState(''), [reports, setReports] = useState<Omit<ComponentProps<typeof ReportCenter>, 'drawn' | 'english' | 'conditionsAt' | 'capture' | 'close' | 'draw' | 'activate'> | null>(null), [drawing, setDrawing] = useState(false), [drawn, setDrawn] = useState<Area | null>(null), [corners, setCorners] = useState(0);
  const [following, setFollowing] = useState<string | null>(null);
  const [feed, setFeed] = useState(false), [items, setItems] = useState<FeedItem[]>([]), [tracks, setTracks] = useState<TrackStatus | null>(null), [mineNote, setMineNote] = useState('');
  const track = useRef((_id: string, _m?: Mode) => {}); track.current = (id, mode) => { const target = engine.current.target(id); if (!target) return; setFollowing(id); setClose({ target, mode: mode && MODES.includes(mode) ? mode : undefined }); };
  const [satOpen, setSatOpen] = useState(false), [sat, setSat] = useState<SatSpec | null>(null), [satState, setSatState] = useState<[SatState, SatState]>(['loading', 'loading']);
  const [baseFilter, setBaseFilter] = useState<BaseFilter>(ANY_BASE), [trafficFilter, setTrafficFilter] = useState<TrafficFilter>('all');
  const [query, setQuery] = useSearchParams(), only = query.get('especie') ?? '';
  const wanted = useRef(useHub.getState().pick), sites = useRef<Station[]>([]);
  useEffect(() => { void loadStations().then(l => { sites.current = l; setPlaces(l); }); }, []);
  useEffect(() => { if (only) setOn(['currents', 'migrations', 'bases']); else setOn(o => o.length === 3 && o[1] === 'migrations' ? PRESETS.balanced! : o); }, [only]);
  const live = useRef({ only, on, playing, english, labels, photos, measuring, following, feed, baseFilter, trafficFilter, drawing, boxes, near: close_?.target ?? null, covered: !!(reports || cams || gallery || hall || bridge || close_ || painting || studio) });
  live.current = { only, on, playing, english, labels, photos, measuring, following, feed, baseFilter, trafficFilter, drawing, boxes, near: close_?.target ?? null, covered: !!(reports || cams || gallery || hall || bridge || close_ || painting || studio) };
  const clock = useRef(day), loaded = useRef(new Map<string, Loaded>());
  const engine = useRef({ sync: () => {}, again: (_ids: string[]) => {}, zoom: (_f: number) => {}, go: (_x: number, _y: number, _z?: number) => {}, clearMeasure: () => {}, photo: (_l: CatalogLayer, _p: Props): Photo | undefined => undefined,
    view: (): Area => ({ id: 'vista', name: 'Vista actual', ring: [] }), tracks: (): Track[] => [], conditions: (_a: Area): Condition[] => [], prepare: () => Promise.resolve(), capture: (_a: Area): string => '', corners: (): XY[] => [], satellite: (_s: SatSpec | null) => {}, box: (): Box | null => null,
    where: (): [number, number, number] => [0, -90, 1], put: (_lon: number, _lat: number, _z: number): boolean => false, find: (_t: string): { at: XY; hit?: Hit; name: string } | null => null, ahead: (_d: string): Promise<void> => Promise.reject(new Error()), around: (_lon: number, _lat: number, _km: number): Contact[] => [], target: (_id: string): Target | null => null, targets: (_lon: number, _lat: number, _km: number): Target[] => [], live: () => {} });

  useEffect(() => {
    let gone = false;
    loadCatalog().then(c => { if (!gone) setCatalog(c); }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, []);
  useEffect(() => { engine.current.sync(); }, [on, labels, photos, feed, baseFilter, trafficFilter]);
  useEffect(() => { engine.current.satellite(sat); }, [sat, catalog]);
  useEffect(() => { if (following) engine.current.live(); }, [following]);
  // Lo elegido es de todos los mapas: tocar algo aquí lo deja elegido allá, y al revés.
  const turn = useHub(q => q.turn), gone = useRef(turn); useEffect(() => { const id = picked?.hits[0]?.follow; if (id && !id.startsWith('a')) setPick(id); }, [picked]);
  useEffect(() => { if (following && !following.startsWith('a')) setPick(following); }, [following]);
  useEffect(() => { if (!pick) { wanted.current = ''; setFollowing(f => f?.startsWith('a') ? f : null); setPicked(c => c?.hits[0]?.follow && !c.hits[0].follow.startsWith('a') ? null : c); } else if (gone.current !== turn) wanted.current = pick; gone.current = turn; }, [pick, turn]);
  useEffect(() => { const e = engine, c = clock; return () => { const at = e.current.where(); setSpot(at[2] > 1.4 ? at : null); useHub.setState({ day: Math.floor(c.current) }); }; }, []);
  useEffect(() => { if (!measuring) { engine.current.clearMeasure(); setDistance(''); } }, [measuring]);

  useEffect(() => {
    if (!catalog) return;
    const byId = new Map(catalog.layers.map(l => [l.id, l]));
    const t = (es: string, en: string) => (live.current.english ? en : es);
    const abort = new AbortController();
    const say = (id: string, text: string) => { if (!abort.signal.aborted) setStatus(s => ({ ...s, [id]: text })); };
    const shown = (id: string) => live.current.on.includes(id);
    const count = (n: number) => n.toLocaleString(live.current.english ? 'en' : 'es-CO');
    const base = relief.current!, over = overRef.current!, water = flow.current!, top = marks.current!;
    const bc = base.getContext('2d')!, oc = over.getContext('2d')!, wc = water.getContext('2d')!, tc = top.getContext('2d')!;
    const make = () => { const c = document.createElement('canvas'); return { c, g: c.getContext('2d')! }; };
    const under = make(), still = make();
    let w = 1, h = 1, dpr = 1, cx = 0, cy = 0, scale = 1, fit = 1;
    let frozen = { cx: 0, cy: 0, scale: 1 }; // encuadre con el que se pintaron las capas quietas
    let elevation: ((lon: number, lat: number) => number) | null = null;
    let world: HTMLCanvasElement | null = null;
    let sharp: { canvas: HTMLCanvasElement; x0: number; y0: number; size: number } | null = null;
    /** Relieves que se están pintando por partes (el del mundo entero primero), con lo que harán al terminar. */
    type ReliefJob = { rows: Generator<void, HTMLCanvasElement>; done: (c: HTMLCanvasElement) => void };
    let worldJob: ReliefJob | null = null, reliefJob: ReliefJob | null = null, reliefTimer: ReturnType<typeof setTimeout> | undefined;
    /** Trabaja un rato y suelta el hilo para que entre un cuadro; sigue enseguida. El rato es tan largo como
     * un cuadro (entre 8 y 40 ms): en un equipo lento el relieve no se queda esperando detrás de cada cuadro. */
    const runRelief = () => {
      reliefTimer = undefined; if (abort.signal.aborted) return;
      const end = performance.now() + Math.max(8, Math.min(40, pace));
      for (const which of ['world', 'view'] as const) {
        const job = which === 'world' ? worldJob : reliefJob; if (!job) continue;
        for (let r = job.rows.next(); ; r = job.rows.next()) {
          if (r.done) { if (which === 'world') worldJob = null; else reliefJob = null; job.done(r.value); break; }
          if (performance.now() > end) { reliefTimer = setTimeout(runRelief, 0); return; }
        }
      }
    };
    const startRelief = () => { if (reliefTimer === undefined) reliefTimer = setTimeout(runRelief, 0); };
    // El relieve se pinta fuera del hilo del mapa, en un worker con el núcleo de Blood (o Rust, o TypeScript).
    // Mientras el worker no esté listo, o si no arranca, se pinta aquí por partes, como antes.
    let reliefWorker: Worker | null = null, asked_ = 0, latestView = 0;
    const waiting = new Map<number, (c: HTMLCanvasElement) => void>();
    const paintRelief_ = (which: 'world' | 'view', view: ReliefView, done: (c: HTMLCanvasElement) => void) => {
      if (reliefWorker) {
        const id = ++asked_; if (which === 'view') latestView = id;
        waiting.set(id, c => { if (which === 'world' || id === latestView) done(c); });
        reliefWorker.postMessage({ type: 'paint', id, view } satisfies ReliefAsk); return;
      }
      const job = { rows: reliefRows(frame, elevation!, view.w, view.h, view.x0, view.y0, view.step), done };
      if (which === 'world') worldJob = job; else reliefJob = job; startRelief();
    };
    const startWorker = (grids: ReliefGrids) => new Promise<boolean>(resolve => {
      let w: Worker; try { w = new Worker(new URL('../lib/living/relief-worker.ts', import.meta.url), { type: 'module' }); } catch { resolve(false); return; }
      const give_up = setTimeout(() => { w.terminate(); resolve(false); }, 10_000);
      w.onerror = () => { clearTimeout(give_up); w.terminate(); if (reliefWorker === w) reliefWorker = null; resolve(false); };
      w.onmessage = ({ data }: MessageEvent<ReliefAnswer>) => {
        if (data.type === 'ready') { clearTimeout(give_up); if (abort.signal.aborted) { w.terminate(); return; } reliefWorker = w; document.documentElement.dataset.relieve = data.engine; resolve(true); return; }
        const then = waiting.get(data.id); waiting.delete(data.id);
        if (data.type === 'fail' || !then || abort.signal.aborted) return;
        const c = document.createElement('canvas'); c.width = data.w; c.height = data.h;
        c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(data.pixels), data.w, data.h), 0, 0); then(c);
      };
      w.postMessage({ type: 'init', grids } satisfies ReliefAsk);
    });
    let settle: ReturnType<typeof setTimeout> | undefined, tick = 0, last = performance.now(), shownDay = -1, shownMonth = -1, quality = 1, pace = 17;
    let smoc: PolarSmoc | null = null, global: CurrentField | null = null, currentField: PlaneField | null = null, fluid: Fluid | null = null, fluidView: FluidView | null = null, fluidOn = false, windField: PlaneField | null = null;
    let corridors: FluidCorridor[] = [], species: MultispeciesDoc['species'] | null = null;
    let orbits: typeof import('../lib/observatory-orbits') | null = null;
    let movers: Mover[] = [], ships: Mover[] = [], planes: Mover[] = [], reported: Mover[] = [], newest = new Map<string, Mover>(), trails: Record<string, [string, number, number][]> = {}, heads: { at: XY; corridor: FluidCorridor }[] = [];
    let placed: Placed[] = [], book: PhotoBook | null = null, iceCells: Map<number, number> | null = null;
    let measure: XY[] = [];
    let packs: Flock<Mover>[] = [], rims: RimMark<Mover>[] = [], packed = { scale: 0, until: 0 };
    const gate = new FrameGate<Shot>(12); let size_: [Box, number, number] | null = null;
    let space: SatSpec | null = null, shots: (Shot | null)[] = [null, null], asked = '', spaceAbort: AbortController | null = null;

    const dense = frame.stretch(0, -75), ICE_KEY = frame.id === 'polar' ? 25_000 : 40_000, iceKey = (x: number, y: number) => Math.round(x / ICE_KEY) * 1000 + Math.round(y / ICE_KEY);
    const sampleGlobal = (x: number, y: number) => { const s = sampleReal(global!, x, y); if (!s) return null; const a = s.toward * Math.PI / 180; return { speed: s.speed, u: s.speed * Math.sin(a), v: s.speed * Math.cos(a) }; };
    const reliefSource = (lat: number) => lat < -51 ? 'IBCSO v2' : 'ETOPO 2022 · NOAA';
    const sx = (x: number) => (x - cx) * scale + w / 2, sy = (y: number) => h / 2 - (y - cy) * scale;
    const toWorld = (px: number, py: number): XY => [cx + (px - w / 2) / scale, cy - (py - h / 2) / scale];
    const seen = (x: number, y: number, pad = 20) => x > -pad && y > -pad && x < w + pad && y < h + pad;

    // --- Fotos: una por objeto cuando existe con licencia abierta ---
    const photoOf = (layer: CatalogLayer, p: Props): Photo | undefined => {
      if (p.thumb_url) return { img: String(p.thumb_url), by: String(p.author ?? ''), lic: String(p.license ?? ''), url: String(p.source_url ?? '') };
      if ((layer.id === 'recent_media' || layer.id === 'social') && p.media_url) return { img: String(p.media_url), by: String(p.attribution ?? ''), lic: String(p.licence ?? ''), url: String(p.page ?? '') };
      if (!book) return undefined;
      if (layer.id === 'satellites') return book.satellites[String(p.norad_id)];
      if (layer.id === 'vessels') return book.vessels[String(p.mmsi)];
      if (layer.photo === '@stations') return book.stations[String(p.base)];
      if (layer.photo?.startsWith('=')) return book.species[layer.photo.slice(1)];
      const name = layer.id === 'migrations' ? p.scientific : layer.photo && p[layer.photo];
      return name ? book.species[String(name).split(' ').slice(0, 2).join(' ')] : undefined;
    };
    engine.current.photo = photoOf;
    const small = (url: string) => url.replace(/\/medium\./, '/square.').replace(/width=\d+/, 'width=120');
    const badges = new Map<string, HTMLCanvasElement | null>();
    let refresh: ReturnType<typeof setTimeout> | undefined;
    const badge = (photo: Photo, color: string): HTMLCanvasElement | null => {
      const key = photo.img + color, ready = badges.get(key);
      if (ready !== undefined) return ready;
      badges.set(key, null);
      const image = new Image(); image.referrerPolicy = 'no-referrer'; image.decoding = 'async';
      image.onload = () => {
        const { c, g } = make(), size = 76, side = Math.min(image.width, image.height);
        c.width = c.height = size;
        g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 1, 0, 7); g.fillStyle = 'rgba(2,10,20,.85)'; g.fill();
        g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 5, 0, 7); g.fillStyle = color; g.fill();
        g.beginPath(); g.arc(size / 2, size / 2, size / 2 - 9, 0, 7); g.clip();
        g.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 7, 7, size - 14, size - 14);
        badges.set(key, c);
        clearTimeout(refresh); refresh = setTimeout(() => { if (!abort.signal.aborted) paintStill(); }, 150);
      };
      image.src = small(photo.img);
      return null;
    };

    // --- Fondo ---
    /** Imagen de satélite, encima del relieve y del fluido, debajo de las demás capas. */
    const drawSpace = () => {
      if (!space) return; const edge = space.other ? w * space.split : w;
      shots.forEach((s, i) => { if (!s?.image || (i && !space!.other)) return; const [a, b, c, d] = s.box; oc.save(); oc.beginPath(); oc.rect(i ? edge : 0, 0, i ? w - edge : edge, h); oc.clip(); oc.beginPath(); oc.arc(sx(0), sy(0), frame.half * scale, 0, 7); oc.clip(); oc.globalAlpha = space!.veil; oc.drawImage(s.image, sx(a), sy(d), (c - a) * scale, (d - b) * scale); oc.restore(); });
      if (space.other) { oc.fillStyle = '#fff'; oc.fillRect(edge - 1, 0, 2, h); }
    };
    const spaceBox = (): Box | null => { const [a, d] = toWorld(0, 0), [c, b] = toWorld(w, h); return clip([a, b, c, d]); };
    const loadSpace = () => {
      const box = space && frame.id === 'polar' ? spaceBox() : null, key = space && box ? [space.sensor.id, space.date, space.other, ...box.map(Math.round)].join() : ''; if (key === asked) return; asked = key; spaceAbort?.abort(); if (!space || !box) return;
      const spec = space, mine = spaceAbort = new AbortController(), k = Math.min(dpr, 2560 / ((box[2] - box[0]) * scale), 2560 / ((box[3] - box[1]) * scale)), pw = Math.max(16, Math.round((box[2] - box[0]) * scale * k)), ph = Math.max(16, Math.round((box[3] - box[1]) * scale * k));
      size_ = [box, pw, ph]; setSatState(['loading', 'loading']);
      [spec.date, spec.other].forEach((d, i) => { if (i && !d) return; const put = (shot: Shot | null, state: SatState) => { if (mine.signal.aborted || abort.signal.aborted) return; shots[i] = shot; setSatState(v => i ? [v[0], state] : [state, v[1]]); drawBase(); }; gate.load([spec.sensor.id, d, pw, ph, ...box.map(Math.round)].join(), () => takeShot(spec.sensor, d, box, pw, ph)).then(s => put(s, s.image ? 'ok' : 'empty')).catch(() => { if (!mine.signal.aborted) asked = ''; put(null, 'error'); }); });
    };
    const drawBase = () => {
      bc.setTransform(dpr, 0, 0, dpr, 0, 0);
      bc.fillStyle = '#02070f'; bc.fillRect(0, 0, w, h);
      bc.imageSmoothingQuality = 'high'; // el relieve se estira al acercarse: suavizado de mejor calidad
      if (world) bc.drawImage(world, sx(-frame.half), sy(frame.half), 2 * frame.half * scale, 2 * frame.half * scale);
      if (sharp) bc.drawImage(sharp.canvas, sx(sharp.x0), sy(sharp.y0), sharp.canvas.width * sharp.size * scale, sharp.canvas.height * sharp.size * scale);
      // En su propio lienzo, encima del fluido: debajo de él los campos, el calor y los nombres no se leían.
      oc.setTransform(dpr, 0, 0, dpr, 0, 0); oc.clearRect(0, 0, w, h);
      drawSpace();
      oc.save(); placeFrozen(oc); oc.drawImage(under.c, 0, 0, w, h); oc.restore();
      oc.strokeStyle = 'rgba(210,235,250,.13)'; oc.lineWidth = 1; oc.fillStyle = 'rgba(210,235,250,.6)'; oc.font = '10px system-ui';
      for (const { line, label } of frame.graticule) {
        oc.beginPath(); for (let i = 0; i < line.length; i += 2) if (i) oc.lineTo(sx(line[i]), sy(line[i + 1])); else oc.moveTo(sx(line[0]), sy(line[1])); oc.stroke();
        if (label) oc.fillText(label, sx(line[0]) + 4, sy(line[1]) - 3);
      }
      oc.font = 'italic 14px Georgia,serif'; oc.fillStyle = 'rgba(190,226,242,.78)'; oc.textAlign = 'center';
      if (live.current.labels) for (const n of frame.names) oc.fillText(live.current.english ? n.en : n.es, sx(n.at[0]), sy(n.at[1]));
      oc.textAlign = 'start';
    };
    /** Lleva lo ya pintado al encuadre actual mientras el usuario arrastra o acerca. */
    const placeFrozen = (g: CanvasRenderingContext2D) => {
      const k = scale / frozen.scale;
      g.translate(sx(frozen.cx) - w / 2 * k, sy(frozen.cy) - h / 2 * k); g.scale(k, k);
    };
    const clipWorld = (g: CanvasRenderingContext2D) => { g.beginPath(); if (frame.id === 'polar') g.arc(sx(0), sy(0), frame.half * scale, 0, 7); else g.rect(sx(-frame.half), sy(frame.half), 2 * frame.half * scale, 2 * frame.half * scale); g.clip(); };

    const active = () => live.current.on.map(id => loaded.current.get(id)).filter((l): l is Loaded => !!l && shown(l.layer.id));
    const month = () => new Date(Date.UTC(2026, 0, 1 + clock.current)).getUTCMonth() + 1;

    // --- Campos y mapas de calor, debajo de las partículas ---
    const paintUnder = () => {
      const g = under.g;
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h); g.save(); clipWorld(g);
      const fields = active().filter(l => l.layer.how === 'field'), main = fields[fields.length - 1];
      for (const l of fields) {
        const { layer } = l, bins = new Map<number, Path2D>();
        // Con muchos campos a la vez solo se rellena el de arriba; los demás siguen en la leyenda y en el inspector.
        if (l !== main && fields.length > 4) continue;
        g.globalAlpha = l === main ? 0.66 : 0.9;
        const taken = new Set<number>(), offset = fields.indexOf(l) * 5;
        for (const row of l.rows) {
          const x = sx(row.x), y = sy(row.y);
          if (!seen(x, y, 90 + scale * 80000)) continue;
          const value = row.props[layer.value!];
          if (typeof value !== 'number' || layer.skip0 && value === 0) continue;
          const bin = Math.round(scaleOf(layer, value) * 40);
          let path = bins.get(bin); if (!path) bins.set(bin, path = new Path2D());
          if (l === main) {
            // Medio píxel de solape: sin él aparecen juntas entre celdas vecinas.
            const c = cellCorners(layer, row, frame); c.forEach(([a, b], i) => { const p = sx(a) + (i === 1 || i === 2 ? .4 : -.4), q = sy(b) + (i > 1 ? -.4 : .4); if (i) path!.lineTo(p, q); else path!.moveTo(p, q); }); path.closePath();
          } else {
            // Un campo secundario se muestra como puntos separados para no tapar al principal.
            const key = Math.floor((x + offset) / 13) * 4096 + Math.floor((y + offset) / 13);
            if (taken.has(key)) continue;
            taken.add(key); path.rect(x - 1.5, y - 1.5, 3, 3);
          }
        }
        for (const [bin, path] of bins) { g.fillStyle = `rgb(${rampColor(layer.ramp!, bin / 40)})`; g.fill(path); }
      }
      g.globalAlpha = 1;
      const heats = active().filter(l => l.layer.how === 'heat');
      if (heats.length) {
        const f = 3, gw = Math.ceil(w / f), gh = Math.ceil(h / f), radius = Math.max(8, Math.min(48, 110_000 * dense * scale)) / f, reach = Math.ceil(radius * 2.4);
        for (const l of heats) {
          const sum = new Float32Array(gw * gh);
          for (const row of l.rows) {
            if (l.layer.month && row.props[l.layer.month] !== month()) continue;
            const x = sx(row.x) / f, y = sy(row.y) / f;
            if (x < -reach || y < -reach || x > gw + reach || y > gh + reach) continue;
            const v = l.layer.value ? row.props[l.layer.value] : 1, weight = l.layer.value ? (typeof v === 'number' && v > 0 ? 0.08 + scaleOf(l.layer, v) : 0) : 1;
            if (!weight) continue;
            for (let j = Math.max(0, Math.ceil(y - reach)); j <= Math.min(gh - 1, y + reach); j++) for (let i = Math.max(0, Math.ceil(x - reach)); i <= Math.min(gw - 1, x + reach); i++)
              sum[j * gw + i] += weight * Math.exp(-((i - x) ** 2 + (j - y) ** 2) / (2 * radius * radius / 2.2));
          }
          let peak = 0; const some = sum.filter(v => v > 1e-3).sort(); peak = some[Math.floor(some.length * .985)] ?? 0;
          if (!peak) continue;
          const { c, g: k } = make(); c.width = gw; c.height = gh;
          const image = k.createImageData(gw, gh);
          for (let i = 0; i < sum.length; i++) {
            const s = Math.min(1, Math.sqrt(sum[i] / peak)); if (s < 0.06) continue;
            const [r, a, b] = rampColor('heat', s); image.data.set([r, a, b, 255 * Math.min(.74, s * 1.15)], i * 4);
          }
          k.putImageData(image, 0, 0);
          g.globalAlpha = heats.length > 1 ? 0.7 : 1; g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, gw * f, gh * f); g.globalAlpha = 1;
        }
      }
      g.restore();
    };

    // --- Líneas, áreas, flechas, glifos, fotos y etiquetas ---
    const trace = (g: CanvasRenderingContext2D | Path2D, l: Loaded, close: boolean) => {
      const [x0, y1] = toWorld(0, 0), [x1, y0] = toWorld(w, h);
      for (const s of l.shapes) {
        if (s.box[2] < x0 || s.box[0] > x1 || s.box[3] < y0 || s.box[1] > y1) continue;
        if (close && Math.max(s.box[2] - s.box[0], s.box[3] - s.box[1]) * scale < 0.6) continue;
        for (const r of s.rings) {
          let px = sx(r[0]), py = sy(r[1]); g.moveTo(px, py);
          for (let i = 2; i < r.length; i += 2) {
            const x = sx(r[i]), y = sy(r[i + 1]);
            if (Math.abs(x - px) + Math.abs(y - py) < 0.8 && i < r.length - 2) continue;
            g.lineTo(x, y); px = x; py = y;
          }
          if (close) g.closePath();
        }
      }
    };
    const arrow = (g: CanvasRenderingContext2D, x: number, y: number, vx: number, vy: number, length: number, color: string) => {
      const k = length / Math.hypot(vx, vy), ex = x + vx * k, ey = y + vy * k, a = Math.atan2(vy, vx);
      g.beginPath(); g.moveTo(x, y); g.lineTo(ex, ey);
      for (const s of [-1, 1]) { g.moveTo(ex, ey); g.lineTo(ex - 4.5 * Math.cos(a + s * .5), ey - 4.5 * Math.sin(a + s * .5)); }
      g.lineWidth = 3.4; g.strokeStyle = 'rgba(2,10,20,.72)'; g.stroke(); g.lineWidth = 1.5; g.strokeStyle = color; g.stroke();
    };
    const paintStill = () => {
      const g = still.g, zoom = scale / fit, near = Math.log2(Math.max(1, zoom));
      frozen = { cx, cy, scale };
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, still.c.width, still.c.height);
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.save(); clipWorld(g); g.lineJoin = g.lineCap = 'round';
      placed = [];
      const boxes: [number, number, number, number][] = [];
      const free = (x: number, y: number, a: number, b: number) => {
        if (boxes.some(q => x < q[2] && x + a > q[0] && y < q[3] && y + b > q[1])) return false;
        boxes.push([x, y, x + a, y + b]); return true;
      };
      const write = (text: string, x: number, y: number, color: string) => {
        g.font = '600 11px system-ui'; const wide = g.measureText(text).width;
        if (!free(x - 2, y - 9, wide + 4, 13)) return;
        g.lineWidth = 3; g.strokeStyle = 'rgba(2,10,20,.88)'; g.strokeText(text, x, y); g.fillStyle = color; g.fillText(text, x, y);
      };
      const list = active();
      for (const l of list) if (l.layer.how === 'area') {
        const path = new Path2D(); trace(path, l, true);
        g.fillStyle = l.layer.color!; g.globalAlpha = l.layer.id === 'radar' ? .34 : .14; g.fill(path, 'evenodd');
        g.globalAlpha = .9; g.lineWidth = 1; g.strokeStyle = l.layer.color!; g.stroke(path); g.globalAlpha = 1;
      }
      for (const l of list) if (l.shapes.length && l.layer.how !== 'area') {
        const path = new Path2D(); trace(path, l, false);
        const strong = l.layer.id === 'cables' || l.layer.id === 'plates', thin = l.layer.id === 'isobaths' || l.layer.id === 'orbits';
        if (!thin) { g.lineWidth = strong ? 4.5 : 3; g.strokeStyle = 'rgba(2,10,20,.6)'; g.stroke(path); }
        g.lineWidth = strong ? 2.2 : thin ? .8 : 1.3; g.globalAlpha = thin ? .5 : .95; g.strokeStyle = l.layer.color!; g.stroke(path); g.globalAlpha = 1;
        if (strong && live.current.labels) for (const s of l.shapes) {
          const r = s.rings[0], m = Math.floor(r.length / 4) * 2, x = sx(r[m]), y = sy(r[m + 1]);
          if (seen(x, y, 0) && zoom > 2.5) write(rowName(l.layer, l.rows[s.row].props, live.current.english), x + 6, y, l.layer.color!);
        }
      }
      // Análisis fijo: flechas quietas. Lo que se mueve son siempre trazadores calculados.
      if (shown('wind_arrows') && windField) {
        const v = new Float64Array(2), n = Math.min(60_000, Math.round(520 * zoom * zoom));
        for (const [lon, lat] of fibonacciCap(n, -60)) {
          const [x, y] = frame.forward(lon, lat), px = sx(x), py = sy(y);
          if (!seen(px, py) || !samplePlane(windField, x, y, v)) continue;
          const speed = Math.hypot(v[0], v[1]); if (speed < .5) continue;
          arrow(g, px, py, v[0], -v[1], 7 + Math.min(13, speed * .7), GUST.colors[Math.min(4, Math.floor(speed / GUST.step))]);
        }
      }
      for (const l of list) if (l.layer.how === 'arrow') {
        const taken = new Set<number>();
        for (const row of l.rows) {
          const x = sx(row.x), y = sy(row.y), key = Math.floor(x / 22) * 4096 + Math.floor(y / 22);
          if (!seen(x, y) || taken.has(key)) continue;
          taken.add(key);
          const speed = Number(row.props[l.layer.value!]), a = Number(row.props[l.layer.bearing!]) * Math.PI / 180 + frame.turn(row.lon, row.lat);
          arrow(g, x, y, Math.sin(a), -Math.cos(a), 6 + 12 * scaleOf(l.layer, speed), `rgb(${rampColor(l.layer.ramp!, scaleOf(l.layer, speed))})`);
        }
      }
      for (const l of list) if (l.layer.how === 'dots') {
        g.fillStyle = l.layer.color!; g.globalAlpha = .75; const s = 1.1 + near * .35; g.beginPath();
        for (const row of l.rows) { const x = sx(row.x), y = sy(row.y); if (seen(x, y)) g.rect(x - s / 2, y - s / 2, s, s); }
        g.fill(); g.globalAlpha = 1;
      }
      // Glifos: los que caen juntos se agrupan; al acercarse se separan.
      const groups: Placed[] = [];
      for (const l of list) if (l.layer.how === 'glyph' || l.layer.id === 'cables') {
        const size = zoom > 14 ? 9 : zoom > 3 ? 24 : 32, cells = new Map<number, Placed>();
        l.rows.forEach((row, i) => {
          if (l.layer.id === 'cables' && !row.props.tipo || l.layer.id === 'bases' && !keepsBase(row.props, live.current.baseFilter)) return;
          const x = sx(row.x), y = sy(row.y);
          if (!seen(x, y)) return;
          const key = Math.floor(x / size) * 4096 + Math.floor(y / size), cell = cells.get(key);
          if (cell) cell.rows.push(i); else { const p = { x: row.x, y: row.y, layer: l.layer, rows: [i] }; cells.set(key, p); groups.push(p); }
        });
      }
      for (const p of groups) {
        const l = loaded.current.get(p.layer.id)!, props = l.rows[p.rows[0]].props, { layer } = p, x = sx(p.x), y = sy(p.y);
        let r = 2.9 + Math.min(3, near * .8) + Math.min(4, Math.log2(p.rows.length) * .7), color = layer.color!;
        if (layer.size) r += 5 * Math.sqrt(Math.max(0, Number(props[layer.size]) || 0) / (layer.size === 'mag' ? 9 : 25_000));
        if (layer.value) { const values = p.rows.map(i => l.rows[i].props[layer.value!]).filter((v): v is number => typeof v === 'number'); color = values.length ? `rgb(${rampColor(layer.ramp!, scaleOf(layer, Math.max(...values)))})` : '#64748b'; }
        let glyph = layer.glyph ?? 'circle';
        if (layer.id === 'bases') {
          const best = p.rows.map(i => l.rows[i].props).find(q => q.webcam_url) ?? props, style = baseGlyph(best);
          glyph = style.glyph; color = style.color; r = Math.max(4.5, r);
          if (best.webcam_url) { g.beginPath(); g.arc(x, y, r + 5, 0, 7); g.lineWidth = 4; g.strokeStyle = 'rgba(2,10,20,.7)'; g.stroke(); g.lineWidth = 1.8; g.strokeStyle = '#22d3ee'; g.stroke(); }
        }
        const sprite = glyphSprite(glyph, color, Math.min(13, r), dpr), size = sprite.width / dpr;
        g.drawImage(sprite, x - size / 2, y - size / 2, size, size);
        placed.push(p);
      }
      if (live.current.photos) {
        const room = Math.min(46, Math.round(w * h / 26_000)), spots: XY[] = [];
        const order = groups.map(p => { const l = loaded.current.get(p.layer.id)!; for (const i of p.rows.slice(0, 6)) { const photo = photoOf(p.layer, l.rows[i].props); if (photo) return { p: { ...p, photo }, n: p.rows.length }; } return null; })
          .concat(shown('social') ? (loaded.current.get('social')?.rows ?? []).flatMap((row, i) => { const layer = loaded.current.get('social')!.layer, photo = photoOf(layer, row.props); return photo ? [{ p: { layer, x: row.x, y: row.y, rows: [i], photo } as Placed & { photo: Photo }, n: Number(row.props.publicaciones) }] : []; }) : [])
          .filter((v): v is { p: Placed & { photo: Photo }; n: number } => !!v).sort((a, b) => b.n - a.n);
        const each = new Map<string, number>(); // reparte los puestos entre capas
        const share = Math.max(5, Math.ceil(room / Math.max(1, new Set(order.map(o => o.p.layer.id)).size)));
        for (const { p } of order) {
          if (spots.length >= room) break;
          const x = sx(p.x), y = sy(p.y), used = each.get(p.layer.id) ?? 0;
          if (used >= share || !seen(x, y, -8) || spots.some(s => Math.hypot(s[0] - x, s[1] - y) < 44)) continue;
          spots.push([x, y]); each.set(p.layer.id, used + 1);
          const image = badge(p.photo, p.layer.color!), r = zoom > 3 ? 19 : 15;
          if (image) { g.drawImage(image, x - r, y - r, r * 2, r * 2); boxes.push([x - r, y - r, x + r, y + r]); }
        }
      }
      if (live.current.labels) for (const p of groups) {
        const l = loaded.current.get(p.layer.id)!, x = sx(p.x), y = sy(p.y);
        if (p.rows.length > 9) write(count(p.rows.length), x + 10, y + 4, '#fff');
        else if (p.rows.length === 1 && (p.layer.label && zoom > 1.8 || zoom > (p.layer.photo === '@stations' ? 2.5 : 9))) write(rowName(p.layer, l.rows[p.rows[0]].props, live.current.english).slice(0, 34), x + 10, y + 4, '#f1f5f9');
      }
      g.restore();
    };
    let telling: ReturnType<typeof setTimeout> | undefined;
    /** Actualiza la lista lateral con lo que quedó a la vista. */
    const tell = () => {
      clearTimeout(telling); if (!live.current.feed) return;
      telling = setTimeout(() => {
        const out: FeedItem[] = [];
        for (const s of traffic()) if (seen(sx(s.at[0]), sy(s.at[1]), 0)) out.push({ key: `${s.layer.id}${s.props.id ?? s.props.mmsi}`, kind: 'traffic', x: s.at[0], y: s.at[1], time: String(s.props.timestamp_utc ?? s.props.timestamp ?? ''), hit: { layer: s.layer, title: s.title, props: s.props, photo: s.photo } });
        for (const [id, kind, most] of [['bases', 'base', 120], ['social', 'photo', 40], ['recent_media', 'photo', 60], ['photos', 'photo', 60]] as const) {
          const l = loaded.current.get(id); if (!l || !shown(id)) continue; let n = 0;
          for (let i = 0; i < l.rows.length && n < most; i++) {
            const row = l.rows[i]; if (!seen(sx(row.x), sy(row.y), 0) || id === 'bases' && !keepsBase(row.props, live.current.baseFilter)) continue;
            n++; out.push({ key: id + i, kind, x: row.x, y: row.y, hit: { layer: l.layer, title: rowName(l.layer, row.props, live.current.english), props: row.props, photo: photoOf(l.layer, row.props), at: [row.lon, row.lat] } });
          }
        }
        if (!abort.signal.aborted) setItems(out);
      }, 120);
    };
    const repaint = () => { tell(); paintStill(); paintUnder(); drawBase(); wc.clearRect(0, 0, w, h); };

    const moved = () => {
      const limit = frame.half * 0.95;
      // En el Spilhaus el encuadre no se sale del cuadrado mientras quepa dentro.
      const inX = frame.id === 'spilhaus' ? Math.max(0, frame.half - w / 2 / scale) : limit, inY = frame.id === 'spilhaus' ? Math.max(0, frame.half - h / 2 / scale) : limit;
      cx = Math.max(-inX, Math.min(inX, cx)); cy = Math.max(-inY, Math.min(inY, cy));
      wc.clearRect(0, 0, w, h); drawBase(); clearTimeout(settle);
      settle = setTimeout(() => {
        if (abort.signal.aborted) return;
        if (elevation) {
          // Si lo que se ve ya está dentro del relieve pintado, a la misma escala, no se repinta.
          const size = Math.max(RELIEF_STEP, 1 / scale / Math.min(dpr, 1.5)), [vx0, vy0] = toWorld(0, 0), [vx1, vy1] = toWorld(w, h);
          const fits = sharp && Math.abs(sharp.size / size - 1) < 1e-6 && vx0 >= sharp.x0 && vy0 <= sharp.y0 && vx1 <= sharp.x0 + sharp.canvas.width * size && vy1 >= sharp.y0 - sharp.canvas.height * size;
          if (!fits) {
            const pad = RELIEF_PAD / scale, x0 = vx0 - pad, y0 = vy0 + pad;
            paintRelief_('view', { frame: frame.id, w: Math.ceil((vx1 - vx0 + 2 * pad) / size), h: Math.ceil((vy0 - vy1 + 2 * pad) / size), x0, y0, step: size }, canvas => { sharp = { canvas, x0, y0, size }; drawBase(); });
          }
        }
        repaint(); loadSpace();
      }, 180);
    };
    const resize = () => {
      const box = top.getBoundingClientRect(), first = w === 1, zoom = scale / fit;
      w = Math.max(2, box.width); h = Math.max(2, box.height); dpr = Math.min(2, window.devicePixelRatio || 1);
      for (const c of [base, over, top, under.c, still.c]) { c.width = w * dpr; c.height = h * dpr; }
      const fd = Math.min(dpr, 1.5); water.width = w * fd; water.height = h * fd; wc.setTransform(fd, 0, 0, fd, 0, 0);
      // Polar: el círculo entero cabe. Spilhaus: el océano llena la pantalla.
      fit = frame.id === 'polar' ? Math.min(w, h) / (2 * frame.half) * (w < 768 ? 1 : 0.94) : Math.max(w, h) / (2 * frame.half);
      scale = first ? fit : fit * zoom;
      if (first) { cx = frame.home[0]; cy = frame.home[1] - Math.min(45, h * 0.05) / scale; } // deja libre la barra de abajo
      sharp = null; reliefJob = null; latestView = -1; repaint(); moved();
    };

    // --- Trazadores ---
    const MAX = 5200, tracers = new Tracers(MAX), step = new Float64Array(2), at = new Float64Array(2), probe = new Float64Array(2);
    const seg = new Float32Array(MAX * 4), bucket = new Uint8Array(MAX), order = new Uint16Array(MAX), starts = new Uint16Array(41);
    const spawn = (i: number) => {
      if (scale / fit > 1.6) { const p = toWorld(Math.random() * w, Math.random() * h); tracers.spawn(i, p[0], p[1]); return; }
      const q = frame.random(); tracers.spawn(i, q[0], q[1]);
    };
    const EDGE_WIND = toPolar(0, -60)[1], FADE = toPolar(0, -58)[1] - toPolar(0, -60)[1]; // solo el plano polar tiene borde circular
    // El fluido se redibuja en cada cuadro porque sigue al mapa; en equipos lentos baja de resolución, no de dato.
    const drawFluid = (ms: number) => {
      const want = !!fluidView && !fluidView.lost && shown('currents'); if (!want) { if (fluidOn) { if (!fluidView!.lost) fluidView!.hide(); fluidOn = false; } return; }
      fluidOn = true; fluidView!.draw(w, h, scale, cx, cy, ms, quality > .8 ? 1 : quality > .5 ? .7 : .5);
    };
    const drawFlow = (dt: number) => {
      const water_ = shown('currents') && currentField, air = shown('wind') && windField;
      const want = !water_ && !air ? 0 : Math.round(Math.min(MAX, w * h / 210 * Math.min(1.2, Math.sqrt(dpr))) * quality);
      while (tracers.count < want) { spawn(tracers.count); tracers.age[tracers.count] = Math.random() * 60; tracers.count++; }
      tracers.count = want;
      wc.globalCompositeOperation = 'destination-out'; wc.fillStyle = `rgba(0,0,0,${1 - 0.945 ** dt})`; wc.fillRect(0, 0, w, h);
      wc.globalCompositeOperation = 'source-over';
      if (!want) return;
      starts.fill(0);
      for (let i = 0; i < want; i++) {
        bucket[i] = 40; // fuera de dibujo
        const wind = air && (!water_ || i % 3 === 0), f = wind ? windField! : currentField!;
        at[0] = tracers.x[i]; at[1] = tracers.y[i]; tracers.age[i] += dt;
        // Acelerado para que se vea: 1 m/s de agua = 3 px por fotograma; el viento, 25 veces menos.
        if (tracers.age[i] > tracers.life[i] || !advect(f, at, (wind ? 0.12 : 3) * dt / scale, step)) { spawn(i); continue; }
        if (!wind && fluidOn && !space && samplePlane(fluid!.field, at[0], at[1], probe)) { tracers.x[i] = at[0]; tracers.y[i] = at[1]; continue; } // ahí ya se ve el fluido medido, salvo que lo tape una imagen de satélite
        const speed = Math.hypot(step[0], step[1]), r = frame.id === 'polar' ? Math.hypot(at[0], at[1]) : 0;
        let alpha = tracerAlpha(tracers.age[i], tracers.life[i], r, wind ? EDGE_WIND : frame.half, FADE);
        // Sobre hielo compacto los trazadores se atenúan para no tapar la concentración medida.
        if (iceCells) alpha *= 1 - .7 * (iceCells.get(iceKey(at[0], at[1])) ?? 0) / 100;
        seg[i * 4] = sx(tracers.x[i]); seg[i * 4 + 1] = sy(tracers.y[i]); seg[i * 4 + 2] = sx(at[0]); seg[i * 4 + 3] = sy(at[1]);
        tracers.x[i] = at[0]; tracers.y[i] = at[1];
        const level = Math.min(3, Math.floor(alpha * 4));
        if (alpha > .06) bucket[i] = (wind ? 20 : 0) + Math.min(4, Math.floor(speed / (wind ? GUST.step : FLOW.step))) * 4 + level;
      }
      for (let i = 0; i < want; i++) starts[bucket[i]]++;
      let total = 0; for (let b = 0; b <= 40; b++) { const n = starts[b]; starts[b] = total; total += n; }
      for (let i = 0; i < want; i++) order[starts[bucket[i]]++] = i;
      wc.lineWidth = scale / fit > 3 ? 1.6 : 1.25; wc.lineCap = 'round';
      for (let k = 0; k < want;) {
        const b = bucket[order[k]]; if (b === 40) break;
        wc.beginPath();
        for (; k < want && bucket[order[k]] === b; k++) { const i = order[k] * 4; wc.moveTo(seg[i], seg[i + 1]); wc.lineTo(seg[i + 2], seg[i + 3]); }
        wc.strokeStyle = (b >= 20 ? GUST : FLOW).colors[Math.floor(b % 20 / 4)]; wc.globalAlpha = .25 + .2 * (b % 4 + .5); wc.stroke();
      }
      wc.globalAlpha = 1;
    };

    // --- Animales ---
    const animals = byId.get('migrations')!;
    const animalInfo = (c: FluidCorridor) => {
      const sp = species?.[c.speciesCode] as Record<string, string> | undefined;
      return { title: (live.current.english ? sp?.common_en : sp?.common_es) ?? c.speciesCommonEs, props: { scientific: sp?.scientific ?? '', individuo: c.id } as Props };
    };
    const drawAnimals = () => {
      const tails = new Map<string, Path2D[]>(), dots = new Map<string, Path2D>(), length = streakTailDays(8);
      for (const corridor of corridors) {
        if (live.current.only.length === 4 && corridor.speciesCode !== live.current.only) continue;
        const streak = streakAt(corridor, clock.current, length);
        if (!streak || !frame.has(...streak.head)) continue;
        const x = sx(streak.head[0]), y = sy(streak.head[1]);
        if (!seen(x, y)) continue;
        heads.push({ at: streak.head, corridor });
        let tail = tails.get(corridor.color);
        if (!tail) tails.set(corridor.color, tail = Array.from({ length: MAPPED_EARTH_STREAK.samples }, () => new Path2D()));
        let from = streak.head;
        streak.tail.forEach((to, k) => { tail![k].moveTo(sx(from[0]), sy(from[1])); tail![k].lineTo(sx(to[0]), sy(to[1])); from = to; });
        let dot = dots.get(corridor.color);
        if (!dot) dots.set(corridor.color, dot = new Path2D());
        dot.moveTo(x + 2.3, y); dot.arc(x, y, 2.3, 0, 2 * Math.PI);
      }
      tc.lineCap = 'round'; tc.lineWidth = 2;
      for (const [color, tail] of tails) { tc.strokeStyle = color; tail.forEach((path, k) => { tc.globalAlpha = Math.min(1, streakAlpha(k / tail.length) * 1.7); tc.stroke(path); }); }
      tc.globalAlpha = 1; tc.lineWidth = 0.8; tc.strokeStyle = 'rgba(2,7,15,.8)';
      for (const [color, path] of dots) { tc.stroke(path); tc.fillStyle = color; tc.fill(path); }
      if (!live.current.photos) return;
      // Una foto en movimiento por especie; cuando quedan pocos animales a la vista, una por animal.
      const all = heads.length <= 36, done = new Set<string>();
      for (const { at: p, corridor } of heads) {
        if (!all && done.has(corridor.speciesCode)) continue;
        done.add(corridor.speciesCode);
        const photo = photoOf(animals, animalInfo(corridor).props), image = photo && badge(photo, corridor.color);
        if (image) tc.drawImage(image, sx(p[0]) - 16, sy(p[1]) - 16, 32, 32);
      }
    };

    const orbitLayer = byId.get('satellites')!, shipLayer = byId.get('vessels')!;
    const satellitesNow = (id = '') => (orbits?.reckonedSatellitePositions()?.features ?? []).filter(f => id ? String(f.properties!.norad_id) === id : frame.id === 'spilhaus' || f.geometry.coordinates[1] < -50).map((f): Mover => {
        const p = f.properties as Props;
        return { at: frame.forward(f.geometry.coordinates[0], f.geometry.coordinates[1]), title: String(p.name), layer: orbitLayer, props: p, follow: `s${p.norad_id}`,
          photo: photoOf(orbitLayer, p), horizonKm: 6371 * Math.acos(6371 / (6371 + Number(p.altitude_km))) };
      });
    const placeSatellites = () => { movers = satellitesNow(); };
    const drawSatellites = () => {
      placeSatellites();
      const used: number[][] = [];
      for (const s of movers) {
        const x = sx(s.at[0]), y = sy(s.at[1]);
        if (s.follow === live.current.following) {
          // Círculo desde el que el satélite está sobre el horizonte. Es geometría, no lo que su sensor captura.
          const [lon, lat] = frame.inverse(...s.at), r = s.horizonKm! / 6371, a = lat * Math.PI / 180;
          tc.beginPath();
          for (let k = 0; k <= 72; k++) {
            const b = k * Math.PI / 36, f = Math.asin(Math.sin(a) * Math.cos(r) + Math.cos(a) * Math.sin(r) * Math.cos(b));
            const o = lon * Math.PI / 180 + Math.atan2(Math.sin(b) * Math.sin(r) * Math.cos(a), Math.cos(r) - Math.sin(a) * Math.sin(f));
            const q = frame.forward(o * 180 / Math.PI, f * 180 / Math.PI);
            if (k) tc.lineTo(sx(q[0]), sy(q[1])); else tc.moveTo(sx(q[0]), sy(q[1]));
          }
          tc.fillStyle = 'rgba(250,204,21,.07)'; tc.fill(); tc.lineWidth = 1; tc.strokeStyle = 'rgba(250,204,21,.7)'; tc.stroke();
        }
        const image = live.current.photos && s.photo && badge(s.photo, '#facc15');
        if (image) tc.drawImage(image, x - 16, y - 16, 32, 32);
        else { const g = glyphSprite('satellite', '#facc15', 6, dpr), size = g.width / dpr; tc.drawImage(g, x - size / 2, y - size / 2, size, size); }
        if (!live.current.labels || live.current.boxes || used.some(q => Math.abs(q[0] - x) < 78 && Math.abs(q[1] - y) < 13)) continue;
        used.push([x, y]);
        tc.font = '600 11px system-ui'; tc.lineJoin = 'round'; tc.strokeStyle = 'rgba(2,10,20,.88)'; tc.lineWidth = 3; tc.fillStyle = '#fde68a';
        tc.strokeText(s.title, x + (image ? 19 : 10), y + 4); tc.fillText(s.title, x + (image ? 19 : 10), y + 4);
      }
    };
    // Entre un reporte y otro el avión sigue su rumbo y su velocidad, hasta 20 minutos. Después se queda quieto y se apaga.
    const COAST_MS = 1_200_000;
    const glide = () => {
      const now = Date.now();
      for (const s of planes) {
        const v = Number(s.props.speed_kt) * .514444, h = Number(s.props.rumbo), from = s.from; if (!from || !(v > 25) || !Number.isFinite(h)) continue;
        const d = v * Math.min(COAST_MS, Math.max(0, now - Date.parse(String(s.props.timestamp_utc)))) / 1000 / 6_371_009, a = h * Math.PI / 180, la = from[1] * Math.PI / 180, lat = Math.asin(Math.sin(la) * Math.cos(d) + Math.cos(la) * Math.sin(d) * Math.cos(a)), lon = from[0] * Math.PI / 180 + Math.atan2(Math.sin(a) * Math.sin(d) * Math.cos(la), Math.cos(d) - Math.sin(la) * Math.sin(lat));
        const L = ((lon * 180 / Math.PI + 540) % 360) - 180, B = lat * 180 / Math.PI, gap = from[0] * Math.PI / 180 - lon, back = Math.atan2(Math.sin(gap) * Math.cos(la), Math.cos(lat) * Math.sin(la) - Math.sin(lat) * Math.cos(la) * Math.cos(gap)); // el rumbo cambia al avanzar por el círculo máximo
        s.at = frame.forward(L, B); s.heading = (d > 1e-7 ? back + Math.PI : a) + frame.turn(L, B);
      }
    };
    const traffic = () => {
      const f = live.current.trafficFilter, boats = new Map<string, Mover>();
      if (shown('vessels')) for (const s of [...reported, ...ships]) boats.set(String(s.props.id ?? s.props.mmsi), s);
      return [...boats.values(), ...(shown('aircraft') ? planes : [])].filter(s => frame.has(...s.at) && keepsTrack({ kind: s.layer.id === 'aircraft' ? 'aircraft' : 'vessel', zone: s.props.zone ?? (frame.inverse(...s.at)[1] < -60 ? 'antarctic_lt_60S' : 'gateway_50_60S') }, f));
    };
    const quiet = (s: Mover) => Date.now() - Date.parse(String(s.props.timestamp_utc)) > COAST_MS;
    /** Un avión por sitio de la pantalla y cuántos hay ahí. Los grupos se rehacen al cambiar la escala y cada 2 s, para que no parpadeen. */
    const pack = () => {
      const now = performance.now(); if (packed.scale === scale && now < packed.until) return;
      packed = { scale, until: now + 2000 };
      const list = traffic().filter(s => s.layer.id === 'aircraft').map(s => ({ s, old: quiet(s) ? 1 : 0, id: String(s.props.id) }));
      packs = flocks(list.sort((a, b) => a.old - b.old || (a.id < b.id ? -1 : 1)).map(q => q.s), 40 / scale, 24 / scale);
      // En el disco polar, los que están al norte de 50° S no se dibujan: una marca en el borde dice hacia dónde están.
      const f = live.current.trafficFilter, antarctic = (s: Mover) => s.props.operador_con_vuelos_antarticos || s.props.programa ? 0 : 1;
      rims = frame.id === 'polar' ? rimMarks(planes.filter(s => !frame.has(...s.at) && keepsTrack({ kind: 'aircraft', zone: s.props.zone }, f))
        .sort((a, b) => antarctic(a) - antarctic(b) || (quiet(a) ? 1 : 0) - (quiet(b) ? 1 : 0)), frame.half, 36) : [];
    };
    const drawPlanes = () => {
      if (!shown('aircraft')) { packs = []; rims = []; packed.until = 0; return; }
      pack(); const zoom = scale / fit, r = Math.max(6.5, Math.min(12, 6.5 + 1.8 * Math.log2(zoom)));
      tc.font = '600 11px system-ui'; tc.textAlign = 'left'; tc.lineJoin = 'round'; tc.lineWidth = 3;
      for (const { lead: s, all } of packs) {
        const x = sx(s.at[0]), y = sy(s.at[1]); if (!seen(x, y)) continue;
        const old = quiet(s), g = glyphSprite('plane', old ? '#8b9bb0' : s.layer.color!, r, dpr), size = g.width / dpr, n = all.length;
        tc.save(); tc.translate(x, y); tc.rotate(s.heading ?? 0); tc.globalAlpha = old ? .75 : 1; tc.drawImage(g, -size / 2, -size / 2, size, size); tc.restore();
        const text = live.current.boxes ? '' : n > 1 ? count(n) : zoom > 3 && live.current.labels ? s.title : ''; if (!text) continue;
        tc.strokeStyle = 'rgba(2,10,20,.9)'; tc.fillStyle = n > 1 ? '#fff' : '#bff3f8'; tc.strokeText(text, x + r * 1.3 + 2, y + 4); tc.fillText(text, x + r * 1.3 + 2, y + 4);
      }
      for (const m of rims) { // borde del disco: hacia dónde están los aviones del norte y cuántos son
        const [x, y] = rimPoint(m), key = !!(m.lead.props.operador_con_vuelos_antarticos || m.lead.props.programa); if (!seen(x, y)) continue;
        tc.save(); tc.translate(x, y); tc.rotate(-m.angle); tc.beginPath(); tc.moveTo(7, 0); tc.lineTo(-4, -5.5); tc.lineTo(-4, 5.5); tc.closePath();
        tc.fillStyle = key ? m.lead.layer.color! : '#8b9bb0'; tc.strokeStyle = 'rgba(2,10,20,.9)'; tc.lineWidth = 2; tc.stroke(); tc.fill(); tc.restore();
        const text = key ? `${m.lead.title}${m.all.length > 1 ? ` +${count(m.all.length - 1)}` : ''}` : count(m.all.length), ux = Math.cos(m.angle), uy = -Math.sin(m.angle);
        tc.textAlign = ux < -.3 ? 'left' : ux > .3 ? 'right' : 'center'; tc.lineWidth = 3;
        tc.strokeStyle = 'rgba(2,10,20,.9)'; tc.fillStyle = key ? '#bff3f8' : '#d5dde8'; tc.strokeText(text, x - ux * 14, y - uy * 14 + 4); tc.fillText(text, x - ux * 14, y - uy * 14 + 4);
      }
      tc.textAlign = 'left';
    };
    /** Punto de pantalla en el borde del disco polar, un poco hacia dentro, en la dirección de la marca. */
    const rimPoint = (m: RimMark<Mover>): XY => [sx(Math.cos(m.angle) * frame.half) - Math.cos(m.angle) * 10, sy(Math.sin(m.angle) * frame.half) + Math.sin(m.angle) * 10];
    const drawVessels = () => {
      glide(); const near = traffic();
      tc.lineWidth = 1.4; tc.lineCap = 'round';
      for (const s of near) { // estela: solo posiciones observadas en corridas anteriores. De los aviones, solo el avión.
        if (s.layer.id === 'aircraft') continue;
        const line = trails[`${s.props.kind}:${s.props.id}`]; if (!line || line.length < 2) continue;
        tc.beginPath(); line.forEach(([, lon, lat], i) => { const [a, b] = frame.forward(lon, lat); if (i) tc.lineTo(sx(a), sy(b)); else tc.moveTo(sx(a), sy(b)); }); tc.strokeStyle = s.layer.color!; tc.globalAlpha = .6; tc.stroke(); tc.globalAlpha = 1;
      }
      for (const s of near) {
        if (s.layer.id === 'aircraft') continue;
        // Un anillo que late: esa posición llegó de una antena.
        if (live.current.playing) { const k = (performance.now() / 2600 + Number(String(s.props.mmsi ?? s.props.id ?? 0).replace(/\D/g, '').slice(-3)) / 1000) % 1; tc.beginPath(); tc.arc(sx(s.at[0]), sy(s.at[1]), 6 + 20 * k, 0, 6.283); tc.lineWidth = 2 * (1 - k); tc.strokeStyle = s.layer.color!; tc.globalAlpha = .75 * (1 - k); tc.stroke(); tc.globalAlpha = 1; }
        const x = sx(s.at[0]), y = sy(s.at[1]), g = glyphSprite(s.layer.glyph!, s.props.data_freshness === 'stale' ? '#94a3b8' : s.layer.color!, 7, dpr), size = g.width / dpr;
        tc.save(); tc.translate(x, y); tc.rotate(s.heading ?? 0); tc.drawImage(g, -size / 2, -size / 2, size, size); tc.restore();
        const image = live.current.photos && s.photo && badge(s.photo, '#ffffff'); if (image) tc.drawImage(image, x + 8, y - 24, 32, 32);
      }
      const mine = live.current.following, path = mine?.startsWith('p') ? flown.get(mine.slice(1)) : undefined, me = path && planes.find(s => s.follow === mine);
      if (path && me) { // solo del avión que se sigue: por donde una antena lo oyó, y se apaga hacia atrás
        const pts = [...path.map(q => frame.forward(q[0], q[1])), me.at]; tc.lineWidth = 2.6; tc.strokeStyle = '#ffd54a'; for (let i = 1; i < pts.length; i++) { tc.globalAlpha = .12 + .8 * i / pts.length; tc.beginPath(); tc.moveTo(sx(pts[i - 1][0]), sy(pts[i - 1][1])); tc.lineTo(sx(pts[i][0]), sy(pts[i][1])); tc.stroke(); } tc.globalAlpha = 1;
      }
      drawPlanes();
    };
    const siteKey = (layer: string, p: Props) => layer === 'bases' ? `b-${slug(String(p.base ?? ''))}` : layer === 'airfields' ? `b-${slug(String(p.nombre ?? ''))}` : undefined;
    const spotOf = (id: string): Mover | undefined => { const s = id.startsWith('b-') && sites.current.find(q => q.key === id); return s ? { at: frame.forward(s.lon, s.lat), title: s.name, layer: byId.get(s.kind === 'pista' ? 'airfields' : 'bases')!, props: s.props, follow: id } : undefined; };
    /** El mismo contacto, con lo que pide la vista cercana. Sin altura o rumbo recibidos quedan en cero o vacíos, no inventados. */
    const targetOf = (s: Mover): Target => {
      const p = s.props, kind = s.follow[0] === 'p' ? 'plane' : s.follow[0] === 'v' ? 'ship' : s.follow[0] === 's' ? 'satellite' : 'site', num = (v: unknown) => v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v), [lon, lat] = s.from ?? frame.inverse(...s.at), head = kind === 'plane' ? num(p.rumbo) : num(p.heading_deg ?? p.heading ?? p.cog ?? p.course);
      return { key: s.follow, kind, id: s.follow.slice(1), title: s.title, lon, lat, km: kind === 'plane' ? (num(p.altitud_ft) ?? 0) * .0003048 : kind === 'satellite' ? num(p.altitude_km) ?? 0 : 0, heading: head !== null && head < 360.01 ? head : null, speedKt: num(p.speed_kt ?? p.sog), time: String(p.timestamp_utc ?? p.timestamp ?? p.calculated_at ?? ''), layer: s.layer.id, props: { ...p, aircraft_type: p.modelo }, trail: kind === 'plane' ? flown.get(s.follow.slice(1))?.map(q => [q[0], q[1], (num(p.altitud_ft) ?? 0) * .0003048] as [number, number, number]) : kind === 'ship' ? trails[`vessel:${p.id ?? p.mmsi}`]?.map(q => [q[1], q[2], 0] as [number, number, number]) : undefined };
    };
    const chased = (id: string): Mover | undefined => spotOf(id) ?? movers.find(s => s.follow === id) ?? planes.find(s => s.follow === id) ?? reported.find(s => s.follow === id) ?? ships.find(s => s.follow === id);
    /** Recuadro y nombre a lo que se mueve y está a la vista. Son posiciones recibidas o calculadas, no una cámara que reconoce. */
    const drawBoxes = () => {
      const all: [XY, string, string, string][] = [...(shown('satellites') ? movers : []).map(s => [s.at, s.title, `${Math.round(Number(s.props.altitude_km))} km`, '#ffd54a'] as [XY, string, string, string]),
        ...packs.map(({ lead: s, all: q }) => [s.at, q.length > 1 ? `${q.length} ${t('aviones', 'aircraft')}` : s.title, q.length > 1 || !Number.isFinite(Number(s.props.altitud_ft)) ? '' : `${count(Math.round(Number(s.props.altitud_ft) * .3048))} m`, '#8be9f7'] as [XY, string, string, string]),
        ...traffic().filter(s => s.layer.id !== 'aircraft').map(s => [s.at, s.title, Number.isFinite(Number(s.props.speed_kt)) ? `${Math.round(Number(s.props.speed_kt))} ${t('nudos', 'knots')}` : '', '#ffffff'] as [XY, string, string, string]),
        ...heads.map(({ at, corridor }) => [at, animalInfo(corridor).title, '', '#7dffb0'] as [XY, string, string, string])];
      const used: number[][] = []; tc.textAlign = 'left'; tc.lineCap = 'butt';
      for (const [at, name, more, color] of all.map(q => ({ q, d: Math.hypot(sx(q[0][0]) - w / 2, sy(q[0][1]) - h / 2) })).sort((a, b) => a.d - b.d).slice(0, 90).map(q => q.q)) {
        const x = sx(at[0]), y = sy(at[1]), r = 17, c = 7; if (!seen(x, y)) continue; tc.strokeStyle = color; tc.lineWidth = 1.6; tc.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { tc.moveTo(x + a * r, y + b * (r - c)); tc.lineTo(x + a * r, y + b * r); tc.lineTo(x + a * (r - c), y + b * r); } tc.stroke();
        const text = more ? `${name}  ${more}` : name; tc.font = '600 11px system-ui'; const wide = tc.measureText(text).width + 10; if (used.some(q => Math.abs(q[0] - x) < (q[2] + wide) / 2 && Math.abs(q[1] - y) < 19)) continue; used.push([x, y, wide]);
        tc.fillStyle = color; tc.fillRect(x - r - .8, y - r - 17, wide, 15); tc.fillStyle = '#02033a'; tc.fillText(text, x - r + 4, y - r - 5.5);
      }
    };
    const drawMeasure = () => {
      if (!measure.length) return;
      const ends = measure.map(p => frame.forward(...p));
      tc.strokeStyle = '#fde047'; tc.fillStyle = '#fde047'; tc.lineWidth = 2; tc.beginPath();
      if (live.current.drawing) { ends.forEach(([x, y], i) => { if (i) tc.lineTo(sx(x), sy(y)); else tc.moveTo(sx(x), sy(y)); }); tc.closePath(); tc.fillStyle = 'rgba(253,224,71,.16)'; tc.fill(); tc.stroke(); tc.fillStyle = '#fde047'; }
      else if (ends.length === 2) {
        const v = measure.map(([lo, la]) => { const a = la * Math.PI / 180, b = lo * Math.PI / 180; return [Math.cos(a) * Math.cos(b), Math.cos(a) * Math.sin(b), Math.sin(a)]; });
        for (let k = 0; k <= 48; k++) {
          const q = [0, 1, 2].map(i => v[0][i] * (1 - k / 48) + v[1][i] * k / 48), [x, y] = frame.forward(Math.atan2(q[1], q[0]) * 180 / Math.PI, Math.atan2(q[2], Math.hypot(q[0], q[1])) * 180 / Math.PI);
          if (k) tc.lineTo(sx(x), sy(y)); else tc.moveTo(sx(x), sy(y));
        }
        tc.stroke();
      }
      for (const [x, y] of ends) { tc.beginPath(); tc.arc(sx(x), sy(y), 5, 0, 7); tc.fill(); }
    };

    const draw = (now: number) => {
      tick = requestAnimationFrame(draw);
      const ms = Math.max(0, Math.min(100, now - last)); last = now;
      if (document.hidden || live.current.covered || document.body.dataset.covered) return; // con otra pantalla encima, el mapa descansa
      // Si el equipo no da más de ~40 fps, menos partículas; nunca menos datos.
      pace += (ms - pace) * .03;
      // Por tiempo y no por cuadro: en un equipo que da 3 fps, bajar por cuadro tardaba más de un minuto.
      quality = Math.max(.3, Math.min(1, quality * (pace > 25 ? .995 : pace < 19 ? 1.004 : 1) ** (ms / 16.7)));
      drawFluid(live.current.playing ? ms : 0);
      if (live.current.playing) { clock.current = advanceAnnualClock(clock.current, ms, 4); drawFlow(ms / 16.7); }
      if (Math.floor(clock.current) !== shownDay) setDay(shownDay = Math.floor(clock.current));
      if (month() !== shownMonth) { shownMonth = month(); if (active().some(l => l.layer.month)) { paintUnder(); drawBase(); } }
      tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, top.width, top.height);
      tc.setTransform(dpr, 0, 0, dpr, 0, 0); tc.save(); placeFrozen(tc); tc.drawImage(still.c, 0, 0, w, h); tc.restore();
      heads = []; if (!shown('satellites')) movers = [];
      if (shown('migrations')) drawAnimals();
      if (shown('satellites')) drawSatellites();
      if (shown('vessels') || shown('aircraft')) drawVessels();
      if (live.current.boxes) drawBoxes();
      drawMeasure();
      // Un satélite puede estar al otro lado del planeta: de cerca se ve igual, aunque aquí no aparezca.
      if (wanted.current && (chased(wanted.current) ?? (wanted.current[0] === 's' && eager.current && satellitesNow(wanted.current.slice(1))[0]))) { const w_ = wanted.current, s = chased(w_); wanted.current = ''; if (w_[0] !== 'b' || eager.current) setFollowing(w_); if (eager.current) { const m = eager.current; eager.current = undefined; track.current(w_, m); } else if (s) { engine.current.go(...s.at, 5); const [lon, lat] = s.from ?? frame.inverse(...s.at); setPicked({ lon, lat, lines: [], hits: [{ layer: s.layer, title: s.title, props: s.props, photo: s.photo ?? photoOf(s.layer, s.props), follow: w_, at: w_[0] === 'b' ? [lon, lat] : undefined }] }); } }
      const id = live.current.following;
      if (id) {
        const p = chased(id)?.at ?? heads.find(d => `a${d.corridor.id}` === id)?.at;
        if (!p) setFollowing(null); // salió de la zona o terminó su recorrido
        else if (Math.hypot(p[0] - cx, p[1] - cy) * scale > 1) { cx = p[0]; cy = p[1]; if (Math.hypot(cx - frozen.cx, cy - frozen.cy) * scale > w / 3) repaint(); else drawBase(); }
      }
    };

    // --- Inspector ---
    const REACH = 14; // radio de 14 px: zona táctil de 28 px, mayor que el mínimo de 24
    const hitsAt = (px: number, py: number): Hit[] => {
      const [x, y] = toWorld(px, py), hits: (Hit & { d: number })[] = [], reach = REACH / scale;
      const add = (d: number, hit: Hit) => hits.push({ ...hit, d });
      for (const s of [...(shown('satellites') ? movers : []), ...traffic()]) {
        if (s.layer.id === 'aircraft') continue;
        const d = Math.hypot(sx(s.at[0]) - px, sy(s.at[1]) - py); if (d < REACH + 4) add(d - 6, { layer: s.layer, title: s.title, props: s.props, photo: s.photo, follow: s.follow || undefined });
      }
      if (shown('aircraft')) for (const { lead, all } of packs) { // tocar un grupo muestra todos sus aviones
        const d = Math.hypot(sx(lead.at[0]) - px, sy(lead.at[1]) - py); if (d < REACH + 4) all.forEach((s, k) => add(d - 6 + k * .001, { layer: s.layer, title: s.title, props: s.props, follow: s.follow || undefined }));
      }
      if (shown('aircraft')) for (const m of rims) { // tocar una marca del borde muestra los aviones de esa dirección
        const [x, y] = rimPoint(m), d = Math.hypot(x - px, y - py); if (d < REACH + 8) m.all.forEach((s, k) => add(d - 6 + k * .001, { layer: s.layer, title: s.title, props: s.props }));
      }
      for (const { at: p, corridor } of heads) {
        const d = Math.hypot(sx(p[0]) - px, sy(p[1]) - py); if (d >= REACH) continue;
        const info = animalInfo(corridor); add(d, { layer: animals, ...info, photo: photoOf(animals, info.props), follow: `a${corridor.id}` });
      }
      for (const p of placed) {
        const d = Math.hypot(sx(p.x) - px, sy(p.y) - py); if (d >= REACH + (p.photo ? 4 : 0)) continue;
        const l = loaded.current.get(p.layer.id)!;
        p.rows.slice(0, 40).forEach((i, k) => add(d + k * .01, { layer: p.layer, title: rowName(p.layer, l.rows[i].props, live.current.english), props: l.rows[i].props, photo: photoOf(p.layer, l.rows[i].props), at: [l.rows[i].lon, l.rows[i].lat], follow: siteKey(p.layer.id, l.rows[i].props) }));
      }
      for (const l of active()) {
        const put = (d: number, row: Loaded['rows'][number]) => add(d, { layer: l.layer, title: rowName(l.layer, row.props, live.current.english), props: row.props, at: l.shapes.length ? undefined : [row.lon, row.lat] });
        if (l.layer.how === 'area') { for (const s of l.shapes) if (insideShape(s, x, y)) put(40, l.rows[s.row]); continue; }
        if (l.shapes.length) { for (const s of l.shapes) { const d = distanceToShape(s, x, y, reach * .7); if (d < reach * .7) put(d * scale + 8, l.rows[s.row]); } continue; }
        if (l.layer.how === 'field' || l.layer.how === 'heat' || l.layer.how === 'dots' || l.layer.how === 'arrow') {
          const max = l.layer.how === 'field' ? Math.max((l.layer.cell_deg ? 111_000 * Math.max(l.layer.cell_deg[1], l.layer.cell_deg[0] * .5) : (l.layer.cell_km ?? 25) * 750) * dense, reach * .5) : reach;
          let best = max, row: Loaded['rows'][number] | null = null;
          for (const r of l.rows) { const d = Math.hypot(r.x - x, r.y - y); if (d < best && (!l.layer.month || r.props[l.layer.month] === month())) { best = d; row = r; } }
          if (row) put(60, row);
        }
      }
      return hits.sort((a, b) => a.d - b.d).slice(0, 60);
    };
    const here = (x: number, y: number) => {
      const [lon, lat] = frame.inverse(x, y), z = elevation?.(lon, lat), c = global ? sampleGlobal(x, y) : smoc && samplePolarSmoc(smoc, lon, lat), a = windField ? sampleFrozenWind(lon, lat) : null;
      const n = (v: number) => formatNumber(Math.round(v * 100) / 100, live.current.english), toward = (u: number, v: number) => Math.round((Math.atan2(u, v) * 180 / Math.PI + 360) % 360);
      const lines: [string, string, string][] = [];
      if (z !== undefined && Number.isFinite(z)) lines.push([z < 0 ? t('Fondo marino', 'Seabed') : t('Superficie', 'Surface'), `${n(z)} m`, reliefSource(lat)]);
      if (fluid && samplePlane(fluid.field, x, y, probe)) { const r = Math.hypot(x, y) || 1, e = (probe[0] * y - probe[1] * x) / r, o = (probe[0] * x + probe[1] * y) / r; lines.push([t('Corriente, medida', 'Current, measured'), `${n(Math.hypot(e, o))} m/s ${t('hacia', 'toward')} ${toward(e, o)}°`, `NOAA, ${t('altimetría', 'altimetry')} · ${formatTime(fluid.meta.current.time_utc)}`]); }
      if (fluid) { const g = fluid.field, q = fluid.sst[Math.round((y + g.half) / g.step) * g.n + Math.round((x + g.half) / g.step)]; if (q !== undefined && !Number.isNaN(q)) lines.push([t('Agua', 'Water'), `${n(q)} °C`, `NOAA OISST · ${formatTime(fluid.meta.sst.time_utc)}`]); }
      if (c) lines.push([t('Corriente, modelo', 'Current, model'), `${n(c.speed)} m/s ${t('hacia', 'toward')} ${toward(c.u, c.v)}°`, `SMOC · ${formatTime(global ? global.meta.valid_time_utc : smoc!.valid_time_utc)}`]);
      if (a) lines.push([t('Viento, análisis', 'Wind, analysis'), `${n(a.speed_ms)} m/s ${t('hacia', 'toward')} ${toward(a.u, a.v)}°`, 'GFS · 2026-12-18 12:00 UTC']);
      return { lon, lat, lines };
    };
    const pick = ([px, py]: XY) => {
      const [x, y] = toWorld(px, py);
      if (!frame.has(x, y)) {
        // Fuera del mapa dibujado solo hay aviones en ruta: también abren su ficha.
        const hits = hitsAt(px, py).filter(q => q.layer.id === 'aircraft'), [lon, lat] = frame.inverse(x, y);
        setPicked(hits.length && !live.current.drawing && !live.current.measuring ? { lon, lat, lines: [], hits } : null); return;
      }
      if (live.current.drawing) { const [lon, lat] = frame.inverse(x, y); measure.push([lon, lat]); setCorners(measure.length); return; }
      if (live.current.measuring) {
        const [lon, lat] = frame.inverse(x, y); measure = measure.length === 2 ? [[lon, lat]] : [...measure, [lon, lat]];
        const m = measure.length === 2 ? greatCircle(measure[0], measure[1]) : 0;
        setDistance(m ? `${formatNumber(m / 1000, live.current.english)} km · ${formatNumber(m / 1852, live.current.english)} ${t('millas náuticas', 'nautical miles')}` : '');
        return;
      }
      const place = here(x, y), z = elevation?.(place.lon, place.lat) ?? 0;
      if (z < 0) sea.current?.(place.lon, place.lat);
      setPicked({ ...place, sea: z < 0, hits: hitsAt(px, py) });
    };

    // --- Interacción ---
    const pointers = new Map<number, XY>();
    let travelled = 0, pinch = 0, hover = 0;
    const local = (e: { clientX: number; clientY: number }): XY => { const b = top.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const zoomAt = (factor: number, [px, py]: XY) => {
      const [wx, wy] = toWorld(px, py);
      scale = Math.max(fit * 0.8,
        Math.min(fit * 60, scale * factor));
      cx = wx - (px - w / 2) / scale; cy = wy + (py - h / 2) / scale; moved();
    };
    const hide = () => { if (tip.current) tip.current.hidden = true; };
    const point = ([px, py]: XY) => {
      const box = tip.current; if (!box) return;
      const [x, y] = toWorld(px, py); if (!frame.has(x, y)) { hide(); return; }
      const hit = hitsAt(px, py)[0], place = here(x, y), v = hit?.layer.value && hit.props[hit.layer.value];
      const spot = `${formatNumber(Math.abs(place.lat), false)}° ${place.lat < 0 ? 'S' : 'N'}, ${formatNumber(Math.abs(place.lon), false)}° ${place.lon < 0 ? t('O', 'W') : 'E'}`;
      box.textContent = hit ? `${hit.title}${v !== undefined && v !== '' ? ` · ${showValue(hit.layer.value!, v)} ${hit.layer.unit ?? ''}` : ''}\n${live.current.english ? hit.layer.en : hit.layer.es}\n${spot}` : `${spot}${place.lines[0] ? `\n${place.lines[0][0]}: ${place.lines[0][1]}` : ''}`;
      box.hidden = false; box.style.transform = `translate(${Math.min(w - 230, px + 16)}px,${Math.min(h - 70, py + 14)}px)`;
    };
    const down = (e: PointerEvent) => { hide(); top.setPointerCapture(e.pointerId); pointers.set(e.pointerId, local(e)); if (pointers.size === 1) travelled = 0; pinch = 0; };
    const move = (e: PointerEvent) => {
      const before = pointers.get(e.pointerId), p = local(e);
      if (!before) { if (e.pointerType === 'mouse' && performance.now() - hover > 70) { hover = performance.now(); point(p); } return; }
      pointers.set(e.pointerId, p);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()], gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) zoomAt(gap / pinch, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        pinch = gap; travelled = 99; return;
      }
      if (travelled > 5) setFollowing(null);
      travelled += Math.hypot(p[0] - before[0], p[1] - before[1]);
      cx -= (p[0] - before[0]) / scale; cy += (p[1] - before[1]) / scale; moved();
    };
    const up = (e: PointerEvent) => { if (pointers.delete(e.pointerId) && travelled <= 5 && e.type !== 'pointercancel') pick(local(e)); };
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0016), local(e)); };
    const key = (e: KeyboardEvent) => {
      const s = 60 / scale, go: Record<string, () => void> = {
        ArrowLeft: () => { cx -= s; }, ArrowRight: () => { cx += s; }, ArrowUp: () => { cy += s; }, ArrowDown: () => { cy -= s; } };
      if (e.key === '+' || e.key === '=') zoomAt(1.4, [w / 2, h / 2]);
      else if (e.key === '-') zoomAt(1 / 1.4, [w / 2, h / 2]);
      else if (e.key === 'Enter') pick([w / 2, h / 2]);
      else if (go[e.key]) { go[e.key](); moved(); } else return;
      e.preventDefault();
    };
    top.addEventListener('pointerdown', down); top.addEventListener('pointermove', move); top.addEventListener('pointerleave', hide);
    top.addEventListener('pointerup', up); top.addEventListener('pointercancel', up);
    top.addEventListener('wheel', wheel, { passive: false }); top.addEventListener('keydown', key);

    // --- Carga: una capa a la vez; si falla, lo dice en su fila ---
    const started = new Set<string>();
    let queue = Promise.resolve();
    const special: Record<string, () => Promise<string>> = {
      currents: async () => {
        if (frame.id === 'spilhaus') {
          // El mismo modelo SMOC en su malla Spilhaus mundial: primero la copia diaria, luego la fija.
          const { meta, field: f } = await loadCurrentField([{ base: DATA + 'live/ocean/', init: { cache: 'no-cache' } }, { base: DATA + 'science/' }], abort.signal);
          global = f; const u = new Float32Array(f.n * f.n).fill(NaN), v = u.slice();
          // Rapidez real y rumbo del plano: así el color significa lo mismo en los dos mapas.
          for (let i = 0; i < u.length; i++) if (f.valid[i]) { const k = Math.hypot(f.u[i], f.v[i]) / (Math.hypot(f.vx[i], f.vy[i]) || 1); u[i] = f.vx[i] * k; v[i] = f.vy[i] * k; }
          currentField = { half: f.half, step: f.step, n: f.n, u, v }; setTimes(s => ({ ...s, currents: meta.valid_time_utc })); return '';
        }
        smoc = await loadPolarSmoc(); currentField = planeField((lon, lat) => samplePolarSmoc(smoc!, lon, lat), smoc.half, smoc.step);
        // Encima, la corriente medida por altimetría con la temperatura del mismo día. Si falta, quedan los trazadores.
        if (FluidView.supported()) try { fluid = await loadFluid([DATA + 'live/ocean/', DATA + 'science/'], abort.signal); if (!abort.signal.aborted && fluidRef.current) { fluidView = new FluidView(fluidRef.current, fluid); setTimes(s => ({ ...s, currents: fluid!.meta.current.time_utc })); } } catch { fluid = null; }
        return ''; },
      migrations: async () => {
        const doc = await fetch(DATA + animals.file, { signal: abort.signal }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }) as MultispeciesDoc;
        species = doc.species; corridors = doc.individuals.map(i => buildFluidCorridor(i, frame.forward, 4)); return `${count(corridors.length)} ${t('animales', 'animals')}`;
      },
      satellites: async () => {
        const m = await import('../lib/observatory-orbits'), { catalogDate } = await m.getActiveSatellitePositions();
        orbits = m; setTimes(s => ({ ...s, satellites: catalogDate ?? '' })); return '';
      },
      vessels: async () => {
        // Si la red AIS abierta no responde, quedan los barcos que publica el colector propio.
        const [{ open }] = await Promise.all([readRaw(), readTracks()]); if (!open && !reported.length) throw new Error('AIS');
        if (open) ships = open.map(f => {
          const p = f.properties as Props, [lon, lat] = f.geometry.coordinates, course = Number(p.heading ?? p.cog ?? p.course);
          return { at: frame.forward(lon, lat), title: String(p.name || `MMSI ${p.mmsi}`), layer: shipLayer, props: p, follow: `v${p.id ?? p.mmsi}`, photo: photoOf(shipLayer, p), heading: Number.isFinite(course) && course < 361 ? course * Math.PI / 180 + frame.turn(lon, lat) : 0 };
        });
        const n = new Set([...ships, ...reported].map(s => String(s.props.id ?? s.props.mmsi))).size;
        return n ? count(n) : t('ninguno recibido ahora', 'none received now');
      },
    };
    special.aircraft = async () => {
      await readTracks(); const here = planes.filter(p => p.props.zone !== 'approach_25_50S').length, away = planes.length - here;
      if (frame.id === 'polar' && away) return `${here ? count(here) : t('ninguno', 'none')} ${t('al sur de 50° S', 'south of 50° S')} · ${count(away)} ${t('más al norte, marcados en el borde del disco', 'further north, marked on the disc edge')}`; // el disco termina en 50° S: fuera de él solo hay marcas en el borde
      return !planes.length ? t('ninguno recibido ahora', 'none received now') : away ? `${count(here)} ${t('al sur de 50° S', 'south of 50° S')} · ${count(away)} ${t('en las rutas que rodean el océano Austral', 'on routes around the Southern Ocean')}` : count(here);
    };
    // --- En vivo: adsb.fi cada diez segundos, solo donde se está mirando ---
    const flown = new Map<string, [number, number, string][]>(), instant = new Map<string, string>(); let lookedAt = 0, asking_ = false;
    const plane_ = (lon: number, lat: number, id: string, name: unknown, time: string, p: Props, heading: unknown) => {
      const age = Date.now() - Date.parse(time), old = newest.get(id); if (!(age < 3_600_000) || old && String(old.props.timestamp_utc) >= time) return;
      newest.set(id, { at: frame.forward(lon, lat), title: String(name ?? id).trim(), layer: byId.get('aircraft')!, props: { ...p, kind: 'aircraft', id, rumbo: heading as number, timestamp_utc: time, zone: lat < -60 ? 'antarctic_lt_60S' : lat <= -50 ? 'gateway_50_60S' : 'approach_25_50S' }, follow: `p${id}`, heading: Number(heading ?? 0) * Math.PI / 180 + frame.turn(lon, lat), from: [lon, lat] });
    };
    const track_ = (id: string, lon: number, lat: number, time: string) => { const line = flown.get(id) ?? []; if (!line.length || line[line.length - 1][2] < time) { line.push([lon, lat, time]); flown.set(id, line.slice(-180)); } };
    const take = (d: LiveAnswer) => {
      hear(d);
      for (const p of d.aircraft) {
        if (p.on_ground && p.lat > -60) continue; const old = newest.get(p.icao24); plane_(p.lon, p.lat, p.icao24, p.callsign ?? p.registration ?? p.icao24, p.observed_at, { ...(old ? { aerolinea: old.props.aerolinea, ruta: old.props.ruta, programa: old.props.programa } : {}), matricula: p.registration, modelo: p.aircraft_type, en_tierra: p.on_ground ? 'sí' : undefined, altitud_ft: p.altitude_ft, speed_kt: p.speed_kts, source: 'adsb.fi, en vivo' }, p.heading);
        instant.set(p.icao24, p.observed_at); track_(p.icao24, p.lon, p.lat, p.observed_at);
      }
      for (const [id, time] of instant) if (Date.now() - Date.parse(time) > 900_000) { instant.delete(id); flown.delete(id); }
      planes = [...newest.values()].filter(s => Date.now() - Date.parse(String(s.props.timestamp_utc)) < 3_600_000); packed.until = 0;
    };
    const lookLive = async (soon = false) => {
      if (asking_ || document.hidden || live.current.covered && !live.current.near || !shown('aircraft') || Date.now() - lookedAt < (soon ? 2500 : LIVE_EVERY - 500)) return;
      const by = live.current.near, chase = live.current.following ?? wanted.current, hex = !by && /^p[0-9a-f]{6}$/.test(chase) ? chase.slice(1) : '', mine = by && chased(by.key), [lon, lat] = by ? mine ? mine.from ?? frame.inverse(...mine.at) : [by.lon, by.lat] : frame.inverse(cx, cy), wide = !!by || Math.min(w, h) / 2 / scale < 1_600_000, area = wide && lat <= LIVE_NORTH;
      if (!hex && !area) { setSky(t('Acércate, o sigue un avión, para verlo en vivo.', 'Zoom in, or follow an aircraft, to see it live.')); return; }
      asking_ = true; lookedAt = Date.now();
      try { const d = await askLive(hex ? { hex } : { lat, lon }, abort.signal); if (abort.signal.aborted) return; take(d); if (hex && wanted.current === chase && !d.aircraft.length) wanted.current = ''; setSky(hex ? t('Siguiendo en vivo, cada 10 segundos.', 'Following live, every 10 seconds.') : d.aircraft.length ? t(`${d.aircraft.length} aviones en vivo a 460 km del centro.`, `${d.aircraft.length} aircraft live within 460 km of the centre.`) : t('En vivo: ninguna antena oye aviones aquí ahora.', 'Live: no antenna hears aircraft here now.')); }
      catch { if (!abort.signal.aborted) setSky(t('El dato en vivo no responde. Quedan las posiciones de cada 5 minutos.', 'Live data is not responding. The 5-minute positions remain.')); } finally { asking_ = false; }
    };
    /** Lo que publica scripts/collect_tracks.py. Si aún no existe o no hay red, el mapa sigue sin él. */
    const readTracks = async () => {
      const { found, history: past, status: state, recent } = await readRaw();
      if (abort.signal.aborted) return;
      if (state?.providers) setTracks(state);
      trails = past?.tracks ?? {}; reported = [];
      // Aviones: gana la posición más nueva entre las dos corridas; lo que pasa de una hora ya no es «ahora».
      newest = new Map([...newest].filter(([id]) => instant.has(id)));
      for (const f of recent) { const p = f.properties; plane_(...f.geometry.coordinates, String(p.icao24), p.callsign, new Date(String(p.observed_at)).toISOString(), { matricula: p.registration, modelo: p.aircraft_type, aerolinea: p.operator, ruta: p.route, [p.program_only ? 'programa' : 'operador_con_vuelos_antarticos']: p.program, en_tierra: p.on_ground ? 'sí' : undefined, altitud_ft: p.altitude_ft, speed_kt: p.speed_kts, source: p.source }, p.heading); }
      for (const f of found) {
        const p = f.properties, plane = p.kind === 'aircraft', layer = plane ? byId.get('aircraft')! : shipLayer, [lon, lat] = f.geometry.coordinates;
        if (plane) { plane_(lon, lat, String(p.id), p.callsign ?? p.registration, String(p.timestamp_utc), p, p.heading_deg); continue; }
        reported.push({ at: frame.forward(lon, lat), title: String(p.name ?? p.id), layer, props: p, follow: `v${p.id}`, photo: photoOf(shipLayer, { mmsi: p.id }), heading: Number(p.heading_deg ?? 0) * Math.PI / 180 + frame.turn(lon, lat) });
      }
      const mine = live.current.following?.slice(1); if (mine && newest.has(mine) && live.current.following!.startsWith('p')) { const q = newest.get(mine)!; track_(mine, ...q.from!, String(q.props.timestamp_utc)); }
      planes = [...newest.values()]; packed.until = 0;
    };
    special.wind = special.wind_arrows = async () => { await loadFrozenWind(); windField ??= frame.id === 'polar' ? planeField(sampleFrozenWind, 3_400_000, 50_000) : planeField(sampleFrozenWind, frame.half, 100_000, frame); return ''; };
    const sync = () => {
      for (const id of live.current.on) {
        const layer = byId.get(id); if (!layer || started.has(id)) continue;
        started.add(id); say(id, t('cargando…', 'loading…'));
        queue = queue.then(async () => {
          if (abort.signal.aborted || !shown(id)) { started.delete(id); say(id, ''); return; }
          try {
            if (special[id]) { say(id, await special[id]());}
            else {
              const data = await loadLayer(layer, abort.signal, frame); loaded.current.set(id, data);
              if (data.time) setTimes(s => ({ ...s, [id]: data.time! }));
              say(id, `${count(data.rows.length)} ${t(data.rows.length === 1 ? 'registro' : 'registros', data.rows.length === 1 ? 'record' : 'records')}`);
            }
          } catch { started.delete(id); say(id, t('no disponible ahora', 'unavailable now')); }
          if (!abort.signal.aborted) { cacheIce(); repaint(); }
        });
      }
      cacheIce(); repaint();
    };
    const cacheIce = () => {
      const l = active().filter(q => q.layer.id.startsWith('osi438')).pop();
      iceCells = l ? new Map(l.rows.map(r => [iceKey(r.x, r.y), Number(r.props.value)])) : null;
    };
    const view = (): Area => {
      // El borde de la pantalla, recortado al límite del dato (50° S).
      const ring: XY[] = [], edge = (px: number, py: number) => { let [x, y] = toWorld(px, py); const m = frame.half * .999, r = Math.hypot(x, y), k = frame.id === 'polar' && r > m ? m / r : 1; x = Math.max(-m, Math.min(m, x * k)); y = Math.max(-m, Math.min(m, y * k)); const [lon, lat] = frame.inverse(x, y); const back = ring[ring.length - 1]; ring.push([back ? lon + 360 * Math.round((back[0] - lon) / 360) : lon, lat]); };
      for (let i = 0; i < 24; i++) edge(w * i / 24, 0); for (let i = 0; i < 24; i++) edge(w, h * i / 24); for (let i = 0; i < 24; i++) edge(w - w * i / 24, h); for (let i = 0; i < 24; i++) edge(0, h - h * i / 24);
      return { id: 'vista', name: t('Vista actual', 'Current view'), ring };
    };
    const conditions = (area: Area): Condition[] => {
      const pts = area.ring.map(p => frame.forward(p[0], p[1])), x = area.id === 'vista' ? cx : pts.reduce((a, p) => a + p[0], 0) / pts.length, y = area.id === 'vista' ? cy : pts.reduce((a, p) => a + p[1], 0) / pts.length;
      const place = here(x, y), out: Condition[] = [{ name: 'Centro (WGS84)', value: `${place.lat.toFixed(3)}, ${place.lon.toFixed(3)}`, source: 'Centro de la zona' }, ...place.lines.map(([name, value, source]) => ({ name, value, source }))];
      if ((smoc || global) && !place.lines.some(l => /SMOC/.test(l[2]))) out.push({ name: 'Corriente', value: 'sin dato en el centro', source: 'SMOC: tierra, hielo o fuera de la rejilla' });
      if (!windField) out.push({ name: 'Viento', value: 'capa no cargada', source: 'Activa «Viento» para incluirlo' });
      const ice = active().filter(l => l.layer.id.startsWith('osi438') || l.layer.id === 'era5_sic').pop();
      if (ice) { let best = 60_000, row: Loaded['rows'][number] | null = null; for (const r of ice.rows) { const d = Math.hypot(r.x - x, r.y - y); if (d < best) { best = d; row = r; } } out.push({ name: 'Hielo marino', value: row ? `${showValue('', row.props.value)} %` : 'sin dato en el centro', source: `${ice.layer.source} · ${formatTime(ice.layer.time)}` }); }
      else out.push({ name: 'Hielo marino', value: 'capa no cargada', source: 'Activa una capa de hielo para incluirlo' });
      return out;
    };
    /** Imagen del mapa sin fotos de terceros: el navegador no deja exportar un lienzo que las contenga. */
    const capture = (area: Area) => {
      const photosOn = live.current.photos, { c, g } = make(), was = { cx, cy, scale, sharp }, zone = area.ring.map(p => frame.forward(p[0], p[1])), whole = area.id === 'vista';
      live.current.photos = false;
      if (!whole) {
        const xs = zone.map(p => p[0]), ys = zone.map(p => p[1]), [a, b, d, e] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        cx = (a + b) / 2; cy = (d + e) / 2; scale = Math.min(w / (b - a), h / (e - d)) * .92;
        if (elevation) { const size = 1 / scale, [x0, y0] = toWorld(0, 0); sharp = { canvas: paintRelief(frame, elevation, Math.ceil(w), Math.ceil(h), x0, y0, size), x0, y0, size }; }
      }
      still.c.width = still.c.width; top.width = top.width; // eslint-disable-line no-self-assign
      paintStill(); paintUnder(); drawBase(); c.width = w * dpr; c.height = h * dpr;
      g.drawImage(base, 0, 0); if (fluidView && !fluidView.lost && shown('currents')) { fluidView.draw(w, h, scale, cx, cy, 0, 1); g.drawImage(fluidRef.current!, 0, 0, c.width, c.height); } g.drawImage(over, 0, 0); if (whole) g.drawImage(water, 0, 0, c.width, c.height);
      tc.setTransform(dpr, 0, 0, dpr, 0, 0); tc.save(); placeFrozen(tc); tc.drawImage(still.c, 0, 0, w, h); tc.restore();
      heads = []; if (shown('migrations')) drawAnimals(); if (shown('satellites')) drawSatellites(); drawVessels(); g.drawImage(top, 0, 0);
      if (!whole) { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.beginPath(); zone.forEach(([x, y], i) => { if (i) g.lineTo(sx(x), sy(y)); else g.moveTo(sx(x), sy(y)); }); g.closePath(); g.lineWidth = 2; g.strokeStyle = '#fde047'; g.stroke(); }
      let out = ''; try { out = c.toDataURL('image/jpeg', .88); } catch { /* sin imagen: el reporte sale con sus tablas */ }
      ({ cx, cy, scale, sharp } = was); live.current.photos = photosOn; repaint(); return out;
    };
    const again = (ids: string[]) => { for (const id of ids) started.delete(id); sync(); };
    engine.current = { sync, again, photo: photoOf, view, conditions, capture, prepare: () => special.wind().then(() => {}).catch(() => {}), corners: () => measure,
      tracks: () => traffic().map(s => { const [lon, lat] = frame.inverse(...s.at); return { layer: s.layer, title: s.title, props: s.props, lon, lat }; }), zoom: f => zoomAt(f, [w / 2, h / 2]), clearMeasure: () => { measure = []; }, box: spaceBox,
      satellite: s => { if (s?.sensor.id !== space?.sensor.id) shots[0] = null; // al cambiar de día queda la imagen anterior hasta que llegue la nueva
        if (s?.sensor.id !== space?.sensor.id || s?.other !== space?.other) shots[1] = null; space = s; if (!s) shots = [null, null]; loadSpace(); drawBase(); },
      go: (x, y, z) => { cx = x; cy = y; if (z) scale = Math.max(scale, fit * z); moved(); }, live: () => void lookLive(true),
      ahead: date => { if (!space || !size_) return Promise.reject(new Error('sin vista')); const [b, pw, ph] = size_, s = space.sensor; return gate.load([s.id, date, pw, ph, ...b.map(Math.round)].join(), () => takeShot(s, date, b, pw, ph)).then(q => { if (!q.image) throw new Error('vacía'); }); },
      where: () => [...frame.inverse(cx, cy), scale / fit], put: (lon, lat, z) => { const p = frame.forward(lon, lat); if (!frame.has(...p)) return false; [cx, cy] = p; scale = Math.max(fit * .8, Math.min(fit * 60, fit * z)); moved(); return true; },
      target: id => { const s = chased(id) ?? (id[0] === 's' ? satellitesNow(id.slice(1))[0] : undefined); return s ? targetOf(s) : null; },
      targets: (lon, lat, km) => (shown('satellites') && placeSatellites(), [...traffic(), ...(shown('satellites') ? movers : [])].filter(s => s.follow).map(targetOf).concat(sites.current.filter(q => q.kind === 'base').map(q => targetOf(spotOf(q.key)!)))
        .filter(q => apart([lon, lat], [q.lon, q.lat]) <= km)),
      find: text => {
        const flat = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(), q = flat(text); let best: { at: XY; hit?: Hit; name: string; rank: number } | null = null;
        const offer = (name: string, at: XY, hit?: Hit) => { const n = flat(name), rank = n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 9; if (rank < (best?.rank ?? 9)) best = { at, hit, name, rank }; };
        for (const s of [...traffic(), ...movers]) offer(s.title, s.at, { layer: s.layer, title: s.title, props: s.props, follow: s.follow || undefined }); for (const [id, l] of loaded.current) if (['bases', 'airfields', 'names', 'cameras', 'file_points'].includes(id)) for (const r of l.rows) { const name = rowName(l.layer, r.props, live.current.english); offer(name, [r.x, r.y], { layer: l.layer, title: name, props: r.props, at: [r.lon, r.lat], photo: photoOf(l.layer, r.props) }); }
        for (const n of frame.names) offer(live.current.english ? n.en : n.es, n.at as XY); return best;
      },
      around: (lon, lat, km) => {
        const out: Contact[] = [], add = (key: string, at: XY, x: number, y: number, hit: Hit) => { const d = apart([lon, lat], at); if (d <= km) out.push({ key, km: d, bearing: toward([lon, lat], at), x, y, hit }); };
        for (const s of [...traffic(), ...(shown('satellites') ? movers : [])]) add(s.follow, frame.inverse(...s.at), ...s.at, { layer: s.layer, title: s.title, props: s.props, photo: s.photo, follow: s.follow || undefined });
        for (const id of ['bases', 'airfields', 'cameras', 'gfw_events', 'colombia', 'recent_media']) { const l = shown(id) && loaded.current.get(id); if (l) l.rows.forEach((r, i) => add(`${id}${i}`, [r.lon, r.lat], r.x, r.y, { layer: l.layer, title: rowName(l.layer, r.props, live.current.english), props: r.props, at: [r.lon, r.lat], photo: photoOf(l.layer, r.props), follow: siteKey(id, r.props) })); }
        if (!shown('bases')) for (const q of sites.current) if (q.kind === 'base') { const m = spotOf(q.key)!; add(q.key, [q.lon, q.lat], ...m.at, { layer: m.layer, title: m.title, props: m.props, at: [q.lon, q.lat], follow: q.key }); } // las instalaciones cuentan aunque su capa esté apagada
        return out.sort((a, b) => a.km - b.km);
      } };
    const observer = new ResizeObserver(resize); observer.observe(top); resize(); { const at = sent.current.at ?? useHub.getState().spot; if (at) engine.current.put(...at); sent.current.at = undefined; } sync();
    tick = requestAnimationFrame(draw);
    fetch(DATA + 'science/object_photos.json', { signal: abort.signal }).then(r => r.ok ? r.json() : null).then(d => { if (d && !abort.signal.aborted) { book = d; repaint(); } }).catch(() => {});
    const relief_ = Promise.all([import('../lib/world-polar-twin').then(m => m.loadIbcsoElevation()), frame.id === 'spilhaus' ? loadEtopo() : null]).then(([south, world_]) => !world_ ? south : (lon: number, lat: number) => {
      // IBCSO manda al sur; ETOPO sigue al norte. Se funden entre 52° y 50° S para que no haya escalón.
      const t = Math.max(0, Math.min(1, (lat + 52) / 2)), a = t < 1 ? south(lon, lat) : NaN;
      return t >= 1 || Number.isNaN(a) ? world_(lon, lat) : t > 0 ? a * (1 - t) + world_(lon, lat) * t : a;
    });
    // Las mismas rejillas, sin envolver, para el worker. Si algo falla, el relieve se pinta aquí.
    const grids_ = Promise.all([import('../lib/world-polar-twin').then(m => m.loadIbcsoGrid()), frame.id === 'spilhaus' ? loadEtopoGrid() : null, frame.id === 'spilhaus' ? loadSpilhausNav() : null])
      .then(([{ values, ...ib }, et, nav]): ReliefGrids => ({ ibcso: values, ib, ...(et ? { etopo: et.z, etW: et.w, etH: et.h } : {}), ...(nav ? { nav } : {}) }))
      .then(startWorker).catch(() => false);
    Promise.all([relief_, grids_]).then(([sample]) => {
      if (abort.signal.aborted) return;
      const size = frame.id === 'polar' ? 900 : 1500;
      elevation = sample; paintRelief_('world', { frame: frame.id, w: size, h: size, x0: -frame.half, y0: frame.half, step: 2 * frame.half / size }, canvas => { world = canvas; moved(); });
    }).catch(() => { if (!abort.signal.aborted) setFailed(true); });
    const vesselTimer = setInterval(() => { for (const id of ['vessels', 'aircraft']) if (shown(id)) special[id]().then(s => { say(id, s); tell(); }).catch(() => {}); }, 60_000);
    const liveTimer = setInterval(() => void lookLive(), 1000);
    // Lo demás que se publica en vivo se vuelve a pedir cada cinco minutos, sin recargar la página.
    const freshTimer = setInterval(() => { if (!document.hidden) again([...byId.values()].filter(l => l.live && !special[l.id] && shown(l.id)).map(l => l.id)); }, 5 * 60_000);
    const orbitTimer = setInterval(() => { orbits?.getActiveSatellitePositions().catch(() => {}); }, 25 * 60_000);
    return () => {
      abort.abort(); fluidView?.dispose(); cancelAnimationFrame(tick); clearTimeout(settle); clearTimeout(reliefTimer); reliefWorker?.terminate(); clearTimeout(refresh); clearTimeout(telling); clearInterval(vesselTimer); clearInterval(liveTimer); clearInterval(freshTimer); clearInterval(orbitTimer); observer.disconnect();
      top.removeEventListener('pointerdown', down); top.removeEventListener('pointermove', move); top.removeEventListener('pointerleave', hide);
      top.removeEventListener('pointerup', up); top.removeEventListener('pointercancel', up);
      top.removeEventListener('wheel', wheel); top.removeEventListener('keydown', key);
    };
  }, [english, catalog, frame]);

  const bring = async (f?: File) => { if (!f) return; try { const n = await openFile(f); setOn(s => [...s.filter(q => !q.startsWith('file_')), ...(n.points ? ['file_points'] : []), ...(n.lines ? ['file_lines'] : [])]); engine.current.again(['file_points', 'file_lines']); setMineNote(`${f.name}: ${n.points + n.lines} ${english ? 'items. It stays on this device.' : 'elementos. Se queda en este equipo.'}`); } catch (e) { setMineNote(e instanceof Error ? e.message : ''); } };
  const toggle = useCallback((ids: string[], value: boolean) => { if (value) for (const id of ids.slice(0, 3)) earn('capas', id); toggleLayers(ids, value); }, []);
  // Se congela lo que había al abrir: el reporte describe un instante, no un mapa que sigue moviéndose.
  const openReports = async () => { await engine.current.prepare(); if (catalog) setReports({ view: engine.current.view(), base: { crs: frame.crs, catalog, on, loaded: loaded.current, times, status, tracks: engine.current.tracks(), feeds: externalFeeds(catalog, tracks) } }); };
  // Lo que se abrió por enlace se quita de la dirección al cerrarlo, para que se pueda volver a pedir.
  const opened = useRef(false), busy = drawer || goals || gallery || hall || bridge !== null || cams !== null || satOpen || !!studio || !!reports;
  useEffect(() => { if (busy) opened.current = true; else if (opened.current && start) { opened.current = false; onStartClosed?.(); } }, [busy]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!catalog || !start) return;
    if (start === 'datos') setDrawer(true); else if (start === 'camaras') setCams(new URLSearchParams(location.search).get('canal') ?? ''); else if (start === 'obras') setGallery(true); else if (start === 'sala') setHall(true); else if (start === 'puente') setBridge(''); else if (start === 'ods') setGoals(true); else if (start === 'reportes') void openReports(); else if (start === 'satelital') setSatOpen(true);
    else { setOn(PRESETS[({ satelites: 'sky', batimetria: 'seabed', geofisica: 'geophysics', redes: 'social' } as const)[start]]!); onStartClosed?.(); }
  }, [catalog, start]); // eslint-disable-line react-hooks/exhaustive-deps
  const date = new Date(Date.UTC(2026, 0, 1 + day));
  const label = `${date.getUTCDate()} ${(english ? MONTHS_EN : MONTHS_ES)[date.getUTCMonth()]}`;
  return <section className="living-map" aria-label={english ? 'Living map of Antarctica' : 'Mapa vivo de la Antártida'}>
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}><filter id="lente-noche" colorInterpolationFilters="sRGB"><feColorMatrix type="matrix" values=".12 .22 .06 0 0  .5 .85 .3 0 .03  .14 .26 .1 0 0  0 0 0 1 0" /></filter>
      <filter id="lente-termica" colorInterpolationFilters="sRGB"><feColorMatrix type="matrix" values=".35 .55 .2 0 0  .35 .55 .2 0 0  .35 .55 .2 0 0  0 0 0 1 0" /><feComponentTransfer><feFuncR type="table" tableValues="0 .25 .62 .95 1 1" /><feFuncG type="table" tableValues="0 .02 .1 .38 .78 1" /><feFuncB type="table" tableValues=".14 .48 .5 .16 .1 .86" /></feComponentTransfer></filter></svg>
    <div className="living-lens" data-look={look || undefined}><canvas ref={relief} aria-hidden="true" /><canvas ref={fluidRef} aria-hidden="true" /><canvas ref={overRef} aria-hidden="true" /><canvas ref={flow} aria-hidden="true" />
    <canvas ref={marks} tabIndex={0} role="application" data-testid="living-map"
      aria-label={english ? 'Map. Drag to move, scroll to zoom, tap for details. Arrow keys, plus and minus also work.' : 'Mapa. Arrastra para mover, rueda para acercar, toca para ver detalles. También sirven las flechas, más y menos.'} /></div>
    {only && <button type="button" className="living-only" onClick={() => setQuery(q => { const n = new URLSearchParams(q); n.delete('especie'); return n; }, { replace: true })}><b>{ONLY[only]?.[english ? 1 : 0] ?? (english ? 'Tracked animals' : 'Animales con rastreador')}</b><span>{english ? 'Show all' : 'Ver todo'}</span></button>}
    <div ref={tip} className="living-tip" hidden aria-hidden="true" />
    {failed && <p role="alert" className="living-alert">{english ? 'Part of the map could not be loaded.' : 'No se pudo cargar una parte del mapa.'}</p>}
    <div className="one-ocean-hud living-hud">
      {catalog && <LivingPanel catalog={catalog} on={on} status={status} times={times} english={english} toggle={toggle}
        options={{ labels, photos, measuring, distance }} setLabels={setLabels} setPhotos={setPhotos} setMeasuring={setMeasuring}
        bring={f => void bring(f)} note={mineNote} preset={kind => setOn(layersOf(kind, catalog))}
        feed={feed} setFeed={setFeed} openReports={() => void openReports()} openData={() => setDrawer(true)} openStudio={() => setGallery(true)} openCameras={() => setCams('')} satellites={!!sat || satOpen} openSatellites={() => setSatOpen(true)} openGoals={() => setGoals(true)} heavy={HEAVY} />}
      <div className="ocean-glass ocean-clock">
        <div className="ocean-row">
          <button type="button" onClick={() => setPlaying(p => !p)} aria-label={playing ? (english ? 'Pause' : 'Pausar') : (english ? 'Play' : 'Reproducir')}>{playing ? 'Ⅱ' : '▶'}</button>
          <strong>{label}</strong><span>{english ? 'Day of the year · animals' : 'Día del año · animales'}</span>
        </div>
        <input type="range" min="0" max="364" value={day} aria-label={english ? 'Day of the year' : 'Día del año'} aria-valuetext={label}
          onChange={e => { clock.current = Number(e.target.value); setDay(clock.current); }} />
      </div>
    </div>
    <div className="living-zoom ocean-glass">
      <button type="button" onClick={() => engine.current.zoom(1.6)} aria-label={english ? 'Zoom in' : 'Acercar'}>+</button>
      <button type="button" onClick={() => engine.current.zoom(1 / 1.6)} aria-label={english ? 'Zoom out' : 'Alejar'}>−</button>
      <button type="button" aria-pressed={mirar} onClick={() => { setMirar(m => !m); setSatOpen(false); }} aria-label={english ? 'Look' : 'Mirar'} title={english ? 'Look' : 'Mirar'}><svg viewBox="-12 -12 24 24" width="22" height="22" aria-hidden="true"><path d="M-10 0Q0-11 10 0Q0 11-10 0Z" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /><circle r="3" fill="currentColor" /></svg></button>
      <button type="button" aria-pressed={!!sat} onClick={() => { setMirar(false); setSatOpen(o => !o); }} aria-label={english ? 'Satellites' : 'Satélites'} title={english ? 'Satellites' : 'Satélites'}><svg viewBox="-12 -12 24 24" width="22" height="22" aria-hidden="true"><path d="M-3-3H3V3H-3ZM-10-2H-3V2H-10ZM3-2H10V2H3ZM0 3V7M-4 10A6 6 0 0 1 4 10" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" /></svg></button>
    </div>
    {drawing && <div className="living-draw ocean-glass" role="status"><span>{english ? `Tap the corners of the area (${corners})` : `Toca las esquinas de la zona (${corners})`}</span>
      <button type="button" disabled={corners < 3} onClick={() => {
        // Longitudes continuas: una zona puede cruzar los 180°.
        const ring: XY[] = []; for (const [lon, lat] of engine.current.corners()) { const back = ring[ring.length - 1]; ring.push([back ? lon + 360 * Math.round((back[0] - lon) / 360) : lon, lat]); }
        setDrawn({ id: 'zona', name: english ? 'Drawn area' : 'Zona dibujada', ring }); setDrawing(false); engine.current.clearMeasure(); void openReports();
      }}>{english ? 'Use it' : 'Usar'}</button><button type="button" onClick={() => { setDrawing(false); engine.current.clearMeasure(); }}>{english ? 'Cancel' : 'Cancelar'}</button></div>}
    {reports && catalog && <Suspense fallback={null}><ReportCenter {...reports} drawn={drawn} english={english}
      conditionsAt={a => engine.current.conditions(a)} capture={a => engine.current.capture(a)} close={() => setReports(null)} activate={id => toggle([id], true)} draw={() => { setReports(null); setMeasuring(false); setPicked(null); setCorners(0); engine.current.clearMeasure(); setDrawing(true); }} /></Suspense>}
    {mirar && !picked && !satOpen && <LivingView english={english} look={look} setLook={setLook} boxes={boxes} setBoxes={setBoxes} sky={sky} close={() => setMirar(false)} home={() => { setFollowing(null); setLook(''); setBoxes(false); setOn(PRESETS.balanced!); engine.current.put(...home_(frame)); }}
      share={() => { const u = new URL(location.href); u.hash = ''; writeShare(u.searchParams, { at: engine.current.where(), layers: on, look, boxes, follow: following && !following.startsWith('a') ? following : '' }); return u.toString(); }}
      find={text => { const at = readPlace(text), hit = at ? null : engine.current.find(text); if (at) { setFollowing(null); return engine.current.put(at[0], at[1], Math.max(6, engine.current.where()[2])) ? '' : english ? 'That is outside the polar map. Try “One ocean”.' : 'Eso queda fuera del mapa polar. Prueba en «Un océano».'; } const site = at || !places.length ? null : findStation(places, text); if (site) { setFollowing(null); if (!engine.current.put(site.lon, site.lat, Math.max(9, engine.current.where()[2]))) return english ? 'That is outside this map.' : 'Eso queda fuera de este mapa.'; const layer = catalog?.layers.find(l => l.id === (site.kind === 'pista' ? 'airfields' : site.kind === 'base' ? 'bases' : 'visited')) ?? catalog?.layers.find(l => l.id === 'bases'); if (layer) setPicked({ lon: site.lon, lat: site.lat, lines: [], hits: [{ layer, title: site.name, props: site.props, at: [site.lon, site.lat], follow: site.kind === 'sitio' ? undefined : site.key }] }); return site.name; }
        if (!hit) return english ? 'Not found on this map.' : 'No está en este mapa.'; setFollowing(null); engine.current.go(hit.at[0], hit.at[1], 7); if (hit.hit) { const [lon, lat] = frame.inverse(...hit.at); setPicked({ lon, lat, lines: [], hits: [hit.hit] }); } return hit.name; }} />}
    {close_ && <Suspense fallback={null}><TrackView first={close_.target} mode={close_.mode} english={english} look={look} boxes={boxes} contacts={(lon, lat, km) => engine.current.targets(lon, lat, km)} change={q => track.current(q.key)} close={() => setClose(null)}
      share={(key, mode, l, b) => { const u = new URL(location.href); u.hash = ''; writeShare(u.searchParams, { at: engine.current.where(), layers: on, look: l, boxes: b, follow: key, camera: mode }); return u.toString(); }} /></Suspense>}
    {satOpen && <Suspense fallback={null}><LivingSatellite english={english} polar={frame.id === 'polar'} spec={sat} state={satState} set={setSat} view={() => engine.current.box()} ahead={d => engine.current.ahead(d)} close={() => setSatOpen(false)} /></Suspense>}
    {!satOpen && sat && <button type="button" className="sat-chip" onClick={() => setSatOpen(true)}>{sat.date ? [sat.date, sat.other].filter(Boolean).join(' | ') : english ? 'Satellite' : 'Satélite'}</button>}
    {feed && !picked && !satOpen && <LivingFeed items={items} bases={loaded.current.get('bases')?.rows.map(r => r.props) ?? []} base={baseFilter} traffic={trafficFilter} status={tracks} english={english} setBase={setBaseFilter} setTraffic={setTrafficFilter} close={() => setFeed(false)}
      choose={i => { engine.current.go(i.x, i.y, 6); const [lon, lat] = frame.inverse(i.x, i.y); setPicked({ lon, lat, lines: [], hits: [i.hit] }); }} />}
    {studio && <div className="living-studio" role="dialog" aria-modal="true" aria-label={english ? '4D art' : 'Obras 4D'} onKeyDown={e => { if (e.key === 'Escape') setStudio(''); }}>
      <button type="button" autoFocus onClick={() => setStudio('')}>{hall ? (english ? 'Back to the hall' : 'Volver a la sala') : gallery ? (english ? 'Back to the gallery' : 'Volver a la galería') : english ? 'Back to the map' : 'Volver al mapa'}</button>
      <iframe title={english ? '4D art' : 'Obras 4D'} src={`${import.meta.env.BASE_URL}studio/index.html?${studio}`} /></div>}
    {picked && <LivingCard picked={picked} openStudio={id => setStudio(`expedition=${encodeURIComponent(id)}&palette=noche&t=0.7`)} openCamera={setCams} openBridge={setBridge} canTrack={id => !!id && !id.startsWith('a')} openTrack={id => track.current(id)} camera={(lon, lat) => nearestCam(places, lon, lat)} around={(lon, lat, km) => engine.current.around(lon, lat, km)} choose={c => { engine.current.go(c.x, c.y, 6); const [lon, lat] = frame.inverse(c.x, c.y); setPicked({ lon, lat, lines: [], hits: [c.hit] }); }} openSea={onSea && (() => onSea(picked.lon, picked.lat, true))} english={english} following={following} times={times} close={() => setPicked(null)}
      follow={id => { setFollowing(id); if (id) engine.current.zoom(1.8); }} />}
    {bridge !== null && <Suspense fallback={null}><BridgeView first={bridge || undefined} english={english} close={() => setBridge(null)} /></Suspense>}
    {hall && <Suspense fallback={null}><GalleryHall english={english} open={act => { if (act.startsWith('cuadro:')) { setPainting(act.slice(7)); setGallery(true); } else setStudio(act); }} close={() => setHall(false)} /></Suspense>}
    {gallery && !studio && <Suspense fallback={null}><LivingGallery key={painting} first={painting} english={english} open={setStudio} hall={() => { setGallery(false); setPainting(''); setHall(true); }} close={() => { setGallery(false); setPainting(''); }} /></Suspense>}
    {goals && catalog && <Suspense fallback={null}><LivingGoals catalog={catalog} on={on} english={english} close={() => setGoals(false)} apply={ids => { setOn(ids); setGoals(false); }} /></Suspense>}
    {cams !== null && <Suspense fallback={null}><LivingCameras first={cams || undefined} english={english} close={() => setCams(null)}
      show={(lon, lat) => { setCams(null); toggle(['cameras'], true); engine.current.go(...frame.forward(lon, lat), 7); }} /></Suspense>}
    {drawer && catalog && <Suspense fallback={null}><LivingData catalog={catalog} loaded={loaded.current} on={on} times={times} english={english} close={() => setDrawer(false)} activate={id => toggle([id], true)}
      show={(hit, x, y) => { setDrawer(false); toggle([hit.layer.id], true); engine.current.go(x, y, 9); const [lon, lat] = frame.inverse(x, y); setPicked({ lon, lat, lines: [], hits: [{ ...hit, photo: engine.current.photo(hit.layer, hit.props) }] }); }} /></Suspense>}
  </section>;
}
