// SPDX-License-Identifier: AGPL-3.0-or-later
// Cómo se dibujan los aviones: cuando varios caen en el mismo sitio de la pantalla se muestra uno,
// con su rumbo real, y cuántos hay. Al acercar se separan. No se mueve ni se quita ninguna posición.

export interface Flock<T> { lead: T; all: T[] }

/** Agrupa lo que no cabe separado en pantalla: `wide` × `tall` son metros del plano. El orden de entrada decide quién encabeza. */
export function flocks<T extends { at: [number, number] }>(items: T[], wide: number, tall: number): Flock<T>[] {
  const cells = new Map<string, Flock<T>[]>(), out: Flock<T>[] = [];
  for (const item of items) {
    const [x, y] = item.at, i = Math.floor(x / wide), j = Math.floor(y / tall);
    let best: Flock<T> | null = null, near = 1;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const f of cells.get(`${i + a},${j + b}`) ?? []) {
      const d = Math.hypot((f.lead.at[0] - x) / wide, (f.lead.at[1] - y) / tall); if (d < near) { near = d; best = f; }
    }
    if (best) { best.all.push(item); continue; }
    const made = { lead: item, all: [item] }, key = `${i},${j}`; out.push(made);
    const cell = cells.get(key); if (cell) cell.push(made); else cells.set(key, [made]);
  }
  return out;
}
