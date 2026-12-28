// SPDX-License-Identifier: AGPL-3.0-or-later
// Bases (COMNAP 2024), tráfico observado y filtros del centro de control.
import type { GlyphName } from './catalog';
import type { Props } from './store';

export interface BaseFilter { country: string; type: string; season: string; state: string; webcam: boolean; neighbours: boolean; protected_: boolean }
export const ANY_BASE: BaseFilter = { country: '', type: '', season: '', state: '', webcam: false, neighbours: false, protected_: false };
export type TrafficFilter = 'all' | 'aircraft' | 'vessel' | 'antarctic' | 'gateway';

/** Solo para filtrar: «Francia / Italia» y «Italia / Francia» son la misma opción. El dato no se toca. */
export const countryKey = (value: unknown) => String(value ?? '').split('/').map(s => s.trim()).sort((a, b) => a.localeCompare(b, 'es')).join(' / ');
export const keepsBase = (p: Props, f: BaseFilter) =>
  (!f.country || countryKey(p.pais) === f.country) && (!f.type || p.tipo === f.type) && (!f.season || p.temporada === f.season) && (!f.state || p.estado === f.state)
  && (!f.webcam || !!p.webcam_url) && (!f.neighbours || !!p.bases_30km) && (!f.protected_ || /ZAEP|emperador/i.test(String(p.lugares_cercanos ?? '')));
export const keepsTrack = (p: Props, f: TrafficFilter) =>
  f === 'all' || p.kind === f || f === 'antarctic' && p.zone === 'antarctic_lt_60S' || f === 'gateway' && p.zone === 'gateway_50_60S';

/** Forma = temporada y estado; el halo del mapa marca las que tienen cámara. */
export const baseGlyph = (p: Props): { glyph: GlyphName; color: string } =>
  p.estado === 'Cerrada temporalmente' ? { glyph: 'closed', color: '#94a3b8' } : p.temporada === 'Verano' ? { glyph: 'summer', color: '#fdba74' } : { glyph: 'square', color: '#fb923c' };

/** Páginas que no prohíben mostrarse dentro de otra (X-Frame-Options y CSP revisados el 27 dic 2026). */
const FRAMEABLE = ['www.antarctica.gov.au', 'www.bas.ac.uk'];
export const canFrame = (url: string) => { try { return FRAMEABLE.includes(new URL(url).hostname); } catch { return false; } };

export const haversineKm = (a: [number, number], b: [number, number]) => {
  const r = Math.PI / 180, h = Math.sin((b[1] - a[1]) * r / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin((b[0] - a[0]) * r / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
};
export const ago = (time: unknown, english: boolean): string => {
  const min = Math.round((Date.now() - Date.parse(String(time))) / 60_000);
  if (!Number.isFinite(min)) return '';
  const [n, es, en] = min < 60 ? [min, 'min', 'min'] : min < 2880 ? [Math.round(min / 60), 'h', 'h'] : [Math.round(min / 1440), 'días', 'days'];
  return english ? `${n} ${en} ago` : `hace ${n} ${es}`;
};
