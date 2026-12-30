// La inclinación debe ser continua, y los errores de cámara deben decir qué hacer.
import assert from 'node:assert/strict';
const { tiltOf, turnDiff, whyNot } = await import('../src/lib/device.ts');
const near = (a, b, e = .01) => assert.ok(Math.abs(a - b) < e, `${a} ≠ ${b}`);
near(tiltOf(30, 0).front, 30); near(tiltOf(0, 20).side, 20); near(tiltOf(0, -20).side, -20);
// Acostado hacia la izquierda (90°): lo que era de frente pasa a ser de lado.
near(tiltOf(15, 0, 90).side, 15); near(tiltOf(0, 15, 90).front, -15);
// Teléfono casi parado: beta pasa de 89 a 91 y gamma salta de 3 a -177. La inclinación no puede saltar. Se prueba con una postura real.
/** De una postura real (matriz) a los ángulos que entrega el navegador, como dice la norma W3C. */
const angles = (up) => { const [x, y, z] = up, beta = Math.asin(Math.max(-1, Math.min(1, y))), g = Math.atan2(-x, z); let b = beta * 180 / Math.PI, c = g * 180 / Math.PI; if (c > 90) { c -= 180; b = 180 - b; } else if (c < -90) { c += 180; b = (b > 0 ? 180 : -180) - b; } return [b > 180 ? b - 360 : b, c]; };
let last = null, jump = 0, raw = 0, lastG = null;
for (let d = 40; d <= 140; d += .5) { const f = d * Math.PI / 180, s = 4 * Math.PI / 180, up = [-Math.sin(s), Math.cos(s) * Math.sin(f), Math.cos(s) * Math.cos(f)], [b, g] = angles(up), t = tiltOf(b, g); assert.ok(Number.isFinite(t.side) && Number.isFinite(t.front)); near(t.side, 4, .1); near(t.front, d, .1); if (last) jump = Math.max(jump, Math.abs(turnDiff(t.front, last.front)), Math.abs(t.side - last.side)); if (lastG !== null) raw = Math.max(raw, Math.abs(g - lastG)); last = t; lastG = g; }
assert.ok(jump < 1, `salto de ${jump}°`); assert.ok(raw > 5, 'la prueba debe pasar por el salto de gamma');
near(turnDiff(-179, 179), 2); near(turnDiff(10, 350), 20);
Object.defineProperty(globalThis, 'navigator', { value: { mediaDevices: { getUserMedia() {} } }, configurable: true });
assert.match(whyNot({ name: 'NotAllowedError' }, true), /permiso/); assert.match(whyNot({ name: 'NotReadableError' }, true), /Otra aplicación/); assert.match(whyNot({ name: 'NotFoundError' }, false), /micrófono/);
Object.defineProperty(globalThis, 'navigator', { value: {}, configurable: true }); assert.match(whyNot({}, true), /WhatsApp/);
console.log(`Equipo: en orden. Con el teléfono parado gamma salta ${raw.toFixed(0)}° y el nácar se mueve ${jump.toFixed(1)}° por paso`);
