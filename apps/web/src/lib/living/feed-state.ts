// SPDX-License-Identifier: AGPL-3.0-or-later
// Qué tan de ahora es cada cosa. Una sola regla para la ficha, la vista cercana y «Antártida en 4D».
export type Tag = 'LIVE' | 'STALE' | 'FALLBACK' | 'PROPAGATED' | 'MODELLED' | 'FIXED';
export interface FeedState { tag: Tag; utc: string; ageS: number | null }
export const TAGS: Record<Tag, [string, string, string, string]> = { LIVE: ['EN VIVO', 'LIVE', 'Lo recibió una antena hace muy poco.', 'An antenna received it very recently.'], STALE: ['ATRASADO', 'STALE', 'Fue recibido, pero ya no es de ahora.', 'It was received, but it is no longer current.'], FALLBACK: ['RESPALDO', 'FALLBACK', 'La fuente principal no respondió: viene de otra.', 'The main source did not respond: this comes from another.'],
  PROPAGATED: ['PROPAGADO', 'PROPAGATED', 'Posición calculada con su órbita. Nadie la está midiendo ahora.', 'Position computed from its orbit. Nobody is measuring it now.'], MODELLED: ['MODELADO', 'MODELLED', 'Sale de un modelo, no de una medición directa.', 'It comes from a model, not a direct measurement.'], FIXED: ['COPIA FIJA', 'FIXED COPY', 'Catálogo con fecha. No cambia en vivo.', 'A dated catalogue. It does not change live.'] };
/** Segundos hasta que un dato deja de ser «en vivo». Un avión se mueve 25 km en dos minutos; un barco, 5 km en quince. */
export const LIMIT = { aircraft: 120, vessels: 900 } as const;
export function feedState(layer: string, p: Record<string, unknown>, more: { kind?: string; time?: string } = {}, now = Date.now()): FeedState {
  const raw = p.timestamp_utc ?? p.timestamp ?? p.observed_at ?? p.calculated_at ?? p.image_time_utc ?? more.time ?? '', ms = typeof raw === 'number' ? raw : Date.parse(String(raw)), ageS = Number.isFinite(ms) ? Math.max(0, Math.round((now - ms) / 1000)) : null, utc = Number.isFinite(ms) && String(raw).length > 8 ? new Date(ms).toISOString().slice(0, 19) + 'Z' : String(raw || '');
  if (layer === 'satellites') return { tag: 'PROPAGATED', utc, ageS };
  if (layer === 'aircraft' || layer === 'vessels') { if (ageS === null || ageS > LIMIT[layer]) return { tag: 'STALE', utc, ageS }; return { tag: /no comercial|respaldo|fallback/i.test(String(p.source ?? '')) ? 'FALLBACK' : 'LIVE', utc, ageS }; }
  return { tag: /model/i.test(more.kind ?? '') ? 'MODELLED' : 'FIXED', utc, ageS };
}
