// SPDX-License-Identifier: AGPL-3.0-or-later
// Compuerta de cuadros: el tiempo no avanza hasta que la imagen siguiente está lista. Mientras tanto se queda la anterior, y no hay parpadeo.
export class FrameGate<T> {
  private ready = new Map<string, T>(); private wait = new Map<string, Promise<T>>(); private room: number;
  constructor(room = 6) { this.room = room; }
  peek(key: string) { return this.ready.get(key); }
  /** Pide un cuadro una sola vez. Un fallo no se guarda: se puede volver a pedir. */
  load(key: string, make: () => Promise<T>): Promise<T> {
    const done = this.ready.get(key); if (done !== undefined) return Promise.resolve(done); const old = this.wait.get(key); if (old) return old;
    const job = make().then(v => { this.ready.set(key, v); while (this.ready.size > this.room) this.ready.delete(this.ready.keys().next().value!); return v; }).finally(() => this.wait.delete(key)); this.wait.set(key, job); return job;
  }
  clear() { this.ready.clear(); }
}
/** Reproduce una lista: cada paso espera a su cuadro y a que pase `hold`. Si uno falla, sigue con el próximo. */
export async function play(keys: string[], load: (key: string) => Promise<unknown>, show: (key: string) => void, hold: number, stop: AbortSignal, sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))) {
  let shown = 0; for (let i = 0; i < keys.length && !stop.aborted; i++) { if (i + 1 < keys.length) void load(keys[i + 1]).catch(() => {}); const [ok] = await Promise.all([load(keys[i]).then(() => true, () => false), shown ? sleep(hold) : Promise.resolve()]); if (stop.aborted) break; if (ok) { show(keys[i]); shown++; } } return shown;
}
