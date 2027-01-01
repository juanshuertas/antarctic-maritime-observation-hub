// SPDX-License-Identifier: AGPL-3.0-or-later
// El estante de las revistas de análisis: la portada de verdad, en pequeño (como EditionCover), y al tocarla se abre.
// Lo usan el quiosco (/revistas) y «Reportes y revista» del mapa.
import { useEffect, useRef, useState } from 'react';
import { cover, kitCss, type Photo } from '../lib/reports/edition-kit';
import { ANALISIS, type Analysis } from '../lib/reports/analisis';
import { nacre, photos } from '../lib/reports/edition-web';
import { startShine } from '../lib/shine';

const BASE = import.meta.env.BASE_URL, WIDE = 210 / 25.4 * 96;
function AnalysisCover({ a }: { a: Analysis }) {
  const host = useRef<HTMLDivElement>(null), root = useRef<ShadowRoot | null>(null), [face, setFace] = useState<Photo | null>(null), [plate, setPlate] = useState('');
  useEffect(() => { startShine(); let on = true; void photos().then(list => on && setFace(list.find(p => p.archivo.endsWith(`/${a.photos[0]}.webp`)) ?? list[0] ?? null)).catch(() => undefined); void nacre(a.nacre).then(u => on && setPlate(u)); return () => { on = false; }; }, [a]);
  useEffect(() => {
    if (!host.current || !face) return; root.current ??= host.current.attachShadow({ mode: 'open' });
    const html = cover(a.cover, { ...face, src: BASE + face.archivo }, { title: a.title, kicker: a.kicker, issue: a.issue, by: `${face.pre ?? 'Foto'}: ${face.autor}${/unsplash/.test(face.enlace) ? ', Unsplash' : ''}`, hooks: a.hooks });
    root.current.innerHTML = `<style>${kitCss(a.tone, '', plate).replace(/@font-face\{[^}]*\}|@page\{[^}]*\}|html\{[^}]*\}|body\{[^}]*\}|@media screen[^{]*\{\.ed\{[^}]*\}\}/g, '')}:host{display:block}.ed{--gx:calc(var(--x,0)*2);--gy:calc(var(--y,0)*2);margin:0!important;transform-origin:0 0;transform:scale(var(--s,.3))}</style>${html}`;
    const fit = () => host.current?.style.setProperty('--s', String(host.current.clientWidth / WIDE)); fit(); const w = new ResizeObserver(fit); w.observe(host.current); return () => w.disconnect();
  }, [a, face, plate]);
  return <div ref={host} className="edition-cover" aria-hidden="true" style={{ background: a.tone.bg, position: 'relative', aspectRatio: '210 / 297', overflow: 'hidden', borderRadius: 4 }} />;
}

/** Las portadas en fila. `open` recibe el id de la revista; con `pdf`, cada una lleva su botón de descarga. */
export default function AnalysisShelf({ open, pdf, busy = false, className = 'covers racks' }: { open: (id: string) => void; pdf?: (id: string) => void; busy?: boolean; className?: string }) {
  return <ul className={className} aria-label="Revistas de análisis">{ANALISIS.map(a => <li key={a.id}><button type="button" disabled={busy} onClick={() => open(a.id)} aria-label={`Abrir la revista ${a.name}: ${a.title}`}><AnalysisCover a={a} /><b>{a.name}</b></button>{pdf && <button type="button" className="reports-do" disabled={busy} onClick={() => pdf(a.id)}>Descargar PDF</button>}</li>)}</ul>;
}
