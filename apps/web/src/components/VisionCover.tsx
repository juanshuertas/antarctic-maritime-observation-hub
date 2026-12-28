// SPDX-License-Identifier: AGPL-3.0-or-later
// Portada en miniatura de una revista. La usan la biblioteca y el Centro de Reportes.
import '../pages/library.css';
import { LOGO_BOX, MARK, WORD } from '../lib/brand';
import type { Vision } from '../lib/reports/magazine';

const TONES: [string, string, string][] = [['#000078', '#e4154c', '#fff'], ['#0071bb', '#ffc30c', '#000078'], ['#e4154c', '#000078', '#fff'], ['#9a166f', '#ffc30c', '#000078'], ['#2f6d12', '#ffc30c', '#000078'], ['#ffc30c', '#000078', '#fff']];
/** Un recorte distinto del mismo relieve para cada portada. */
const crop = (i: number) => ({ backgroundPosition: `${(i * 37 + 12) % 100}% ${(i * 61 + 8) % 100}%`, backgroundSize: `${230 + i % 4 * 55}%` });
export default function VisionCover({ v, i, title }: { v: Vision; i: number; title?: string }) {
  const [a, b, ink] = TONES[i % TONES.length], words = (title || v.title).split(' '), half = Math.ceil(words.length / 2);
  return <div className="cover" style={{ background: a, color: a === '#ffc30c' ? '#000078' : '#fff' }}><i style={{ backgroundImage: `url(${import.meta.env.BASE_URL}data/science/antartida_hielo.webp)`, ...crop(i) }} /><svg viewBox={LOGO_BOX} aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d={MARK} /><path fill="currentColor" d={WORD} /></svg><small>{v.name}</small><h3><span style={{ background: b, color: ink }}>{words.slice(0, half).join(' ')}</span>{words.length > 1 && <span style={{ background: '#fff', color: '#000078' }}>{words.slice(half).join(' ')}</span>}</h3></div>;
}
