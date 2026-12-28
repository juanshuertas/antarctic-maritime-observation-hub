// SPDX-License-Identifier: AGPL-3.0-or-later
// La paleta de OLEA. brand/build.py escribe los mismos valores en marca/colores.css.
export interface Tone { id: string; name: string; hex: string; use: string }
export const BASE: Tone[] = [
  { id: 'noche', name: 'Noche polar', hex: '#000078', use: 'El color de OLEA' }, { id: 'azul', name: 'Océano', hex: '#0071bb', use: 'El mar' }, { id: 'rojo', name: 'Alerta', hex: '#e4154c', use: 'Lo urgente' },
  { id: 'amarillo', name: 'Maíz', hex: '#ffc30c', use: 'Preguntas' }, { id: 'verde', name: 'Ladera', hex: '#71b03c', use: 'Lo hecho' }, { id: 'violeta', name: 'Mora', hex: '#9a166f', use: 'Firmar' }];
export const COLOMBIA: Tone[] = [
  { id: 'naranja', name: 'Guacamaya', hex: '#f26a1b', use: 'Movimiento y objetos' }, { id: 'rosa', name: 'Cattleya', hex: '#ef7fae', use: 'Personas' }, { id: 'esmeralda', name: 'Esmeralda', hex: '#00845c', use: 'Vida y conservación' }, { id: 'cafe', name: 'Café', hex: '#6b3a21', use: 'Archivo e historia' }];
export const ANTARTIDA: Tone[] = [
  { id: 'turquesa', name: 'Grieta', hex: '#12a7a7', use: 'Hielo y profundidad' }, { id: 'hielo', name: 'Hielo', hex: '#cfe8f5', use: 'Fondos' }, { id: 'kril', name: 'Kril', hex: '#ff8a73', use: 'Pesca y alimento' }, { id: 'aurora', name: 'Aurora', hex: '#b9a5ee', use: 'Cielo y satélites' }];
export const HEX = Object.fromEntries([...BASE, ...COLOMBIA, ...ANTARTIDA].map(t => [t.id, t.hex])) as Record<string, string>;
const light = (hex: string) => { const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; };
export const contrast = (a: string, b: string) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
/** Letra que se lee sobre un fondo: azul noche o blanco, la que más contraste dé. */
export const inkOn = (hex: string) => contrast(hex, '#ffffff') >= contrast(hex, '#000078') ? '#ffffff' : '#000078';
