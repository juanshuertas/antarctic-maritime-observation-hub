// SPDX-License-Identifier: AGPL-3.0-or-later
// La banda sonora se compone aquí, con osciladores y ruido. No hay muestras ni canciones de nadie.
// Los golpes no son de adorno: suenan cuando un bloque choca o el témpano cae al agua en la simulación.
import { PULSE, type Stage } from './director';
import { random } from './physics';
export const MOODS = [['calma', 'Calma', 'Calm'], ['pulso', 'Pulso', 'Pulse'], ['nada', 'Sin música', 'No music']] as const;
export type Mood = (typeof MOODS)[number][0];
const RATE = 48000, hz = (n: number) => 440 * 2 ** ((n - 69) / 12);
const CHORDS = [[50, 57, 62, 65, 69], [46, 53, 58, 62, 65], [53, 60, 65, 69, 72], [48, 55, 60, 64, 67]]; // re menor, si bemol, fa, do

export async function score(stage: Stage, mood: Mood, seed: number, voice: AudioBuffer | null, level = .8): Promise<AudioBuffer> {
  const end = stage.length, c = new OfflineAudioContext(2, Math.ceil(end * RATE), RATE), f = random(seed + 71), out = c.createGain(), music = c.createGain(), fx = c.createGain(), glue = c.createDynamicsCompressor(); glue.threshold.value = -14; glue.ratio.value = 3; out.connect(glue).connect(c.destination); music.connect(out); fx.connect(out); fx.gain.value = (voice ? .2 : .5) * level;
  music.gain.value = (voice ? .15 : .62) * level; out.gain.setValueAtTime(1, Math.max(0, end - .7)); out.gain.linearRampToValueAtTime(.0001, end);
  const noise = c.createBuffer(1, RATE * 2, RATE), d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = f() * 2 - 1;
  const tone = (to: AudioNode, type: OscillatorType, freq: number, t: number, len: number, gain: number, attack = .005, glide = 0) => { if (t >= end || t < 0) return; if (voice) attack = Math.max(attack, .03); const o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); if (glide) o.frequency.exponentialRampToValueAtTime(glide, t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(to); o.start(t); o.stop(t + len + .02); };
  const hiss = (t: number, len: number, freq: number, q: number, gain: number, sweep = 0, attack = .004) => { if (t >= end || t < 0 || voice) return; /* con voz, nada de soplidos: se oyen como interferencia */ const s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = noise; b.type = 'bandpass'; b.frequency.setValueAtTime(freq, t); if (sweep) b.frequency.exponentialRampToValueAtTime(sweep, t + len); b.Q.value = q; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(b).connect(g).connect(fx); s.start(t, f() * 1.2); s.stop(t + len + .02); };
  if (mood !== 'nada') {
    const echo = c.createDelay(1), back = c.createGain(), wet = c.createGain(); echo.delayTime.value = PULSE * .75; back.gain.value = .38; wet.gain.value = .4; echo.connect(back).connect(echo); echo.connect(wet).connect(music); const pluck = c.createGain(); pluck.connect(music); pluck.connect(echo);
    const pad = c.createBiquadFilter(); pad.type = 'lowpass'; pad.frequency.setValueAtTime(500, 0); pad.frequency.linearRampToValueAtTime(2100, end * .8); pad.connect(music);
    const beats = Math.ceil(end / PULSE); for (let b = 0; b < beats; b += 4) { const chord = CHORDS[b / 4 % 4 | 0], t = b * PULSE; for (const [i, n] of chord.entries()) for (const cents of [-6, 6]) tone(pad, 'sawtooth', hz(n) * 2 ** (cents / 1200), t, PULSE * 4.6, .032 - i * .003, .22); tone(music, 'sine', hz(chord[0] - 12), t, PULSE * 3.8, .3, .02); }
    for (let b = 0; b < beats; b++) { const chord = CHORDS[(b / 4 | 0) % 4], t = b * PULSE; for (let s = 0; s < 4; s++) if (mood === 'pulso' || s % 2 === 0) { if (f() < .18) continue; tone(pluck, 'triangle', hz(chord[Math.floor(f() * 5)] + (f() < .4 ? 24 : 12)), t + s * PULSE / 4, .32, .1 + (s ? 0 : .04)); }
      if (mood === 'pulso') { tone(music, 'sine', 128, t, .26, voice ? .3 : .62, .002, 42); if (b % 2) hissTo(t, .13, 1900, .7, .2); hissTo(t + PULSE / 2, .05, 8200, 1.2, .13); } else if (b % 2 === 0) tone(music, 'sine', 92, t, .4, .32, .004, 40); }
    function hissTo(t: number, len: number, freq: number, q: number, gain: number) { hiss(t, len, freq, q, gain); }
  }
  stage.shots.forEach((s, i) => { if (i) { hiss(s.t0 - .22, .34, 500, .8, .5, 5200, .2); tone(fx, 'sine', 74, s.t0, .5, .7, .004, 36); } for (const q of s.cuts.slice(1)) hiss(q - .06, .16, 2600, .8, .2, 700, .05); });
  let last = -1; for (const h of voice ? [] : stage.sounds()) { if (h.t - last < .035) continue; last = h.t; const v = Math.min(1, h.v / 12); if (h.kind === 'agua') { hiss(h.t, .9, 900, .5, .8, 260, .02); tone(fx, 'sine', 80, h.t, .5, .5, .01, 44); } else if (h.kind === 'pin') tone(fx, 'triangle', hz([74, 77, 81, 86][Math.floor(f() * 4)]), h.t, .16, .16); else { hiss(h.t, .05 + v * .07, 2300 + f() * 1800, 5, .35 + v * .6); tone(fx, 'triangle', 420 + f() * 380, h.t, .06, .25 * v + .05, .001, 190); tone(fx, 'sine', 105 - v * 30, h.t, .14, .45 * v, .002, 48); } }
  // Firma sonora: cuatro notas que suben con el logo.
  if (mood !== 'nada') { [62, 69, 74, 81].forEach((n, i) => { tone(fx, 'triangle', hz(n), stage.body + .05 + i * .11, 1.6, .3, .004); tone(fx, 'sine', hz(n + 12), stage.body + .05 + i * .11, 1.1, .12, .004); }); hiss(stage.body - .3, .6, 400, .7, .4, 6000, .25); }
  if (voice) { const s = c.createBufferSource(), hp = c.createBiquadFilter(), g = c.createGain(); s.buffer = voice; hp.type = 'highpass'; hp.frequency.value = 85; g.gain.value = 1.5; /* La voz no pasa por el compresor de la música: el bombo la hacía temblar. */ s.connect(hp).connect(g).connect(c.destination); s.start(0); }
  // Volumen parejo entre reels: sube hasta el nivel de las redes y redondea los picos en vez de cortarlos.
  const done = await c.startRendering(), sides = [0, 1].map(i => done.getChannelData(i)); let sum = 0; for (const s of sides) for (const v of s) sum += v * v; const rms = Math.sqrt(sum / (2 * done.length)), gain = rms > 1e-5 ? Math.min(6, .135 / rms) : 1; if (voice) { let top = 0; for (const s of sides) for (const v of s) top = Math.max(top, Math.abs(v)); const clean = Math.min(gain, .9 / (top || 1)); for (const s of sides) for (let i = 0; i < s.length; i++) s[i] *= clean; return done; }
  for (const s of sides) for (let i = 0; i < s.length; i++) s[i] = Math.tanh(s[i] * gain) * .92; return done;
}
/** Pone cada toma de voz donde empieza su plano; una toma de más va sobre el logo. */
export function join(takes: (AudioBuffer | null | undefined)[], stage: Stage): AudioBuffer {
  const out = new AudioBuffer({ length: Math.ceil(stage.length * RATE), sampleRate: RATE, numberOfChannels: 1 }), d = out.getChannelData(0);
  takes.forEach((b, i) => { if (!b) return; const at = Math.round((i < stage.shots.length ? stage.shots[i].t0 + .1 : stage.body + .35) * RATE), s = b.getChannelData(0), k = b.sampleRate / RATE; for (let j = 0; at + j < d.length && j * k < s.length - 1; j++) { const p = j * k, q = Math.floor(p); d[at + j] += s[q] + (s[q + 1] - s[q]) * (p - q); } }); return out;
}
