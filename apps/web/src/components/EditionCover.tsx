// SPDX-License-Identifier: AGPL-3.0-or-later
// La portada de verdad, en pequeño: el mismo dibujo que abre la revista, dentro de una sombra para que sus estilos no
// se mezclen con los del sitio. El nácar sigue al teléfono o al puntero (lib/shine.ts).
import { useEffect, useMemo, useRef, useState } from 'react';
import { cover, kitCss, type Photo } from '../lib/reports/edition-kit';
import { faceOf, topicById, weekOf } from '../lib/reports/edition';
import { nacre, photos } from '../lib/reports/edition-web';
import { startShine } from '../lib/shine';

const BASE = import.meta.env.BASE_URL, WIDE = 210 / 25.4 * 96;
export default function EditionCover({ id, seed = 1, title = '', week = weekOf(new Date()) }: { id: string; seed?: number; title?: string; week?: string }) {
  const host = useRef<HTMLDivElement>(null), root = useRef<ShadowRoot | null>(null), [list, setList] = useState<Photo[] | null>(null), [plate, setPlate] = useState(''), t = id === 'semanal' ? null : topicById(id);
  useEffect(() => { startShine(); let on = true; void photos().then(p => on && setList(p)).catch(() => on && setList([])); void nacre(t?.nacre ?? 1).then(u => on && setPlate(u)); return () => { on = false; }; }, [t]);
  const html = useMemo(() => { if (!list?.length) return ''; const num = Number(week.slice(-2));
    if (!t) { const p = list.filter(q => q.tema === 'semanal')[num % 2]; return cover('suelo', { ...p, src: BASE + p.archivo }, { title: `Semana ${num}`, kicker: 'La semana en el hielo', issue: week.slice(0, 4), by: `Foto: ${p.autor}, Unsplash`, hooks: ['Puras gráficas. Tres frases y ya.'] }); }
    const f = faceOf(t, week, seed, list); return cover(f.kind, { ...f.photo, src: BASE + f.photo.archivo }, { title: title || f.title, kicker: t.kicker, issue: `N.º ${num}, ${week.slice(0, 4)}`, by: `${f.photo.pre ?? 'Foto'}: ${f.photo.autor}${/unsplash/.test(f.photo.enlace) ? ', Unsplash' : ''}`, hooks: [t.note], big: [`N.º ${num}`, t.note] }); }, [list, t, week, seed, title]);
  useEffect(() => {
    if (!host.current) return; root.current ??= host.current.attachShadow({ mode: 'open' }); const tone = t?.tone ?? { bg: '#edf2fb', ink: '#000078', a: '#e4154c', b: '#0071bb', c: '#ffc30c' };
    // La letra ya está cargada en la página: aquí no se repite.
    root.current.innerHTML = `<style>${kitCss(tone, '', plate).replace(/@font-face\{[^}]*\}|@page\{[^}]*\}|html\{[^}]*\}|body\{[^}]*\}|@media screen[^{]*\{\.ed\{[^}]*\}\}/g, '')}:host{display:block}.ed{--gx:calc(var(--x,0)*2);--gy:calc(var(--y,0)*2);margin:0!important;transform-origin:0 0;transform:scale(var(--s,.3))}</style>${html}`;
    const fit = () => host.current?.style.setProperty('--s', String(host.current.clientWidth / WIDE)); fit(); const w = new ResizeObserver(fit); w.observe(host.current); return () => w.disconnect();
  }, [html, plate, t]);
  return <div ref={host} className="edition-cover" aria-hidden="true" style={{ background: t?.tone.bg ?? '#000078' }} />;
}
