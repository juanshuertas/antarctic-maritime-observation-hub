// SPDX-License-Identifier: AGPL-3.0-or-later
// Logros: se ganan mirando, comprobando y registrando bien. Se guardan en este navegador. No premian
// acercarse a la fauna ni hacer muchos registros, no hay ranking y no se pierden por faltar un día.
export interface Goal { id: string; name: string; how: string; points: number; group: 'Mirar' | 'Registrar' | 'Comprobar' | 'Contar'; need?: number; secret?: boolean }
export const GOALS: Goal[] = [
  { id: 'mapa', name: 'Primera mirada', how: 'Abre el mapa', points: 5, group: 'Mirar' },
  { id: 'capas', name: 'Diez capas', how: 'Enciende diez capas distintas', points: 20, group: 'Mirar', need: 10 },
  { id: 'canales', name: 'Zapping', how: 'Mira cinco canales de OLEA TV', points: 15, group: 'Mirar', need: 5 },
  { id: 'orbita', name: 'En órbita', how: 'Abre la Tierra en 3D', points: 10, group: 'Mirar' },
  { id: 'puente', name: 'Capitán por un rato', how: 'Entra a la vista de puente', points: 10, group: 'Mirar' },
  { id: 'fondo', name: 'Tocar fondo', how: 'Recorre entero un tramo del fondo marino', points: 30, group: 'Mirar' },
  { id: 'doce', name: 'Del Caribe al hielo', how: 'Conoce las expediciones de Colombia', points: 10, group: 'Mirar' },
  { id: 'registro', name: 'Ojos en el sur', how: 'Haz tu primer registro', points: 25, group: 'Registrar' },
  { id: 'nitida', name: 'Pulso firme', how: 'Registra una foto con buena luz y nitidez', points: 15, group: 'Registrar' },
  { id: 'lugar', name: 'Aquí fue', how: 'Registra algo con el lugar puesto', points: 15, group: 'Registrar' },
  { id: 'sur60', name: 'Más allá del 60', how: 'Registra con GPS al sur de 60° S', points: 60, group: 'Registrar' },
  { id: 'pasaporte', name: 'Con nombre propio', how: 'Pon tu nombre en el pasaporte', points: 10, group: 'Comprobar' },
  { id: 'verifica', name: 'Confía, pero verifica', how: 'Comprueba una firma', points: 25, group: 'Comprobar' },
  { id: 'fuentes', name: '¿Quién lo dice?', how: 'Abre los datos y su procedencia', points: 15, group: 'Comprobar' },
  { id: 'uv', name: 'Luz negra', how: 'Hay algo escondido en tu pasaporte', points: 20, group: 'Comprobar', secret: true },
  { id: 'cerca', name: 'Buen ojo', how: 'Acierta una pregunta con menos de 20 % de error', points: 25, group: 'Contar' },
  { id: 'siete', name: 'Siete días de curiosidad', how: 'Responde en siete días distintos, seguidos o no', points: 40, group: 'Contar', need: 7 },
  { id: 'revista', name: 'Extra, extra', how: 'Arma tu primera revista', points: 25, group: 'Contar' },
  { id: 'lamina', name: 'Cuélgalo', how: 'Descarga una lámina hecha con datos', points: 15, group: 'Contar' },
  { id: 'despierta', name: 'Está vivo', how: 'Despierta una lámina con la cámara', points: 20, group: 'Mirar' },
  { id: 'viva', name: 'Una base en el bolsillo', how: 'Adopta una base con tu tarjeta', points: 20, group: 'Comprobar' },
  { id: 'postal', name: 'Desde el sur, con cariño', how: 'Comparte una postal', points: 10, group: 'Contar' },
  { id: 'accion', name: 'Manos a la obra', how: 'Haz una acción y márcala', points: 15, group: 'Contar' },
  { id: 'fiesta', name: 'Pista de hielo', how: 'Se escucha música cerca del hielo', points: 15, group: 'Contar', secret: true },
];
const KEY = 'olea:logros:v1';
export interface Progress { won: Record<string, string>; seen: Record<string, string[]>; days: string[]; answers: Record<string, number> }
export function progress(): Progress { try { const p = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return { won: p.won ?? {}, seen: p.seen ?? {}, days: p.days ?? [], answers: p.answers ?? {} }; } catch { return { won: {}, seen: {}, days: [], answers: {} }; } }
const keep = (p: Progress) => { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* sin guardar */ } };
/** Apunta un avance. `item` distingue lo que se cuenta: la capa, el canal o el día. */
export function earn(id: string, item?: string) {
  const goal = GOALS.find(g => g.id === id); if (!goal) return; const p = progress(); if (p.won[id]) return;
  if (goal.need) { const list = p.seen[id] ??= []; if (item && !list.includes(item)) list.push(item); if (list.length < goal.need) { keep(p); return; } }
  p.won[id] = new Date().toISOString(); keep(p); if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('olea:logro', { detail: goal }));
}
export const points = (p: Progress) => GOALS.reduce((n, g) => n + (p.won[g.id] ? g.points : 0), 0);
export const RANKS: [number, string][] = [[0, 'Recién llegado'], [40, 'Vigía'], [110, 'Ayudante de campo'], [210, 'Cartógrafo'], [320, 'Invernante']];
export const rank = (n: number) => { const i = RANKS.filter(r => r[0] <= n).length - 1; return { name: RANKS[i][1], from: RANKS[i][0], next: RANKS[i + 1] as [number, string] | undefined }; };
export function answer(key: string, guess: number, day = new Date().toLocaleDateString('sv')) { const p = progress(); p.answers[`${day}:${key}`] = guess; if (!p.days.includes(day)) p.days.push(day); keep(p); earn('siete', day); }
