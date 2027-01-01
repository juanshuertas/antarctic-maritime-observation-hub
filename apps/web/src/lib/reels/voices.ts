// SPDX-License-Identifier: AGPL-3.0-or-later
// La voz de Sebastian, frase por frase, grabada con IA a partir de su propia voz y con su permiso.
// Solo están las frases del guion original: el estudio no puede hacerle decir otra cosa.
import type { Beat } from './stories';
interface Bank { voice: string; made: string; closing: string; topics: Record<string, { text: string; file: string }[]> }
let bank: Promise<Bank | null> | null = null;
const clips = new Map<string, Promise<AudioBuffer>>();
export const loadBank = (base: string) => bank ??= fetch(`${base}studio/voz/index.json`).then(r => r.ok ? r.json() as Promise<Bank> : null).catch(() => null);
const clip = (url: string, c: BaseAudioContext) => { if (!clips.has(url)) clips.set(url, fetch(url).then(r => { if (!r.ok) throw new Error(url); return r.arrayBuffer(); }).then(b => c.decodeAudioData(b))); return clips.get(url)!; };
/** Una toma por plano; `null` donde el texto ya no es el que se grabó. */
export async function takesFor(base: string, topic: string, beats: Beat[], c: BaseAudioContext): Promise<{ lines: (AudioBuffer | null)[]; closing: AudioBuffer | null } | null> {
  const b = await loadBank(base), list = b?.topics[topic]; if (!b || !list) return null;
  const lines = await Promise.all(beats.map(q => { const hit = list.find(l => l.text === q.text); return hit ? clip(`${base}studio/voz/${hit.file}`, c) : null; }));
  return { lines, closing: await clip(`${base}studio/voz/${b.closing}`, c).catch(() => null) };
}
/** Lo que tardaría alguien en leerla, para los planos sin toma. */
export const readingTime = (text: string) => .5 + text.split(/\s+/).filter(Boolean).reduce((s, w) => s + .14 + w.length * .045, 0);
