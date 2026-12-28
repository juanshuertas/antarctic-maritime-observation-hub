import type { getTrafficSnapshot } from './observatory-traffic';

type Snapshot = ReturnType<typeof getTrafficSnapshot>;

// The map publishes one position per MMSI. Neither this count nor a missing
// report is a measure of receiver coverage, vessel intent or SAR agreement.
const AIS_WINDOW_MS = 15 * 60_000;
const CLOCK_TOLERANCE_MS = 30_000;

export function describeAis(feed: Snapshot['vessels'], now: number) {
  const { count, detail, updated } = feed;
  if (count === null) {
    return { message: detail ? 'Fuente AIS no disponible' : 'Esperando datos AIS' };
  }
  if (!Number.isSafeInteger(count) || count < 0) {
    return { message: 'Recuento AIS no disponible' };
  }
  if (count === 0) {
    return { message: 'Sin observación AIS reciente' };
  }
  const latest = Date.parse(updated ?? '');
  if (!Number.isFinite(latest) || latest > now + CLOCK_TOLERANCE_MS) {
    return { message: 'Hora AIS sin verificar' };
  }
  const expiresAt = latest + AIS_WINDOW_MS + 1;
  if (now >= expiresAt) {
    return { message: 'Último informe AIS fuera de la ventana de 15 minutos' };
  }
  return {
    message: count === 1 ? '1 identificador MMSI' : `${count} identificadores MMSI`,
    observedAt: new Date(latest).toISOString(),
    expiresAt,
  };
}

export function describeOrbits({ count, detail }: Snapshot['satellites']) {
  if (count === null && !detail) return 'Esperando el catálogo orbital';
  if (count === null || !Number.isSafeInteger(count) || count < 1 || !detail?.trim()) {
    return 'Posiciones orbitales no disponibles';
  }
  return count === 1 ? '1 posición calculada' : `${count} posiciones calculadas`;
}
