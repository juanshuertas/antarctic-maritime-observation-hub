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
  // Cada tramo aporta su punto inicial (s=0, igual al fijo i) y sus interiores; el último
  // fijo se añade al final. Así el fijo i queda exactamente en el índice i*segmentsPerSpan
  // y la curva termina en el último fijo real (antes se quedaba un subtramo antes y el
  // primer fijo salía duplicado).
  const out: XY[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)], p1 = points[i], p2 = points[i + 1], p3 = points[Math.min(points.length - 1, i + 2)];
    catmullRomSegment(p0, p1, p2, p3, segmentsPerSpan, out);
  }
  out.push(points[points.length - 1]);
  return out;
}

export interface FluidSegment {
  curve: XY[]; // puntos ya suavizados y proyectados, listos para canvas lineTo
  curveDepthM: number[]; // profundidad real interpolada linealmente entre fijos, un valor por punto de `curve`
  // Vértices del tramo en orden: fijos reales (`densified: false`) y puntos de gran círculo
  // añadidos solo para dibujar (`densified: true`, heredan fecha/profundidad del fijo destino).
  rawFixes: { xy: XY; julianDay: number; dateIso: string; depthM: number; densified: boolean }[];
  cumulativeKm: number[]; // distancia acumulada a lo largo de `curve`, para animar partículas
  totalKm: number;
  // Reloj de la física «Mapped Earth»: días transcurridos desde el primer fijo del individuo,
  // uno por punto de `curve`, no decreciente. Se reparte entre fijos reales según la distancia
  // recorrida (velocidad constante entre fechas reales consecutivas).
  curveDays: number[];
  startDays: number;
  endDays: number;
}
export interface FluidCorridor {
  id: string; speciesCode: string; speciesCommonEs: string; guild: string; color: string;
  confidenceLow: boolean; confidenceNote: string | null; segments: FluidSegment[];
  /** Día del año (0 = 1 ene) del primer fijo real; ancla el recorrido al ciclo anual. */
  startDayOfYear: number;
  /** Días entre el primer y el último fijo real. */
  durationDays: number;
}

const HUGE_GAP_KM = 1000; // por encima de esto, no se conecta (mismo criterio que OneOceanCanvas corridorPaths)
const DENSIFY_GAP_KM = 150; // por encima de esto, se rellena con great-circle antes de suavizar

/** Construye un corredor "fluido" (curva continua + metadatos de animación) a partir de
 *  un individuo real de multispecies_migrations.json. `project` es el mismo project()
 *  de malla de OneOceanCanvas: esta función no reproyecta nada por su cuenta. */
const DAY_MS = 86_400_000;

/** Día absoluto (UTC) de una fecha ISO `AAAA-MM-DD`. */
function isoDayNumber(iso: string): number {
  return Math.floor(Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10))) / DAY_MS);
}

/** Día del año 0..364 con el mismo calendario no bisiesto que usa el control de día de OneOceanCanvas. */
export function isoDayOfYear(iso: string): number {
  const month = Number(iso.slice(5, 7)), day = Number(iso.slice(8, 10));
  return Math.round((Date.UTC(2001, month - 1, month === 2 ? Math.min(28, day) : day) - Date.UTC(2001, 0, 1)) / DAY_MS);
}

/**
 * Tiempo (días desde `originDay`) de cada vértice de un tramo. RAATD solo trae la fecha,
 * así que varios fijos del mismo día comparten fecha: entre el primer vértice de una fecha
 * real y el primero de la siguiente, el tiempo se reparte según la distancia proyectada
 * (velocidad constante en ese intervalo). Tras el último ancla se reparte en un día.
 */
function vertexDays(dates: string[], realMask: boolean[], points: XY[], originDay: number): number[] {
  const n = points.length;
  const cum: number[] = [0];
  for (let i = 1; i < n; i++) cum.push(cum[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const anchors: { index: number; day: number }[] = [];
  let lastDay = -Infinity;
  for (let i = 0; i < n; i++) {
    if (!realMask[i]) continue;
    const day = isoDayNumber(dates[i]) - originDay;
    if (day > lastDay) { anchors.push({ index: i, day }); lastDay = day; }
  }
  if (!anchors.length) return points.map(() => 0);
  const out: number[] = Array.from({ length: n }, () => 0);
  for (let i = 0; i <= anchors[0].index; i++) out[i] = anchors[0].day;
  for (let a = 0; a < anchors.length; a++) {
    const from = anchors[a];
    const to = anchors[a + 1] ?? { index: n - 1, day: from.day + 1 };
    const span = cum[to.index] - cum[from.index];
    for (let i = from.index; i <= to.index; i++) {
      const f = span > 0 ? (cum[i] - cum[from.index]) / span : (to.index === from.index ? 0 : (i - from.index) / (to.index - from.index));
      out[i] = from.day + (to.day - from.day) * f;
    }
  }
  return out;
}

/** Construye un corredor "fluido" (curva continua + metadatos de animación) a partir de
 *  un individuo real de multispecies_migrations.json. `project` es el mismo project()
 *  de malla de OneOceanCanvas: esta función no reproyecta nada por su cuenta. */
export function buildFluidCorridor(individual: MultispeciesIndividual, project: ProjectFn, segmentsPerSpan = 10): FluidCorridor {
  type Vertex = { fix: MultispeciesFix; densified: boolean };
  const runs: Vertex[][] = [];
  let current: Vertex[] = [];
  for (const fix of individual.path) {
    const prev = current[current.length - 1]?.fix;
    if (prev) {
      const gapKm = haversineKm(prev.lon, prev.lat, fix.lon, fix.lat);
      if (gapKm >= HUGE_GAP_KM) { runs.push(current); current = [{ fix, densified: false }]; continue; }
      if (gapKm > DENSIFY_GAP_KM) {
        const arc = greatCircle([prev.lon, prev.lat], [fix.lon, fix.lat]);
        // El último punto del gran círculo es el propio fijo destino: no se duplica.
        for (const [lon, lat] of arc.slice(0, -1)) {
          current.push({ fix: { lon, lat, date: fix.date, julian_day: fix.julian_day, depth_m: fix.depth_m }, densified: true });
        }
      }
    }
    current.push({ fix, densified: false });
  }
  if (current.length) runs.push(current);

  const firstDate = individual.path[0]?.date ?? '2001-01-01';
  const lastDate = individual.path[individual.path.length - 1]?.date ?? firstDate;
  const originDay = isoDayNumber(firstDate);

  const segments: FluidSegment[] = runs.filter(run => run.length >= 1).map(run => {
    const rawFixes = run.map(({ fix: f, densified }) => ({ xy: project(f.lon, f.lat), julianDay: f.julian_day, dateIso: f.date, depthM: f.depth_m, densified }));
    const points = rawFixes.map(f => f.xy);
    const curve = catmullRomCurve(points, segmentsPerSpan);
    const smooth = points.length >= 3;
    // Profundidad real interpolada linealmente por tramo (no una invención: es el mismo
    // par de vértices que delimita cada tramo de la curva, solo repartido entre sus
    // subdivisiones visuales). Con la curva corregida, el vértice i está en i*segmentsPerSpan.
    const curveDepthM: number[] = [rawFixes[0].depthM];
    if (!smooth) {
      for (let i = 1; i < rawFixes.length; i++) curveDepthM.push(rawFixes[i].depthM);
    } else {
      for (let i = 0; i < rawFixes.length - 1; i++) {
        const d0 = rawFixes[i].depthM, d1 = rawFixes[i + 1].depthM;
        for (let s = 1; s <= segmentsPerSpan; s++) curveDepthM.push(Math.round(d0 + (d1 - d0) * (s / segmentsPerSpan)));
      }
    }
    const cumulativeKm: number[] = [0];
    for (let i = 1; i < curve.length; i++) cumulativeKm.push(cumulativeKm[i - 1] + Math.hypot(curve[i][0] - curve[i - 1][0], curve[i][1] - curve[i - 1][1]) / 1000);
    // Tiempo por vértice y luego por punto de curva, repartido por distancia dentro de cada tramo.
    const days = vertexDays(rawFixes.map(f => f.dateIso), rawFixes.map(f => !f.densified), points, originDay);
    const step = smooth ? segmentsPerSpan : 1;
    const curveDays: number[] = Array.from({ length: curve.length }, () => 0);
    for (let v = 0; v < points.length - 1; v++) {
      const i0 = v * step, i1 = (v + 1) * step;
      const span = cumulativeKm[i1] - cumulativeKm[i0];
      for (let i = i0; i <= i1; i++) {
        const f = span > 0 ? (cumulativeKm[i] - cumulativeKm[i0]) / span : (i - i0) / Math.max(1, i1 - i0);
        curveDays[i] = days[v] + (days[v + 1] - days[v]) * f;
      }
    }
    if (points.length === 1) curveDays[0] = days[0];
    return {
      curve, curveDepthM, rawFixes, cumulativeKm, totalKm: cumulativeKm[cumulativeKm.length - 1] ?? 0,
      curveDays, startDays: curveDays[0] ?? 0, endDays: curveDays[curveDays.length - 1] ?? 0,
    };
  });

  return {
    id: individual.individual, speciesCode: individual.species_code, speciesCommonEs: individual.species_common_es,
    guild: individual.guild, color: individual.color, confidenceLow: individual.confidence === 'baja',
    confidenceNote: individual.confidence_note, segments,
    startDayOfYear: isoDayOfYear(firstDate), durationDays: isoDayNumber(lastDate) - originDay,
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

// --- Animación: visibilidad fenológica suave ---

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

// --- Física «Mapped Earth» (https://mapped.earth/migrations) ---
//
// Reimplementación propia del modelo de movimiento de las migraciones de Mapped Earth,
// aplicada a fijos reales RAATD en vez de recorridos simulados:
//  1. Un único reloj anual (día del año, fraccional) avanza a `días por segundo`, con el
//     paso de cada fotograma acotado a 0,1 s para que volver a la pestaña no dé saltos.
//  2. Cada individuo está donde dicen sus fechas: posición = interpolación en el tiempo
//     entre puntos de su curva (no un porcentaje de la longitud con easing). Las fases de
//     forrajeo se ven lentas y los tránsitos rápidos porque así ocurrieron.
//  3. La estela no es geométrica: son `samples` posiciones pasadas del mismo individuo,
//     tomadas cada `tailDays/samples` días hacia atrás, con opacidad (1−v)^fade·alpha y
//     color que se aclara hacia la cola (v = 0 cabeza, 1 final de la estela).
// Recorridos de años distintos se pliegan en un mismo ciclo anual (día del año), como el
// control de día del panel; no se interpola entre tramos separados por ≥1.000 km.

export const MAPPED_EARTH_STREAK = {
  samples: 6,
  maxTailDays: 6,
  tailDaysPerDps: 0.75,
  tailAlpha: 0.45,
  tailFade: 2.5,
  paleAt: 0.3,
  headAlpha: 0.7,
  maxFrameSeconds: 0.1,
} as const;

/** Avanza el reloj anual `deltaMs` a `daysPerSecond`, con el paso acotado como Mapped Earth. */
export function advanceAnnualClock(day: number, deltaMs: number, daysPerSecond: number): number {
  const seconds = Math.min(MAPPED_EARTH_STREAK.maxFrameSeconds, Math.max(0, deltaMs) / 1000);
  return (((day + seconds * daysPerSecond) % 365) + 365) % 365;
}

/** Longitud de la estela en días para una velocidad de reloj dada. */
export function streakTailDays(daysPerSecond: number): number {
  return Math.min(MAPPED_EARTH_STREAK.maxTailDays, daysPerSecond * MAPPED_EARTH_STREAK.tailDaysPerDps);
}

/** Opacidad de la estela en v∈[0,1] (0 = cabeza). */
export function streakAlpha(v: number): number {
  return Math.pow(1 - Math.max(0, Math.min(1, v)), MAPPED_EARTH_STREAK.tailFade) * MAPPED_EARTH_STREAK.tailAlpha;
}

/** Mezcla hacia el color pálido según v (smoothstep hasta `paleAt`). */
export function streakPaleMix(v: number): number {
  return smoothstep(0, MAPPED_EARTH_STREAK.paleAt, v);
}

/** Días transcurridos en el recorrido para el día del año del reloj, o null si el
 *  individuo no tiene fijos en esa fecha del ciclo. */
export function trackDayAt(corridor: FluidCorridor, clockDayOfYear: number): number | null {
  const end = corridor.segments.reduce((m, s) => Math.max(m, s.endDays), 0);
  const tau = (((clockDayOfYear - corridor.startDayOfYear) % 365) + 365) % 365;
  return tau <= end ? tau : null;
}

/** Posición en la curva del tramo en el instante `t` (días desde el inicio del individuo). */
export function positionAtTrackDay(segment: FluidSegment, t: number): XY | null {
  const days = segment.curveDays, curve = segment.curve;
  if (!curve.length || t < segment.startDays || t > segment.endDays) return null;
  let lo = 0, hi = days.length - 1;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (days[mid] < t) lo = mid + 1; else hi = mid; }
  if (lo === 0) return curve[0];
  const d0 = days[lo - 1], d1 = days[lo];
  const f = d1 > d0 ? (t - d0) / (d1 - d0) : 1;
  const a = curve[lo - 1], b = curve[lo];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

const paleCache = new Map<string, string>();
/** `#rrggbb` mezclado hacia blanco en `amount` (0..1), redondeado a 1/20 para cachear. */
export function paleColor(hex: string, amount: number): string {
  const step = Math.round(Math.max(0, Math.min(1, amount)) * 20);
  const key = hex + step;
  const cached = paleCache.get(key);
  if (cached) return cached;
  const value = parseInt(hex.replace('#', ''), 16);
  const mix = (channel: number) => Math.round(channel + (255 - channel) * 0.55 * step / 20);
  const out = `rgb(${mix(value >> 16 & 255)},${mix(value >> 8 & 255)},${mix(value & 255)})`;
  paleCache.set(key, out);
  return out;
}

export interface StreakSample { head: XY; tail: XY[] }

/** Cabeza y estela de un individuo para el reloj anual. La estela se corta al inicio del
 *  tramo y en cualquier salto proyectado mayor que `maxEdgeM` (borde del lienzo Spilhaus). */
export function streakAt(corridor: FluidCorridor, clockDayOfYear: number, tailDays: number,
  samples: number = MAPPED_EARTH_STREAK.samples, maxEdgeM = 600_000): StreakSample | null {
  const t = trackDayAt(corridor, clockDayOfYear);
  if (t === null) return null;
  const segment = corridor.segments.find(s => t >= s.startDays && t <= s.endDays);
  if (!segment) return null;
  const head = positionAtTrackDay(segment, t);
  if (!head) return null;
  const tail: XY[] = [];
  let prev = head;
  for (let k = 1; k <= samples; k++) {
    const p = positionAtTrackDay(segment, t - tailDays * k / samples);
    if (!p || Math.hypot(p[0] - prev[0], p[1] - prev[1]) > maxEdgeM) break;
    tail.push(p);
    prev = p;
  }
  return { head, tail };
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
