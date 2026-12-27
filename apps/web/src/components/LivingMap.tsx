// SPDX-License-Identifier: AGPL-3.0-or-later
// «Ojo Polar»: un solo mapa polar (EPSG:3031) donde se mueven a la vez corrientes, viento,
// migraciones, satélites y barcos sobre el relieve IBCSO, con las fotos y la cobertura de radar.
// El movimiento de los animales es el de mapped.earth reimplementado en fluid-migration-engine.ts.
// Cada capa dice su fuente y su fecha: no todas son del mismo momento. Sin dato no se dibuja.
import { useEffect, useRef, useState } from 'react';
import './one-ocean.css';
import { loadPolarSmoc, samplePolarSmoc, toPolar, fromPolar, type PolarSmoc } from '../lib/polar-smoc-field';
import { loadFrozenWind, sampleFrozenWind } from '../lib/olea-frozen-gfs-preview';
import {
  advanceAnnualClock, buildFluidCorridor, streakAlpha, streakAt, streakTailDays, MAPPED_EARTH_STREAK,
  type FluidCorridor, type MultispeciesDoc,
} from '../lib/fluid-migration-engine';

type LayerId = 'currents' | 'wind' | 'migrations' | 'satellites' | 'vessels' | 'photos' | 'radar' | 'stations';
interface Layer { id: LayerId; es: string; en: string; color: string; srcEs: string; srcEn: string; on: boolean }
const LAYERS: Layer[] = [
  { id: 'currents', es: 'Corrientes', en: 'Currents', color: '#5ad8e6', srcEs: 'Modelo MeteoFrance SMOC', srcEn: 'MeteoFrance SMOC model', on: true },
  { id: 'wind', es: 'Viento', en: 'Wind', color: '#c4b5fd', srcEs: 'NOAA GFS archivado, 18 dic 2026', srcEn: 'Archived NOAA GFS, 18 Dec 2026', on: false },
  { id: 'migrations', es: 'Migraciones', en: 'Migrations', color: '#fb7185', srcEs: 'RAATD, 17 especies; varios años en un solo ciclo', srcEn: 'RAATD, 17 species; several years in one cycle', on: true },
  { id: 'satellites', es: 'Satélites', en: 'Satellites', color: '#facc15', srcEs: 'Órbita calculada (SGP4), ahora', srcEn: 'Computed orbit (SGP4), now', on: true },
  { id: 'vessels', es: 'Barcos', en: 'Vessels', color: '#ffffff', srcEs: 'AIS abierto, últimos 15 min', srcEn: 'Open AIS, last 15 min', on: true },
  { id: 'photos', es: 'Fotos de personas', en: 'People’s photos', color: '#ff7ad9', srcEs: 'iNaturalist y Wikimedia Commons', srcEn: 'iNaturalist and Wikimedia Commons', on: true },
  { id: 'radar', es: 'Sin paso de radar', en: 'No radar pass', color: '#ef4444', srcEs: 'Sentinel-1, Península, verano 2023-24', srcEn: 'Sentinel-1, Peninsula, 2023-24 summer', on: false },
  { id: 'stations', es: 'Bases e instalaciones', en: 'Stations', color: '#fdba74', srcEs: 'Catálogo COMNAP', srcEn: 'COMNAP catalogue', on: false },
];

type XY = [number, number];
interface Spot { layer: LayerId; at: XY; title: string; lines: string[]; url?: string; image?: string; follow?: string; horizonKm?: number; heading?: number }
interface Card { title: string; lines: string[]; url?: string; image?: string; follow?: string }
interface Feature { geometry: { type: string; coordinates: number[] & number[][] & number[][][] }; properties: Record<string, unknown> }

const WORLD = toPolar(0, -50)[1];
const SEA = [[-7000, 3, 14, 34], [-4000, 7, 34, 66], [-1500, 14, 58, 96], [-300, 30, 92, 126], [0, 44, 112, 142]];
const ICE = [[0, 158, 184, 202], [800, 186, 206, 220], [2500, 214, 228, 238], [4200, 236, 244, 250]];
const FLOW = ['#2f8fb0', '#4fbfd4', '#8fe3e6', '#d6f8f2', '#ffffff'];
const GUST = ['#6d5bb0', '#9482dc', '#b9abf5', '#ddd6fe', '#ffffff'];
const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const BASE = import.meta.env.BASE_URL + 'data/science/';

function ramp(table: number[][], z: number, out: number[]) {
  let i = 1;
  while (i < table.length - 1 && z > table[i][0]) i++;
  const a = table[i - 1], b = table[i], t = Math.max(0, Math.min(1, (z - a[0]) / (b[0] - a[0])));
  for (let k = 0; k < 3; k++) out[k] = a[k + 1] + (b[k + 1] - a[k + 1]) * t;
}

/** Relieve sombreado para un rectángulo del plano polar (x0,y0 = esquina noroeste, en metros). */
function paintRelief(elevation: (lon: number, lat: number) => number, w: number, h: number, x0: number, y0: number, step: number) {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const image = ctx.createImageData(w, h), z = new Float32Array(w * h).fill(NaN), rgb = [0, 0, 0];
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = x0 + i * step, y = y0 - j * step;
    if (Math.hypot(x, y) > WORLD) continue;
    const [lon, lat] = fromPolar(x, y);
    z[j * w + i] = elevation(lon, lat);
  }
  // La pendiente se mide a lo largo de una celda de IBCSO (~5 km): más fino solo se ven escalones.
  const reach = Math.max(1, Math.ceil(5000 / step));
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const k = j * w + i, here = z[k];
    if (Number.isNaN(here)) continue;
    const east = z[j * w + Math.min(w - 1, i + reach)], south = z[Math.min(h - 1, j + reach) * w + i];
    const slope = ((Number.isNaN(east) ? 0 : here - east) + (Number.isNaN(south) ? 0 : here - south)) / (step * reach);
    const light = Math.max(0.6, Math.min(1.4, 1 - slope * 9));
    ramp(here >= 0 ? ICE : SEA, here, rgb);
    for (let c = 0; c < 3; c++) image.data[k * 4 + c] = rgb[c] * light;
    image.data[k * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

export default function LivingMap({ english }: { english: boolean }) {
  const relief = useRef<HTMLCanvasElement>(null), flow = useRef<HTMLCanvasElement>(null), marks = useRef<HTMLCanvasElement>(null);
  const [on, setOn] = useState<Record<LayerId, boolean>>(() => Object.fromEntries(LAYERS.map(l => [l.id, l.on])) as Record<LayerId, boolean>);
  const [status, setStatus] = useState<Partial<Record<LayerId, string>>>({});
  const [playing, setPlaying] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const [day, setDay] = useState(() => Math.floor((Date.now() - Date.UTC(new Date().getUTCFullYear(), 0, 1)) / 86_400_000) % 365);
  const [card, setCard] = useState<Card | null>(null);
  const [failed, setFailed] = useState(false);
  const live = useRef({ on, playing, english });
  live.current = { on, playing, english };
  const [following, setFollowing] = useState<string | null>(null);
  const target = useRef<string | null>(null);
  target.current = following;
  const clock = useRef(day), redraw = useRef(() => {});
  const zoomBy = useRef((_factor: number) => {});

  useEffect(() => { redraw.current(); }, [on]);

  useEffect(() => {
    const t = (es: string, en: string) => (live.current.english ? en : es);
    const say = (id: LayerId, text: string) => { if (!abort.signal.aborted) setStatus(s => ({ ...s, [id]: text })); };
    const abort = new AbortController();
    const base = relief.current!, water = flow.current!, top = marks.current!;
    const bc = base.getContext('2d')!, wc = water.getContext('2d')!, tc = top.getContext('2d')!;
    const stillCanvas = document.createElement('canvas'), sc = stillCanvas.getContext('2d')!;
    let w = 1, h = 1, dpr = 1, cx = 0, cy = 0, scale = 1, fit = 1;
    let elevation: ((lon: number, lat: number) => number) | null = null;
    let world: HTMLCanvasElement | null = null;
    let sharp: { canvas: HTMLCanvasElement; x0: number; y0: number; size: number } | null = null;
    let settle: ReturnType<typeof setTimeout> | undefined, frame = 0, last = performance.now(), shownDay = -1;
    let currents: PolarSmoc | null = null, windReady = false;
    let corridors: FluidCorridor[] = [];
    let species: MultispeciesDoc['species'] | null = null;
    const spots: Partial<Record<LayerId, Spot[]>> = {};
    let radar: XY[][] = [], archive: XY[][] = [];
    let orbits: typeof import('../lib/observatory-orbits') | null = null;
    let heads: { at: XY; corridor: FluidCorridor }[] = [];

    const sx = (x: number) => (x - cx) * scale + w / 2, sy = (y: number) => h / 2 - (y - cy) * scale;
    const toWorld = (px: number, py: number): XY => [cx + (px - w / 2) / scale, cy - (py - h / 2) / scale];

    const drawBase = () => {
      bc.setTransform(dpr, 0, 0, dpr, 0, 0);
      bc.fillStyle = '#02070f'; bc.fillRect(0, 0, w, h);
      if (world) bc.drawImage(world, sx(-WORLD), sy(WORLD), 2 * WORLD * scale, 2 * WORLD * scale);
      if (sharp) bc.drawImage(sharp.canvas, sx(sharp.x0), sy(sharp.y0), sharp.canvas.width * sharp.size * scale, sharp.canvas.height * sharp.size * scale);
      bc.strokeStyle = 'rgba(210,235,250,.13)'; bc.lineWidth = 1; bc.fillStyle = 'rgba(210,235,250,.5)'; bc.font = '10px system-ui';
      for (const lat of [-60, -70, -80]) {
        const r = toPolar(0, lat)[1] * scale;
        bc.beginPath(); bc.arc(sx(0), sy(0), r, 0, 2 * Math.PI); bc.stroke();
        bc.fillText(`${-lat}° S`, sx(0) + 4, sy(0) - r - 3);
      }
      for (let lon = 0; lon < 360; lon += 30) {
        const a = toPolar(lon, -85), b = toPolar(lon, -50);
        bc.beginPath(); bc.moveTo(sx(a[0]), sy(a[1])); bc.lineTo(sx(b[0]), sy(b[1])); bc.stroke();
      }
    };

    // Lo que no se mueve se dibuja una vez por encuadre.
    const drawStill = () => {
      sc.setTransform(dpr, 0, 0, dpr, 0, 0); sc.clearRect(0, 0, w, h);
      if (live.current.on.radar) {
        sc.fillStyle = 'rgba(239,68,68,.34)'; sc.beginPath();
        for (const ring of radar) { ring.forEach(([x, y], i) => (i ? sc.lineTo(sx(x), sy(y)) : sc.moveTo(sx(x), sy(y)))); sc.closePath(); }
        sc.fill();
      }
      const zoom = scale / fit;
      for (const id of ['stations', 'photos'] as const) {
        if (!live.current.on[id]) continue;
        const r = Math.min(5, (id === 'photos' ? 1.3 : 2.2) + Math.log2(Math.max(1, zoom)) * 0.8);
        sc.fillStyle = LAYERS.find(l => l.id === id)!.color; sc.globalAlpha = 0.85; sc.beginPath();
        for (const { at } of spots[id] ?? []) {
          const x = sx(at[0]), y = sy(at[1]);
          if (x < -9 || y < -9 || x > w + 9 || y > h + 9) continue;
          sc.moveTo(x + r, y); sc.arc(x, y, r, 0, 2 * Math.PI);
        }
        sc.fill(); sc.globalAlpha = 1;
      }
    };

    const moved = () => {
      const limit = WORLD * 0.95;
      cx = Math.max(-limit, Math.min(limit, cx)); cy = Math.max(-limit, Math.min(limit, cy));
      wc.clearRect(0, 0, w, h); drawBase(); drawStill();
      clearTimeout(settle);
      settle = setTimeout(() => {
        if (!elevation || abort.signal.aborted) return;
        const size = 1 / scale / Math.min(dpr, 1.5), [x0, y0] = toWorld(0, 0);
        sharp = { canvas: paintRelief(elevation, Math.ceil(w / scale / size), Math.ceil(h / scale / size), x0, y0, size), x0, y0, size };
        drawBase();
      }, 260);
    };
    redraw.current = () => { wc.clearRect(0, 0, w, h); drawStill(); };

    const resize = () => {
      const box = top.getBoundingClientRect(), first = w === 1;
      const zoom = scale / fit;
      w = Math.max(2, box.width); h = Math.max(2, box.height); dpr = Math.min(2, window.devicePixelRatio || 1);
      for (const c of [base, top, stillCanvas]) { c.width = w * dpr; c.height = h * dpr; }
      water.width = w; water.height = h;
      fit = Math.min(w, h) / (2 * WORLD) * (w < 768 ? 1 : 0.94);
      scale = first ? fit : fit * zoom;
      if (first) cy = -Math.min(45, h * 0.05) / scale; // deja libre la barra de abajo
      sharp = null; moved();
    };

    // --- Partículas: agua y viento comparten el mismo integrador ---
    type Particle = { x: number; y: number; age: number; wind: boolean };
    const particles: Particle[] = [];
    const sampleFlow = (wind: boolean, x: number, y: number): [number, number, number] | null => {
      const [lon, lat] = fromPolar(x, y);
      const s = wind ? (windReady ? sampleFrozenWind(lon, lat) : null) : currents && samplePolarSmoc(currents, lon, lat);
      if (!s) return null;
      const a = lon * Math.PI / 180, c = Math.cos(a), n = Math.sin(a);
      return [s.u * c + s.v * n, -s.u * n + s.v * c, Math.hypot(s.u, s.v)];
    };
    const spawn = (p: Particle) => {
      const r = WORLD * Math.sqrt(Math.random()), a = Math.random() * 2 * Math.PI;
      const inView = scale / fit > 1.6;
      [p.x, p.y] = inView ? toWorld(Math.random() * w, Math.random() * h) : [r * Math.sin(a), r * Math.cos(a)];
      p.age = Math.random() * 40;
    };
    const drawFlow = (dt: number) => {
      const both = live.current.on.currents && live.current.on.wind;
      const target = !live.current.on.currents && !live.current.on.wind ? 0 : w < 768 ? 1500 : 4200;
      while (particles.length < target) { const p = { x: 0, y: 0, age: 0, wind: false }; spawn(p); particles.push(p); }
      particles.length = Math.min(particles.length, target);
      wc.globalCompositeOperation = 'destination-out'; wc.fillStyle = `rgba(0,0,0,${1 - 0.945 ** dt})`; wc.fillRect(0, 0, w, h);
      wc.globalCompositeOperation = 'source-over';
      const paths = new Map<string, Path2D>();
      particles.forEach((p, i) => {
        p.wind = both ? i % 3 === 0 : live.current.on.wind;
        const v = sampleFlow(p.wind, p.x, p.y);
        p.age += dt;
        if (!v || p.age > 130) { spawn(p); return; }
        // Acelerado para que se vea: 1 m/s de agua = 3 px por fotograma; el viento, 25 veces menos.
        const k = (p.wind ? 0.12 : 3) * dt / scale, x = p.x + v[0] * k, y = p.y + v[1] * k;
        const color = (p.wind ? GUST : FLOW)[Math.min(4, Math.floor(p.wind ? v[2] / 5 : v[2] / 0.18))];
        let path = paths.get(color);
        if (!path) paths.set(color, path = new Path2D());
        path.moveTo(sx(p.x), sy(p.y)); path.lineTo(sx(x), sy(y));
        p.x = x; p.y = y;
      });
      wc.lineWidth = 1.15; wc.globalAlpha = 0.8;
      for (const [color, path] of paths) { wc.strokeStyle = color; wc.stroke(path); }
      wc.globalAlpha = 1;
    };

    const drawAnimals = () => {
      heads = [];
      const tails = new Map<string, Path2D[]>(), dots = new Map<string, Path2D>();
      const length = streakTailDays(8);
      for (const corridor of corridors) {
        const streak = streakAt(corridor, clock.current, length);
        if (!streak || Math.hypot(...streak.head) > WORLD) continue;
        const x = sx(streak.head[0]), y = sy(streak.head[1]);
        if (x < -20 || y < -20 || x > w + 20 || y > h + 20) continue;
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
    };

    const drawSatellites = () => {
      const now = orbits?.reckonedSatellitePositions();
      spots.satellites = (now?.features ?? []).filter(f => f.geometry.coordinates[1] < -50).map(f => {
        const p = f.properties!;
        return { layer: 'satellites', at: toPolar(f.geometry.coordinates[0], f.geometry.coordinates[1]), title: String(p.name),
          follow: `s${p.norad_id}`,
          horizonKm: 6371 * Math.acos(6371 / (6371 + Number(p.altitude_km))), lines: [`${p.altitude_km} km ${t('de altura', 'altitude')} · ${p.velocity_kms} km/s`, t('Posición calculada, no medida', 'Computed position, not measured'), String(p.source)] };
      });
      tc.strokeStyle = 'rgba(250,204,21,.22)'; tc.lineWidth = 1; tc.beginPath();
      for (const line of archive) line.forEach(([x, y], i) => (i ? tc.lineTo(sx(x), sy(y)) : tc.moveTo(sx(x), sy(y))));
      tc.stroke();
      tc.font = '600 11px system-ui'; tc.lineJoin = 'round'; tc.fillStyle = '#facc15';
      for (const s of spots.satellites) {
        const x = sx(s.at[0]), y = sy(s.at[1]);
        if (s.follow === target.current) {
          // Círculo desde el que el satélite está sobre el horizonte. Es geometría, no lo que su sensor captura.
          const [lon, lat] = fromPolar(...s.at), r = s.horizonKm! / 6371, a = lat * Math.PI / 180;
          tc.beginPath();
          for (let k = 0; k <= 72; k++) {
            const b = k * Math.PI / 36, f = Math.asin(Math.sin(a) * Math.cos(r) + Math.cos(a) * Math.sin(r) * Math.cos(b));
            const o = lon * Math.PI / 180 + Math.atan2(Math.sin(b) * Math.sin(r) * Math.cos(a), Math.cos(r) - Math.sin(a) * Math.sin(f));
            const q = toPolar(o * 180 / Math.PI, f * 180 / Math.PI);
            if (k) tc.lineTo(sx(q[0]), sy(q[1])); else tc.moveTo(sx(q[0]), sy(q[1]));
          }
          tc.fillStyle = 'rgba(250,204,21,.07)'; tc.fill(); tc.strokeStyle = 'rgba(250,204,21,.7)'; tc.stroke(); tc.fillStyle = '#facc15';
        }
        tc.fillRect(x - 2.5, y - 2.5, 5, 5); tc.strokeStyle = 'rgba(2,7,15,.85)'; tc.lineWidth = 3; tc.strokeText(s.title, x + 7, y + 3); tc.fillText(s.title, x + 7, y + 3);
      }
    };

    const drawVessels = () => {
      tc.fillStyle = '#fff'; tc.strokeStyle = '#02070f'; tc.lineWidth = 1;
      for (const s of spots.vessels ?? []) {
        tc.save(); tc.translate(sx(s.at[0]), sy(s.at[1])); tc.rotate(s.heading ?? 0);
        tc.beginPath(); tc.moveTo(0, -6); tc.lineTo(4, 5); tc.lineTo(-4, 5); tc.closePath(); tc.fill(); tc.stroke(); tc.restore();
      }
    };

    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      const ms = Math.min(100, now - last); last = now;
      if (document.hidden) return;
      const { on: shown, playing: run } = live.current;
      if (run) { clock.current = advanceAnnualClock(clock.current, ms, 4); drawFlow(ms / 16.7); }
      if (Math.floor(clock.current) !== shownDay) setDay(shownDay = Math.floor(clock.current));
      tc.setTransform(1, 0, 0, 1, 0, 0); tc.clearRect(0, 0, top.width, top.height); tc.drawImage(stillCanvas, 0, 0);
      tc.setTransform(dpr, 0, 0, dpr, 0, 0);
      heads = [];
      if (shown.migrations) drawAnimals();
      if (shown.satellites) drawSatellites();
      if (shown.vessels) drawVessels();
      if (target.current) {
        const at = spots.satellites?.find(s => s.follow === target.current)?.at ?? heads.find(d => `a${d.corridor.id}` === target.current)?.at;
        if (!at) setFollowing(null); // salió de la zona o terminó su recorrido
        else if (Math.hypot(at[0] - cx, at[1] - cy) * scale > 1) { cx = at[0]; cy = at[1]; sharp = null; drawBase(); drawStill(); }
      }
    };

    // --- Interacción ---
    const pointers = new Map<number, XY>();
    let travelled = 0, pinch = 0;
    const local = (e: { clientX: number; clientY: number }): XY => { const b = top.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    const zoomAt = (factor: number, [px, py]: XY) => {
      const [wx, wy] = toWorld(px, py);
      scale = Math.max(fit * 0.8, Math.min(fit * 30, scale * factor));
      cx = wx - (px - w / 2) / scale; cy = wy + (py - h / 2) / scale; moved();
    };
    zoomBy.current = factor => zoomAt(factor, [w / 2, h / 2]);
    const down = (e: PointerEvent) => { top.setPointerCapture(e.pointerId); pointers.set(e.pointerId, local(e)); if (pointers.size === 1) travelled = 0; pinch = 0; };
    const move = (e: PointerEvent) => {
      const before = pointers.get(e.pointerId);
      if (!before) return;
      const at = local(e); pointers.set(e.pointerId, at);
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()], gap = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) zoomAt(gap / pinch, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
        pinch = gap; travelled = 99; return;
      }
      if (travelled > 5) setFollowing(null);
      travelled += Math.hypot(at[0] - before[0], at[1] - before[1]);
      cx -= (at[0] - before[0]) / scale; cy += (at[1] - before[1]) / scale; moved();
    };
    const up = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId) || travelled > 5 || e.type === 'pointercancel') return;
      pick(local(e));
    };
    const pick = ([px, py]: XY) => {
      let best = 13, found: Card | null = null;
      const near = (at: XY, make: () => Card) => { const d = Math.hypot(sx(at[0]) - px, sy(at[1]) - py); if (d < best) { best = d; found = make(); } };
      for (const l of LAYERS) if (live.current.on[l.id]) for (const s of spots[l.id] ?? []) near(s.at, () => s);
      for (const { at, corridor } of heads) near(at, () => {
        const sp = species?.[corridor.speciesCode] as Record<string, string> | undefined;
        return { follow: `a${corridor.id}`, title: (live.current.english ? sp?.common_en : sp?.common_es) ?? corridor.speciesCommonEs,
          lines: [sp?.scientific ?? '', t('Recorrido real de un animal con transmisor', 'Real track of one tagged animal'), `RAATD · ${corridor.id}`] };
      });
      if (!found) {
        const [x, y] = toWorld(px, py);
        if (Math.hypot(x, y) > WORLD) { setCard(null); return; }
        const [lon, lat] = fromPolar(x, y), z = elevation?.(lon, lat), c = currents && samplePolarSmoc(currents, lon, lat);
        const n = (v: number, d: number) => v.toLocaleString(live.current.english ? 'en' : 'es-CO', { maximumFractionDigits: d });
        found = { title: `${n(-lat, 2)}° S, ${n(Math.abs(lon), 2)}° ${lon < 0 ? t('O', 'W') : 'E'}`, lines: [
          z === undefined ? '' : z < 0 ? `${t('Fondo marino', 'Seabed')}: ${n(-z, 0)} m` : `${t('Superficie', 'Surface')}: ${n(z, 0)} m`,
          c ? `${t('Corriente', 'Current')}: ${n(c.speed, 2)} m/s ${t('hacia', 'toward')} ${n((Math.atan2(c.u, c.v) * 180 / Math.PI + 360) % 360, 0)}°` : t('Sin dato de corriente aquí', 'No current data here'),
          'IBCSO v2 · MeteoFrance SMOC'] };
      }
      setCard(found);
    };
    const wheel = (e: WheelEvent) => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0016), local(e)); };
    const key = (e: KeyboardEvent) => {
      const step = 60 / scale, go: Record<string, () => void> = {
        ArrowLeft: () => { cx -= step; }, ArrowRight: () => { cx += step; }, ArrowUp: () => { cy += step; }, ArrowDown: () => { cy -= step; } };
      if (e.key === '+' || e.key === '=') zoomBy.current(1.4);
      else if (e.key === '-') zoomBy.current(1 / 1.4);
      else if (e.key === 'Enter') pick([w / 2, h / 2]);
      else if (go[e.key]) { go[e.key](); moved(); } else return;
      e.preventDefault();
    };
    top.addEventListener('pointerdown', down); top.addEventListener('pointermove', move);
    top.addEventListener('pointerup', up); top.addEventListener('pointercancel', up);
    top.addEventListener('wheel', wheel, { passive: false }); top.addEventListener('keydown', key);
    const observer = new ResizeObserver(resize); observer.observe(top); resize();
    frame = requestAnimationFrame(draw);

    // --- Datos: cada fuente carga por su cuenta y, si falla, lo dice en su fila ---
    const json = (name: string) => fetch(BASE + name, { signal: abort.signal }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
    const load = (id: LayerId, job: () => Promise<string>) => { job().then(text => { say(id, text); if (!abort.signal.aborted) drawStill(); }).catch(() => say(id, t('no disponible ahora', 'unavailable now'))); };
    const count = (n: number) => n.toLocaleString(live.current.english ? 'en' : 'es-CO');

    import('../lib/world-polar-twin').then(m => m.loadIbcsoElevation()).then(sample => {
      if (abort.signal.aborted) return;
      elevation = sample; world = paintRelief(sample, 900, 900, -WORLD, WORLD, 2 * WORLD / 900); moved();
    }).catch(() => { if (!abort.signal.aborted) setFailed(true); });
    load('currents', async () => { currents = await loadPolarSmoc(); return currents.valid_time_utc.slice(0, 16).replace('T', ' ') + ' UTC'; });
    load('wind', async () => { await loadFrozenWind(); windReady = true; return ''; });
    load('migrations', async () => {
      const doc = await json('multispecies_migrations.json') as MultispeciesDoc;
      species = doc.species; corridors = doc.individuals.map(i => buildFluidCorridor(i, toPolar, 4));
      return t(`${count(corridors.length)} animales`, `${count(corridors.length)} animals`);
    });
    load('photos', async () => {
      const { features } = await json('people_photos.geojson') as { features: Feature[] };
      spots.photos = features.map(({ geometry, properties: p }) => ({ layer: 'photos', at: toPolar(geometry.coordinates[0], geometry.coordinates[1]),
        title: String(p.title), url: String(p.source_url), image: p.thumb_url ? String(p.thumb_url) : undefined,
        lines: [`© ${p.author} · ${p.license}`, [p.date, p.origin].filter(Boolean).join(' · '), p.approx ? t('Ubicación aproximada (10 km)', 'Approximate location (10 km)') : ''] }));
      return t(`${count(features.length)} fotos`, `${count(features.length)} photos`);
    });
    load('radar', async () => {
      const doc = await json('radar_coverage_peninsula.geojson') as { features: Feature[]; metadata: { cells: number; cells_never_covered: number } };
      radar = doc.features.filter(f => f.properties.weeks === 0).map(f => {
        const [[west, south], , [east, north]] = f.geometry.coordinates[0] as unknown as XY[], n = Math.max(1, Math.ceil((east - west) / 2));
        const edge = (lat: number) => Array.from({ length: n + 1 }, (_, i) => toPolar(west + (east - west) * i / n, lat));
        return [...edge(south), ...edge(north).reverse()];
      });
      return `${Math.round(100 * doc.metadata.cells_never_covered / doc.metadata.cells)} % ${t('del área analizada', 'of the area analysed')}`;
    });
    load('stations', async () => {
      const { features } = await json('olea_visual_coverage.geojson') as { features: Feature[] };
      spots.stations = features.filter(f => f.properties.kind !== 'piloto' && f.geometry.coordinates[1] < -60).map(({ geometry, properties: p }) => ({
        layer: 'stations', at: toPolar(geometry.coordinates[0], geometry.coordinates[1]), title: String(p.name),
        lines: [String(p.description ?? '').split('.')[0]], url: String(p.source_url) }));
      return count(spots.stations.length);
    });
    load('satellites', async () => {
      try {
        const m = await import('../lib/observatory-orbits');
        const { catalogDate } = await m.getActiveSatellitePositions();
        orbits = m;
        return `${t('órbitas del', 'orbits from')} ${catalogDate}`;
      } catch {
        const { features } = await json('olea_orbits_archive_20261218.geojson') as { features: Feature[] };
        archive = features.map(f => (f.geometry.coordinates as number[][]).filter(c => c[1] < -50).map(c => toPolar(c[0], c[1])));
        return t('sin datos ahora; trazas archivadas del 18 dic', 'no data now; archived tracks from 18 Dec');
      }
    });
    const refreshVessels = () => load('vessels', async () => {
      const { fetchOpenVessels } = await import('../lib/open-vessel-feed');
      const { data } = await fetchOpenVessels();
      spots.vessels = (data.features as unknown as Feature[]).map(({ geometry, properties: p }) => {
        const [lon, lat] = geometry.coordinates, course = Number(p.cog ?? p.course ?? p.heading);
        return { layer: 'vessels', at: toPolar(lon, lat), title: String(p.name || `MMSI ${p.mmsi}`), heading: Number.isFinite(course) ? (course + lon) * Math.PI / 180 : 0,
          lines: [String(p.timestamp ?? '').slice(0, 16).replace('T', ' ') + ' UTC', String(p.source)] };
      });
      return data.features.length ? count(data.features.length) : t('ninguno recibido ahora', 'none received now');
    });
    refreshVessels();
    const vesselTimer = setInterval(refreshVessels, 60_000);
    const orbitTimer = setInterval(() => { orbits?.getActiveSatellitePositions().catch(() => {}); }, 25 * 60_000);

    return () => {
      abort.abort(); cancelAnimationFrame(frame); clearTimeout(settle); clearInterval(vesselTimer); clearInterval(orbitTimer); observer.disconnect();
      top.removeEventListener('pointerdown', down); top.removeEventListener('pointermove', move);
      top.removeEventListener('pointerup', up); top.removeEventListener('pointercancel', up);
      top.removeEventListener('wheel', wheel); top.removeEventListener('keydown', key);
    };
  }, [english]);

  const date = new Date(Date.UTC(2026, 0, 1 + day));
  const label = `${date.getUTCDate()} ${(english ? MONTHS_EN : MONTHS_ES)[date.getUTCMonth()]}`;
  return <section className="living-map" aria-label={english ? 'Living map of Antarctica' : 'Mapa vivo de la Antártida'}>
    <canvas ref={relief} aria-hidden="true" /><canvas ref={flow} aria-hidden="true" />
    <canvas ref={marks} tabIndex={0} role="application" data-testid="living-map"
      aria-label={english ? 'Map. Drag to move, scroll to zoom, tap for details. Arrow keys, plus and minus also work.' : 'Mapa. Arrastra para mover, rueda para acercar, toca para ver detalles. También sirven las flechas, más y menos.'} />
    {failed && <p role="alert" className="living-alert">{english ? 'The relief could not be loaded.' : 'No se pudo cargar el relieve.'}</p>}
    <div className="one-ocean-hud living-hud">
      <details className="ocean-glass ocean-settings" open={window.innerWidth >= 768}>
        <summary>{english ? 'Polar Eye · all in one' : 'Ojo Polar · todo en uno'}</summary>
        {LAYERS.map(l => <label key={l.id} className="living-row">
          <input type="checkbox" checked={on[l.id]} onChange={e => setOn(s => ({ ...s, [l.id]: e.target.checked }))} />
          <span className="living-swatch" style={{ background: l.color }} aria-hidden="true" />
          <span><b>{english ? l.en : l.es}</b><small>{[english ? l.srcEn : l.srcEs, status[l.id]].filter(Boolean).join(' · ')}</small></span>
        </label>)}
        <small className="block">{english ? 'Currents and wind are sped up so they can be seen. Layers have different dates.' : 'Las corrientes y el viento van acelerados para que se vean. Las capas tienen fechas distintas.'}</small>
      </details>
      <div className="ocean-glass ocean-clock">
        <div className="ocean-row">
          <button type="button" onClick={() => setPlaying(p => !p)} aria-label={playing ? (english ? 'Pause' : 'Pausar') : (english ? 'Play' : 'Reproducir')}>{playing ? 'Ⅱ' : '▶'}</button>
          <strong>{label}</strong><span>{english ? 'Day of the year · migrations' : 'Día del año · migraciones'}</span>
        </div>
        <input type="range" min="0" max="364" value={day} aria-label={english ? 'Day of the year' : 'Día del año'} aria-valuetext={label}
          onChange={e => { clock.current = Number(e.target.value); setDay(clock.current); }} />
      </div>
    </div>
    <div className="living-zoom ocean-glass">
      <button type="button" onClick={() => zoomBy.current(1.6)} aria-label={english ? 'Zoom in' : 'Acercar'}>+</button>
      <button type="button" onClick={() => zoomBy.current(1 / 1.6)} aria-label={english ? 'Zoom out' : 'Alejar'}>−</button>
    </div>
    {card && <aside className="living-card ocean-glass" aria-live="polite">
      <button type="button" className="living-close" onClick={() => setCard(null)} aria-label={english ? 'Close' : 'Cerrar'}>×</button>
      <h2>{card.title}</h2>
      {card.image && <img key={card.image} src={card.image} alt={card.title} referrerPolicy="no-referrer" onError={e => { e.currentTarget.hidden = true; }} />}
      {card.lines.filter(Boolean).map(line => <p key={line}>{line}</p>)}
      {card.follow && <button type="button" className="living-follow" aria-pressed={following === card.follow}
        onClick={() => { const next = following === card.follow ? null : card.follow!; setFollowing(next); if (next) zoomBy.current(1.8); }}>
        {following === card.follow ? (english ? 'Stop following' : 'Dejar de seguir') : (english ? 'Follow' : 'Seguir')}</button>}
      {card.url?.startsWith('https://') && <a href={card.url} target="_blank" rel="noreferrer">{english ? 'See source' : 'Ver fuente'}</a>}
    </aside>}
  </section>;
}
