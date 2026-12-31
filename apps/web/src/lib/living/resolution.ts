// SPDX-License-Identifier: AGPL-3.0-or-later
// Resolución que se adapta al equipo. Si los cuadros tardan más de lo que da un movimiento fluido, se dibujan
// menos píxeles; si sobra tiempo, vuelven poco a poco hasta la nitidez completa de la pantalla. Cambia la
// nitidez, nunca los datos ni lo que se muestra.

/** Milisegundos por cuadro por encima de los cuales se baja (≈ 40 fps) y por debajo de los cuales se sube (≈ 55 fps). */
const SLOW = 25, FAST = 18;

export class Resolution {
  /** Píxeles de dibujo por píxel CSS, entre `low` y `high`. */
  value: number;
  private pace = 16.7; private since = 0; private calm = 0;
  readonly high: number; readonly low: number;
  constructor(high: number, low: number) { this.high = high; this.low = low; this.value = high; }

  /**
   * Cuenta un cuadro. Devuelve true cuando conviene cambiar la resolución (y `value` ya cambió).
   * Se mira una vez por segundo y se deja asentar dos segundos después de cada cambio, para no oscilar.
   */
  tick(ms: number): boolean {
    if (!(ms > 0) || ms > 250) return false; // pestaña dormida o pausa larga: no es el ritmo del dibujo
    this.pace += (ms - this.pace) * .08; this.since += ms;
    if (this.since < 1000) return false;
    this.since = 0;
    if (this.pace > SLOW && this.value > this.low) { this.set(Math.max(this.low, this.value * .8)); return true; }
    this.calm = this.pace < FAST ? this.calm + 1 : 0;
    if (this.calm >= 3 && this.value < this.high) { this.set(Math.min(this.high, this.value * 1.12)); return true; }
    return false;
  }
  private set(v: number) { this.value = Math.round(v * 100) / 100; this.since = -1000; this.calm = 0; this.pace = 16.7; }
}
