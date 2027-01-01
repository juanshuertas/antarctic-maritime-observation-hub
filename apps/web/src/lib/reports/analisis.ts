// SPDX-License-Identifier: AGPL-3.0-or-later
// Las revistas de análisis: escritas a mano, con fuente en cada cifra y cada nota marcada como Hechos, Análisis u Opinión.
// Se abren desde el quiosco (/revistas) y desde «Reportes y revista» del mapa. Para sumar otra, agrégala a ANALISIS.
import type { Analysis } from './analisis-kit';
import { OCEANOPOLITICA } from './analisis-oceanopolitica';

export type { Analysis };
export const ANALISIS: Analysis[] = [OCEANOPOLITICA];
/** Nombres cortos para enlaces con ?tema=. */
export const ANALYSIS_ALIAS: Record<string, string> = { geopolitica: OCEANOPOLITICA.id, 'oceanopolitica-geopolitica': OCEANOPOLITICA.id };
export const analysisById = (id: string) => ANALISIS.find(a => a.id === id) ?? ANALISIS.find(a => a.id === ANALYSIS_ALIAS[id]);
