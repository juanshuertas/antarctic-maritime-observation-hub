// Motor de fluidos para corredores migratorios multiespecie sobre el lienzo Spilhaus
// (ESRI:54099). Es matemática pura de renderizado: recibe coordenadas YA reales
// (lon/lat de apps/web/public/data/science/multispecies_migrations.json, proyectadas a
// ESRI:54099 con el project() de malla ya probado en OneOceanCanvas.tsx) y nunca fabrica
// ni desplaza un fijo -- solo construye una curva continua a través de ellos, anima
// "trenes" de partículas a lo largo de esa curva y añade una micro-ondulación visual
// ligada a corrientes reales (Open-Meteo / ACC). Ningún dato científico se altera: la
// ondulación es un efecto de dibujo, no un cambio de posición almacenado.

export type XY = [number, number];

export interface MultispeciesFix { lon: number; lat: number; date: string; julian_day: number; depth_m: number }
export interface MultispeciesIndividual {
  individual: string; species_code: string; species_common_es: string; species_common_en: string;
  species_scientific: string; guild: string; guild_label_es: string; color: string;
  confidence: 'alta' | 'baja'; confidence_note: string | null; path: MultispeciesFix[];
}
export interface MultispeciesDoc {
  species: Record<string, { common_es: string; common_en: string; scientific: string; guild: string; guild_label_es: string; color: string }>;
  species_not_included: { candidate_es: string; candidate_en: string; reason: string }[];
  counts: { individuals_total: number; by_species: Record<string, number>; by_guild: Record<string, number> };
  individuals: MultispeciesIndividual[];
}

export type ProjectFn = (lon: number, lat: number) => XY;
export type GeographyFn = (x: number, y: number) => XY | null;

const EARTH_KM = 6371.0088;
const radians = Math.PI / 180;

export function haversineKm(lon1: number, lat1: number, lon2: number, lat2: number): number {
  const a = Math.sin((lat2 - lat1) * radians / 2) ** 2
    + Math.cos(lat1 * radians) * Math.cos(lat2 * radians) * Math.sin((lon2 - lon1) * radians / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Great-circle (slerp esférico) entre dos lon/lat reales, cada ~stepKm, para rellenar
 *  huecos de muestreo sin inventar una ruta recta: misma técnica que OneOceanCanvas.greatCircle. */
export function greatCircle([lon1, lat1]: XY, [lon2, lat2]: XY, stepKm = 100): XY[] {
  const toVec = (lon: number, lat: number) => [Math.cos(lat * radians) * Math.cos(lon * radians), Math.cos(lat * radians) * Math.sin(lon * radians), Math.sin(lat * radians)];
  const p = toVec(lon1, lat1), q = toVec(lon2, lat2);
  const omega = Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1] + p[2] * q[2])));
  if (omega < 1e-9) return [[lon2, lat2]];
  const n = Math.max(1, Math.ceil(omega * EARTH_KM / stepKm));
  const out: XY[] = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, s1 = Math.sin((1 - t) * omega) / Math.sin(omega), s2 = Math.sin(t * omega) / Math.sin(omega);
    const v = [s1 * p[0] + s2 * q[0], s1 * p[1] + s2 * q[1], s1 * p[2] + s2 * q[2]];
    out.push([Math.atan2(v[1], v[0]) / radians, Math.atan2(v[2], Math.hypot(v[0], v[1])) / radians]);
  }
  return out;
}

// Centripetal Catmull-Rom en el plano proyectado (metros ESRI:54099): produce una curva
// C1-continua que pasa por cada fijo real, sin los quiebres rectos de unir puntos con
// lineTo. `alpha=0.5` (centripetal) evita los bucles/cúspides del Catmull-Rom uniforme
// cuando el espaciado entre fijos es muy irregular, como ocurre tras RDP + great-circle.
function catmullRomSegment(p0: XY, p1: XY, p2: XY, p3: XY, segments: number, out: XY[]) {
  const alpha = 0.5;
  const dist = (a: XY, b: XY) => Math.hypot(b[0] - a[0], b[1] - a[1]) ** alpha || 1e-6;
  const t0 = 0, t1 = t0 + dist(p0, p1), t2 = t1 + dist(p1, p2), t3 = t2 + dist(p2, p3);
  for (let s = 0; s < segments; s++) {
    const t = t1 + (t2 - t1) * (s / segments);
    const a1: XY = [p0[0] * (t1 - t) / (t1 - t0) + p1[0] * (t - t0) / (t1 - t0), p0[1] * (t1 - t) / (t1 - t0) + p1[1] * (t - t0) / (t1 - t0)];
    const a2: XY = [p1[0] * (t2 - t) / (t2 - t1) + p2[0] * (t - t1) / (t2 - t1), p1[1] * (t2 - t) / (t2 - t1) + p2[1] * (t - t1) / (t2 - t1)];
    const a3: XY = [p2[0] * (t3 - t) / (t3 - t2) + p3[0] * (t - t2) / (t3 - t2), p2[1] * (t3 - t) / (t3 - t2) + p3[1] * (t - t2) / (t3 - t2)];
    const b1: XY = [a1[0] * (t2 - t) / (t2 - t0) + a2[0] * (t - t0) / (t2 - t0), a1[1] * (t2 - t) / (t2 - t0) + a2[1] * (t - t0) / (t2 - t0)];
    const b2: XY = [a2[0] * (t3 - t) / (t3 - t1) + a3[0] * (t - t1) / (t3 - t1), a2[1] * (t3 - t) / (t3 - t1) + a3[1] * (t - t1) / (t3 - t1)];
    out.push([b1[0] * (t2 - t) / (t2 - t1) + b2[0] * (t - t1) / (t2 - t1), b1[1] * (t2 - t) / (t2 - t1) + b2[1] * (t - t1) / (t2 - t1)]);
  }
}

/** Curva continua centripetal Catmull-Rom sobre una serie de puntos ya proyectados,
 *  con `segmentsPerSpan` subdivisiones por tramo (controla la densidad para 60 fps). */
export function catmullRomCurve(points: XY[], segmentsPerSpan = 10): XY[] {
  if (points.length < 3) return points.slice();
  const out: XY[] = [points[0]];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    catmullRomSegment(p0, p1, p2, p3, segmentsPerSpan, out);
  }
  return out;
}

export interface FluidSegment {
  curve: XY[]; // puntos ya suavizados y proyectados, listos para canvas lineTo
  curveDepthM: number[]; // profundidad real interpolada linealmente entre fijos, un valor por punto de `curve`
  rawFixes: { xy: XY; julianDay: number; dateIso: string; depthM: number }[]; // fijos reales, sin densificar
  cumulativeKm: number[]; // distancia acumulada a lo largo de `curve`, para animar partículas
  totalKm: number;
}
export interface FluidCorridor {
  id: string; speciesCode: string; speciesCommonEs: string; guild: string; color: string;
  confidenceLow: boolean; confidenceNote: string | null; segments: FluidSegment[];
}

const HUGE_GAP_KM = 1000; // por encima de esto, no se conecta (mismo criterio que OneOceanCanvas corridorPaths)
const DENSIFY_GAP_KM = 150; // por encima de esto, se rellena con great-circle antes de suavizar

/** Construye un corredor "fluido" (curva continua + metadatos de animación) a partir de
 *  un individuo real de multispecies_migrations.json. `project` es el mismo project()
 *  de malla de OneOceanCanvas: esta función no reproyecta nada por su cuenta. */
export function buildFluidCorridor(individual: MultispeciesIndividual, project: ProjectFn, segmentsPerSpan = 10): FluidCorridor {
  const runs: MultispeciesFix[][] = [];
  let current: MultispeciesFix[] = [];
  for (const fix of individual.path) {
    const prev = current[current.length - 1];
    if (prev) {
      const gapKm = haversineKm(prev.lon, prev.lat, fix.lon, fix.lat);
      if (gapKm >= HUGE_GAP_KM) { runs.push(current); current = [fix]; continue; }
      if (gapKm > DENSIFY_GAP_KM) {
        for (const [lon, lat] of greatCircle([prev.lon, prev.lat], [fix.lon, fix.lat])) {
          current.push({ lon, lat, date: fix.date, julian_day: fix.julian_day, depth_m: fix.depth_m });
        }
      }
    }
    current.push(fix);
  }
  if (current.length) runs.push(current);

  const segments: FluidSegment[] = runs.filter(run => run.length >= 1).map(run => {
    const rawFixes = run.map(f => ({ xy: project(f.lon, f.lat), julianDay: f.julian_day, dateIso: f.date, depthM: f.depth_m }));
    const points = rawFixes.map(f => f.xy);
    const curve = catmullRomCurve(points, segmentsPerSpan);
    // Profundidad real interpolada linealmente por tramo (no una invención: es el mismo
    // par de fijos reales que delimita cada tramo de la curva, solo repartido entre sus
    // subdivisiones visuales).
    const curveDepthM: number[] = [];
    if (rawFixes.length < 3) {
      for (let i = 0; i < curve.length; i++) curveDepthM.push(rawFixes[Math.min(rawFixes.length - 1, Math.round(i / Math.max(1, curve.length - 1) * (rawFixes.length - 1)))].depthM);
    } else {
      curveDepthM.push(rawFixes[0].depthM);
      for (let i = 0; i < rawFixes.length - 1; i++) {
        const d0 = rawFixes[i].depthM, d1 = rawFixes[i + 1].depthM;
        for (let s = 1; s <= segmentsPerSpan; s++) curveDepthM.push(Math.round(d0 + (d1 - d0) * (s / segmentsPerSpan)));
      }
    }
    const cumulativeKm: number[] = [0];
    for (let i = 1; i < curve.length; i++) cumulativeKm.push(cumulativeKm[i - 1] + Math.hypot(curve[i][0] - curve[i - 1][0], curve[i][1] - curve[i - 1][1]) / 1000);
    return { curve, curveDepthM, rawFixes, cumulativeKm, totalKm: cumulativeKm[cumulativeKm.length - 1] ?? 0 };
  });

  return {
    id: individual.individual, speciesCode: individual.species_code, speciesCommonEs: individual.species_common_es,
    guild: individual.guild, color: individual.color, confidenceLow: individual.confidence === 'baja',
    confidenceNote: individual.confidence_note, segments,
  };
}

// --- Proyección masiva rápida (índice inverso sobre la malla de OneOceanCanvas) ---
//
// project() en OneOceanCanvas.tsx es un escaneo lineal sobre los ~58.000 nodos de la
// malla, pensado para unas pocas docenas de llamadas (etiquetas, estaciones de campo).
// Fase 1 produjo 45.578 fijos reales: proyectarlos uno a uno con ese escaneo bloquearía
// el hilo principal varios segundos al cargar. En vez de inventar una proyección
// aproximada, se construye UNA VEZ un índice espacial sobre los mismos nodos reales de la
// malla (contenedores de ~3°×3° en lon/lat) y se usa para sembrar la búsqueda con un buen
// candidato inicial; el refinamiento final sigue siendo el mismo descenso por pasos sobre
// `geography()` que ya usa project() -- la precisión no cambia, solo cuántos nodos hay que
// mirar antes de refinar.
type XY3 = [number, number, number];
export interface NavIndex { bins: Map<number, number[]>; binLon: number; binLat: number }

function binKey(lonBin: number, latBin: number): number {
  return (lonBin + 180) * 4096 + (latBin + 90);
}

export function buildNavIndex(nav: Int16Array, binSizeDeg = 3): NavIndex {
  const bins = new Map<number, number[]>();
  for (let k = 0; k < nav.length; k += 3) {
    const x = nav[k], y = nav[k + 1], z = nav[k + 2];
    if (!x && !y && !z) continue;
    const lon = Math.atan2(y, x) / radians, lat = Math.atan2(z, Math.hypot(x, y)) / radians;
    const key = binKey(Math.floor(lon / binSizeDeg) * binSizeDeg, Math.floor(lat / binSizeDeg) * binSizeDeg);
    (bins.get(key) ?? bins.set(key, []).get(key)!).push(k / 3);
  }
  return { bins, binLon: binSizeDeg, binLat: binSizeDeg };
}

/** Igual que project() de OneOceanCanvas (mismo resultado, misma malla real), pero sembrado
 *  por `index` en vez de recorrer los ~58.000 nodos para cada punto: solo mira los nodos del
 *  contenedor de 3°×3° que corresponde a (lon,lat) y sus 8 vecinos antes de refinar. */
export function projectIndexed(nav: Int16Array, n: number, half: number, lon: number, lat: number, index: NavIndex, geography: GeographyFn): XY {
  const target: XY3 = [Math.cos(lat * radians) * Math.cos(lon * radians), Math.cos(lat * radians) * Math.sin(lon * radians), Math.sin(lat * radians)];
  const lonBin0 = Math.floor(lon / index.binLon) * index.binLon, latBin0 = Math.floor(lat / index.binLat) * index.binLat;
  let best = -Infinity, seedK = -1;
  for (let dLon = -index.binLon; dLon <= index.binLon; dLon += index.binLon) {
    for (let dLat = -index.binLat; dLat <= index.binLat; dLat += index.binLat) {
      const candidates = index.bins.get(binKey(lonBin0 + dLon, latBin0 + dLat));
      if (!candidates) continue;
      for (const k of candidates) {
        const score = target[0] * nav[k * 3] + target[1] * nav[k * 3 + 1] + target[2] * nav[k * 3 + 2];
        if (score > best) { best = score; seedK = k; }
      }
    }
  }
  if (seedK < 0) {
    // Punto fuera de cualquier contenedor con datos reales (muy raro: solo pasaría cerca de
    // bordes sin cobertura de malla) -- caer al escaneo completo, igual que project().
    for (let k = 0; k < nav.length; k += 3) {
      const score = target[0] * nav[k] + target[1] * nav[k + 1] + target[2] * nav[k + 2];
      if (score > best) { best = score; seedK = k / 3; }
    }
  }
  let x = ((seedK % n) / (n - 1) * 2 - 1) * half, y = (Math.floor(seedK / n) / (n - 1) * 2 - 1) * half;
  const error = (a: number, b: number) => {
    const p = geography(a, b);
    return p ? Math.hypot(Math.sin((p[0] - lon) * radians / 2) * 2 * Math.cos(lat * radians), (p[1] - lat) * radians) : Infinity;
  };
  for (let step = half / (n - 1); step > 4; step /= 2) {
    const cx = x, cy = y;
    let distance = error(x, y);
    for (const dx of [-step, 0, step]) for (const dy of [-step, 0, step]) {
      const d = error(cx + dx, cy + dy);
      if (d < distance) { distance = d; x = cx + dx; y = cy + dy; }
    }
  }
  return [x, y];
}

// --- Animación: visibilidad fenológica suave + tren de partículas con estela de decaimiento ---

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/** Opacidad 0..1 de un fijo para el día del año actual, con una subida/bajada suave
 *  (smoothstep) en vez del corte duro `age>20` del código de ballenas original: así los
 *  corredores crecen y se desvanecen orgánicamente en vez de aparecer/desaparecer de golpe. */
export function seasonalVisibility(julianDay: number, currentDay: number, windowDays = 24): number {
  const age = ((currentDay - julianDay + 365) % 365);
  if (age > windowDays) return 0;
  // Sube rápido (3 días) al aparecer el fijo, se desvanece el resto de la ventana.
  const fadeIn = smoothstep(0, 3, windowDays - age);
  const fadeOut = 1 - smoothstep(windowDays * 0.4, windowDays, age);
  return Math.max(0, Math.min(fadeIn, fadeOut));
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// data.currents viene de one_ocean_canvas.json como [x, y, endX, endY, etiqueta, velocidad]:
// (x,y)->(endX,endY) es el segmento real dibujado por el flujo de corrientes existente
// (`flow` en OneOceanCanvas), no un vector (dx,dy) -- de ahí dirX/dirY calculados aquí.
export interface CurrentVector { x: number; y: number; dirX: number; dirY: number; speedKmH: number }

/** Corriente real más cercana (de data.currents, Open-Meteo/ACC) a un punto proyectado,
 *  para la micro-ondulación laminar. No es una interpolación científica, es un muestreo
 *  de vecino más cercano sobre la misma malla ya usada por el flujo de corrientes
 *  existente. */
export function nearestCurrent(x: number, y: number, currents: [number, number, number, number, string, number][], maxDistM = 400000): CurrentVector | null {
  let best: CurrentVector | null = null, bestD = maxDistM;
  for (const [cx, cy, ex, ey, , speed] of currents) {
    const d = Math.hypot(cx - x, cy - y);
    if (d < bestD) {
      bestD = d;
      const len = Math.hypot(ex - cx, ey - cy) || 1;
      best = { x: cx, y: cy, dirX: (ex - cx) / len, dirY: (ey - cy) / len, speedKmH: speed };
    }
  }
  return best;
}

export interface FluidParticle { xy: XY; alpha: number; depthM: number }

/** Posiciones de un "tren" de partículas a lo largo de un segmento ya curvado, con estela
 *  de decaimiento exponencial y una micro-ondulación perpendicular a la curva cuya
 *  amplitud y fase vienen de la corriente real más cercana (nunca de un valor aleatorio
 *  fijo): cuando no hay corriente muestreada cerca, la ondulación es cero. Las coordenadas
 *  de ciencia (`rawFixes`) no se tocan -- esto solo decide qué tan brillante se dibuja cada
 *  punto de `curve` en el frame actual. */
export function fluidTrainPositions(
  segment: FluidSegment, headFraction: number, trainLength: number, timeMs: number, currents: [number, number, number, number, string, number][] | null,
): FluidParticle[] {
  const n = segment.curve.length;
  if (n < 2) return [];
  const headIndex = Math.round(easeInOutCubic(Math.max(0, Math.min(1, headFraction))) * (n - 1));
  const out: FluidParticle[] = [];
  for (let step = 0; step < trainLength; step++) {
    const i = headIndex - step;
    if (i < 0) break;
    const [px, py] = segment.curve[i];
    let x = px, y = py;
    const current = currents ? nearestCurrent(px, py, currents) : null;
    if (current) {
      // Perpendicular al rumbo local de la curva, amplitud ligada a la velocidad real de la
      // corriente (tope 6 km visual), fase ligada al tiempo y a la posición para que no se
      // vea como un parpadeo sincronizado en todas las partículas.
      const next = segment.curve[Math.min(n - 1, i + 1)];
      const dx = next[0] - px, dy = next[1] - py, len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const amplitude = Math.min(6000, 400 * Math.sqrt(current.speedKmH));
      const phase = timeMs / 900 + i * 0.35;
      const wobble = Math.sin(phase) * amplitude;
      x += nx * wobble; y += ny * wobble;
    }
    out.push({ xy: [x, y], alpha: Math.exp(-step / (trainLength * 0.42)), depthM: segment.curveDepthM[i] ?? 0 });
  }
  return out;
}

// --- Filtros de especie/gremio para la UI (Fase 3) ---

export const GUILD_LABELS_ES: Record<string, string> = {
  cetaceos: 'Cetáceos', pinnipedos: 'Pinnípedos', pinguinos: 'Pingüinos', aves_pelagicas: 'Aves pelágicas',
};
export const GUILD_LABELS_EN: Record<string, string> = {
  cetaceos: 'Cetaceans', pinnipedos: 'Pinnipeds', pinguinos: 'Penguins', aves_pelagicas: 'Pelagic seabirds',
};

export interface GuildCount { guild: string; label_es: string; label_en: string; count: number; color: string }

export function countByGuild(doc: MultispeciesDoc): GuildCount[] {
  const colorByGuild = new Map<string, string>();
  for (const ind of doc.individuals) if (!colorByGuild.has(ind.guild)) colorByGuild.set(ind.guild, ind.color);
  return Object.entries(doc.counts.by_guild).map(([guild, count]) => ({
    guild, count, label_es: GUILD_LABELS_ES[guild] ?? guild, label_en: GUILD_LABELS_EN[guild] ?? guild,
    color: colorByGuild.get(guild) ?? '#eff6ff',
  }));
}

export interface SpeciesCount { code: string; common_es: string; common_en: string; scientific: string; guild: string; color: string; count: number }

export function countBySpecies(doc: MultispeciesDoc): SpeciesCount[] {
  return Object.entries(doc.counts.by_species).map(([code, count]) => {
    const meta = doc.species[code];
    return { code, count, common_es: meta?.common_es ?? code, common_en: meta?.common_en ?? code, scientific: meta?.scientific ?? '', guild: meta?.guild ?? '', color: meta?.color ?? '#eff6ff' };
  });
}
