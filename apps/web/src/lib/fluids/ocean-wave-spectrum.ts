// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Espectro direccional de oleaje TMA (JONSWAP + atenuación de profundidad de Kitaigorodskii +
// reparto direccional tipo Hasselmann/Donelan-Banner), reimplementado a partir de ecuaciones
// públicas: Hasselmann et al. 1973/1980 (JONSWAP), Bouws et al. 1985 (TMA / Kitaigorodskii),
// y Horvath, "Empirical Directional Wave Spectra for Computer Graphics" (DigiPro 2015), que también usa
// 2Retr0/GodotOceanWaves (MIT, Ethan Truong) como referencia. No se copió ningún archivo de ese
// proyecto ni de ningún otro motor: esto son fórmulas reconstruidas, no un puerto de código.
// Ver AGENT_SYNC_STATE.md, sección «Fluidos / oleaje FFT».
//
// Cero datos inventados: quien llame a estas funciones alimenta U (viento), F (fetch) y D
// (profundidad) desde una fuente real (Open-Meteo, IBCSO) o declara explícitamente que el valor
// es MANUAL. Esto no simula la superficie del océano todavía: calcula Hs/Tp/dirección y la
// atenuación por hielo para una ficha informativa. La malla FFT 2D del oleaje (cascadas,
// espuma, salpicadura, cáusticas) queda pendiente — ver AGENT_SYNC_STATE.md.

const G = 9.81;

export type OceanStateLabel = 'LIVE' | 'MODEL' | 'CLIMATOLOGIA' | 'MANUAL';

export interface SpectrumParams {
  /** Rapidez del viento a 10 m, m/s. */
  windSpeed: number;
  /** Fetch (alcance de agua abierta en la dirección del viento), m. */
  fetch: number;
  /** Profundidad del agua, m (se acota a un mínimo físico de 0.5 m). */
  depth: number;
  /** Fracción de concentración de hielo marino, 0–1. */
  iceFraction: number;
  /** Mezcla de reparto direccional: 0 = isótropo, 1 = Hasselmann completo. */
  spread?: number;
  /** Elongación de mar de fondo (swell), 0–1. */
  swell?: number;
  /** Supresión de ondas pequeñas (detalle), 0–1 (1 = sin supresión). */
  detail?: number;
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/**
 * El mar no crece sin límite: cuando la frecuencia de pico baja a la de Pierson-Moskowitz
 * (0,855 g/U, mar plenamente desarrollado) más fetch ya no agrega energía.
 */
function effectiveFetch(windSpeed: number, fetch: number): number {
  const U = Math.max(windSpeed, 0.1);
  return Math.min(Math.max(fetch, 10), ((22 / 0.855) ** 3 * U * U) / G);
}

/** Frecuencia angular de pico limitada por fetch (JONSWAP/Hasselmann), rad/s. */
export function peakAngularFrequency(windSpeed: number, fetch: number): number {
  const U = Math.max(windSpeed, 0.1);
  const F = effectiveFetch(windSpeed, fetch);
  return 22 * Math.pow((G * G) / (U * F), 1 / 3);
}

/** Constante de Phillips dependiente del fetch (JONSWAP). */
function phillipsAlpha(windSpeed: number, fetch: number): number {
  const U = Math.max(windSpeed, 0.1);
  const F = effectiveFetch(windSpeed, fetch);
  return 0.076 * Math.pow((U * U) / (F * G), 0.22);
}

/** Densidad espectral JONSWAP no direccional, S_J(omega). */
export function jonswap(omega: number, windSpeed: number, fetch: number): number {
  if (omega <= 1e-6) return 0;
  const omegaP = peakAngularFrequency(windSpeed, fetch);
  const alpha = phillipsAlpha(windSpeed, fetch);
  const sigma = omega <= omegaP ? 0.07 : 0.09;
  const r = Math.exp(-((omega - omegaP) ** 2) / (2 * sigma * sigma * omegaP * omegaP));
  const gamma = 3.3;
  const base = alpha * G * G * Math.pow(omega, -5) * Math.exp(-1.25 * Math.pow(omegaP / omega, 4));
  const value = base * Math.pow(gamma, r);
  return Number.isFinite(value) ? value : 0;
}

/** Atenuación de profundidad de Kitaigorodskii (forma TMA), Phi(omega) en [0,1]. */
export function tmaDepthAttenuation(omega: number, depth: number): number {
  const D = Math.max(depth, 0.5);
  const omegaH = omega * Math.sqrt(D / G);
  if (omegaH <= 1) return 0.5 * omegaH * omegaH;
  if (omegaH < 2) return 1 - 0.5 * (2 - omegaH) ** 2;
  return 1;
}

/**
 * Amortiguación del oleaje de alta frecuencia bajo hielo marino (ad hoc, no es un modelo
 * publicado de interacción hielo-oleaje): a mayor concentración de hielo, las frecuencias
 * capilares y de oleaje local se atenúan primero y el mar de fondo de baja frecuencia persiste
 * más tiempo, hasta anularse en banquisa consolidada (ice >= 0.999).
 */
export function iceDampingFactor(omega: number, iceFraction: number): number {
  const ice = clamp(iceFraction, 0, 1);
  if (ice >= 0.999) return 0;
  const cutover = 0.6 + 0.3 * (1 - ice);
  const steep = 2.5;
  const highFreqSuppression = 1 / (1 + Math.exp((steep * (omega - cutover)) / Math.max(cutover, 0.1)));
  return 1 - ice * (1 - highFreqSuppression);
}

/** Exponente de reparto de Hasselmann/Donelan-Banner dependiente de la frecuencia. */
function hasselmannExponent(omega: number, omegaP: number): number {
  const ratio = omega / Math.max(omegaP, 1e-6);
  if (omega <= omegaP) return 6.97 * Math.pow(Math.max(ratio, 1e-6), 4.06);
  return 9.77 * Math.pow(Math.max(ratio, 1e-6), -2.33);
}

/** log Gamma(x) vía la aproximación de Lanczos (g=7), suficiente para x > 0. */
function logGamma(x: number): number {
  const g = 7;
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  const xx = x - 1;
  let a = c[0];
  const t = xx + g + 0.5;
  for (let i = 1; i < g + 2; i++) a += c[i] / (xx + i);
  return 0.5 * Math.log(2 * Math.PI) + (xx + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Constante de normalización Q(s) del reparto cos^(2s)(theta/2) sobre [-pi, pi). */
function spreadNormalization(s: number): number {
  const value = Math.exp(2 * s * Math.log(2) + 2 * logGamma(s + 1) - logGamma(2 * s + 1) - Math.log(2 * Math.PI));
  return Number.isFinite(value) ? value : 1 / (2 * Math.PI);
}

/**
 * Reparto direccional D(theta,omega): mezcla isótropa + Hasselmann, con elongación de mar de
 * fondo (swell) y supresión de detalle (Horvath 2015).
 */
export function directionalSpread(
  theta: number, omega: number, omegaP: number, k: number,
  spread = 1, swell = 0, detail = 1,
): number {
  const sSwell = 16 * Math.tanh(omegaP / Math.max(omega, 1e-6)) * swell * swell;
  const s = hasselmannExponent(omega, omegaP) + sSwell;
  const Q = spreadNormalization(s);
  const hasselmann = Q * Math.pow(Math.abs(Math.cos(theta / 2)), 2 * s);
  const flat = 1 / (2 * Math.PI);
  const mix = clamp(spread, 0, 1);
  const mixed = mix * hasselmann + (1 - mix) * flat;
  const deltaSuppression = Math.exp(-(k * k) * (1 - clamp(detail, 0, 1)) ** 2);
  const value = mixed * deltaSuppression;
  return Number.isFinite(value) ? Math.max(value, 0) : 0;
}

/** Relación de dispersión de gravedad en profundidad arbitraria: omega = sqrt(g k tanh(k D)). */
export function dispersionOmega(k: number, depth: number): number {
  const D = Math.max(depth, 0.5);
  return Math.sqrt(G * k * Math.tanh(k * D));
}

/** Número de onda k a partir de omega, por bisección sobre la relación de dispersión. */
export function wavenumberFromOmega(omega: number, depth: number): number {
  if (omega <= 1e-6) return 0;
  let lo = 1e-6;
  let hi = (omega * omega) / G + 1;
  for (let i = 0; i < 40; i++) {
    const mid = 0.5 * (lo + hi);
    if (dispersionOmega(mid, depth) < omega) lo = mid; else hi = mid;
  }
  return 0.5 * (lo + hi);
}

/** Densidad espectral direccional completa S(omega,theta): TMA x hielo x reparto. */
export function directionalSpectrum(omega: number, theta: number, p: SpectrumParams): number {
  const omegaP = peakAngularFrequency(p.windSpeed, p.fetch);
  const k = wavenumberFromOmega(omega, p.depth);
  const sTma = jonswap(omega, p.windSpeed, p.fetch) * tmaDepthAttenuation(omega, p.depth);
  const ice = iceDampingFactor(omega, p.iceFraction);
  const spread = directionalSpread(theta, omega, omegaP, k, p.spread ?? 1, p.swell ?? 0, p.detail ?? 1);
  const value = sTma * ice * spread;
  return Number.isFinite(value) ? Math.max(value, 0) : 0;
}

export interface WaveSummary {
  /** Altura significativa, m. */
  hs: number;
  /** Periodo de pico, s. */
  tp: number;
  /** Frecuencia angular de pico tras la atenuación por hielo, rad/s. */
  omegaPeak: number;
}

/**
 * Altura significativa (Hs) y periodo de pico (Tp) integrando el espectro numéricamente
 * (regla del trapecio en omega, suma uniforme en theta). No usa FFT ni genera una malla de
 * alturas: es la física de referencia para la ficha informativa y para las pruebas.
 */
export function waveSummary(p: SpectrumParams): WaveSummary {
  const omegaP = peakAngularFrequency(p.windSpeed, p.fetch);
  const omegaMin = Math.max(omegaP * 0.05, 0.02);
  const omegaMax = omegaP * 6 + 0.5;
  const nOmega = 96;
  const nTheta = 32;
  const dOmega = (omegaMax - omegaMin) / nOmega;
  const dTheta = (2 * Math.PI) / nTheta;
  let m0 = 0;
  let peakDensity = -1;
  let omegaAtPeak = omegaP;
  for (let i = 0; i <= nOmega; i++) {
    const omega = omegaMin + i * dOmega;
    const weight = i === 0 || i === nOmega ? 0.5 : 1;
    let sOmega = 0;
    for (let j = 0; j < nTheta; j++) {
      sOmega += directionalSpectrum(omega, j * dTheta, p) * dTheta;
    }
    m0 += sOmega * weight * dOmega;
    if (sOmega > peakDensity) { peakDensity = sOmega; omegaAtPeak = omega; }
  }
  const hs = 4 * Math.sqrt(Math.max(m0, 0));
  const tp = omegaAtPeak > 1e-6 ? (2 * Math.PI) / omegaAtPeak : 0;
  return {
    hs: Number.isFinite(hs) ? hs : 0,
    tp: Number.isFinite(tp) ? tp : 0,
    omegaPeak: omegaAtPeak,
  };
}

/** Preajustes del panel «Fluidos FFT» (viento en m/s, fetch y profundidad en m). */
export const WAVE_PRESETS: Record<string, { label_es: string; label_en: string; windSpeed: number; fetch: number; depth: number; iceFraction: number }> = {
  calma: { label_es: 'Calma polar (5 kt)', label_en: 'Polar calm (5 kt)', windSpeed: 2.6, fetch: 150_000, depth: 2500, iceFraction: 0 },
  mcmurdo: { label_es: 'Brisa de McMurdo (10 kt)', label_en: 'McMurdo breeze (10 kt)', windSpeed: 5.1, fetch: 200_000, depth: 600, iceFraction: 0.1 },
  drake: { label_es: 'Mar del Paso Drake (35 kt)', label_en: 'Drake Passage sea (35 kt)', windSpeed: 18.0, fetch: 600_000, depth: 3400, iceFraction: 0 },
  tormenta: { label_es: 'Tormenta austral (55 kt)', label_en: 'Southern Ocean storm (55 kt)', windSpeed: 28.3, fetch: 800_000, depth: 4000, iceFraction: 0 },
  banquisa: { label_es: 'Banquisa (amortiguado por hielo)', label_en: 'Pack ice (ice-damped)', windSpeed: 9.0, fetch: 100_000, depth: 400, iceFraction: 0.85 },
};
