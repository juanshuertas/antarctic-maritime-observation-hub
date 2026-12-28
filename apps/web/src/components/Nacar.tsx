// SPDX-License-Identifier: AGPL-3.0-or-later
// Superficie de nácar: la textura cambia de tono y un brillo la cruza con la inclinación del teléfono.
import { TEXTURES, texture } from '../lib/art';
import './nacar.css';
type Kind = typeof TEXTURES[number][0];
const made = new Map<string, string>();
const url = (kind: Kind, seed: number) => { const k = kind + seed; if (!made.has(k)) made.set(k, `url("data:image/svg+xml,${encodeURIComponent(texture(kind, seed, 600))}")`); return made.get(k)!; };
export default function Nacar({ kind = 'marea', seed = 5, size = 420, className = '' }: { kind?: Kind; seed?: number; size?: number; className?: string }) {
  return <span className={`nacar-luz ${className}`} data-nacar aria-hidden="true"><i style={{ backgroundImage: url(kind, seed), backgroundSize: `${size}px` }} /><i /><i /></span>;
}
