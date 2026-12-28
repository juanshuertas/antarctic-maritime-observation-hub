// SPDX-License-Identifier: AGPL-3.0-or-later
// La luz del nácar. En el teléfono la mueve la inclinación; en el computador, el puntero.
// Deja --x, --y (de -0,5 a 0,5), --h, --gx y --gy en la raíz: cualquier hoja de estilo las usa.
type Motion = typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> };
let on = false;
export function startShine() {
  if (on || typeof window === 'undefined') return; on = true;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)'), root = document.documentElement.style; let x = 0, y = 0, X = 0, Y = 0, frame = 0, base: [number, number] | null = null;
  const put = () => {
    x += (X - x) * .14; y += (Y - y) * .14; frame = Math.abs(X - x) + Math.abs(Y - y) > .002 ? requestAnimationFrame(put) : 0;
    root.setProperty('--x', x.toFixed(3)); root.setProperty('--y', y.toFixed(3)); root.setProperty('--h', `${Math.round((x + y) * 170)}deg`); root.setProperty('--gx', `${((x + .5) * 100).toFixed(1)}%`); root.setProperty('--gy', `${((y + .5) * 100).toFixed(1)}%`);
  };
  const aim = (a: number, b: number) => { if (still.matches || document.hidden) return; X = Math.max(-.5, Math.min(.5, a)); Y = Math.max(-.5, Math.min(.5, b)); if (!frame) frame = requestAnimationFrame(put); };
  const tilt = (e: DeviceOrientationEvent) => {
    if (e.gamma === null || e.beta === null) return; const turn = (screen.orientation?.angle ?? 0) * Math.PI / 180, a = e.gamma * Math.cos(turn) + e.beta * Math.sin(turn), b = e.beta * Math.cos(turn) - e.gamma * Math.sin(turn);
    // El centro es como cada quien sostiene el teléfono, y se acomoda despacio.
    base = base ? [base[0] + (a - base[0]) * .004, base[1] + (b - base[1]) * .004] : [a, b]; aim((a - base[0]) / 44, (b - base[1]) / 44);
  };
  addEventListener('deviceorientation', tilt); addEventListener('pointermove', e => { if (e.pointerType === 'mouse') aim(e.clientX / innerWidth - .5, e.clientY / innerHeight - .5); }, { passive: true });
  // iPhone pide permiso, y solo lo acepta después de un toque sobre algo de nácar.
  const ask = (e: Event) => { const D = window.DeviceOrientationEvent as Motion | undefined; if (!D?.requestPermission) { removeEventListener('click', ask, true); return; } if (!(e.target as Element | null)?.closest?.('[data-nacar]')) return; removeEventListener('click', ask, true); void D.requestPermission().catch(() => {}); };
  addEventListener('click', ask, true);
}
