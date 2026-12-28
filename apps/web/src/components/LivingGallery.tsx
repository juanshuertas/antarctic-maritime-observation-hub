// SPDX-License-Identifier: AGPL-3.0-or-later
// Galería: cuadros de fluidos, expediciones, mares y relieves en un solo lugar.
import { useEffect, useRef, useState } from 'react';
import { INKS, VIEWS, WORKS, plate, prepare, type Medium, type Work } from '../lib/living/painting';
import { formatTime } from '../lib/living/catalog';
import { code, codeBox, liveUrl } from '../lib/art';
import { download, pdf, sheet } from '../lib/pdf';

const BASE = import.meta.env.BASE_URL, ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
export const COLAB_ART = 'https://colab.research.google.com/github/juanshuertas/antarctic-maritime-observation-hub/blob/main/notebooks/OLEA_obras_y_renders.ipynb';
const SEAS: [string, string, string][] = [['peninsula', 'charcoal', 'Península y Livingston'], ['gerlache', 'slate', 'Estrecho de Gerlache'], ['shetland', 'umber', 'Shetland del Sur'], ['ross', 'slate', 'Mar de Ross'], ['weddell', 'alabaster', 'Mar de Weddell'], ['cap', 'umber', 'Todo el casquete']];
const save = (c: HTMLCanvasElement, name: string) => c.toBlob(b => { if (!b) return; const u = URL.createObjectURL(b), a = document.createElement('a'); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 9000); }, 'image/png');

function Painter({ work, english, back }: { work: Work; english: boolean; back: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null), t = (es: string, en: string) => (english ? en : es);
  const [w, setW] = useState(work), [info, setInfo] = useState({ source: '', time: '' }), [busy, setBusy] = useState(t('Pintando…', 'Painting…'));
  useEffect(() => {
    let gone = false, frame = 0; setBusy(t('Pintando…', 'Painting…'));
    prepare(canvas.current!, w, 1400).then(p => { if (gone) return; setInfo({ source: p.source, time: p.time }); const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches, go = () => { if (gone) return; if (p.step(still ? 1e6 : 140)) frame = requestAnimationFrame(go); else setBusy(''); }; go(); }).catch(() => { if (!gone) setBusy(t('No se pudieron cargar los datos.', 'The data could not be loaded.')); });
    return () => { gone = true; cancelAnimationFrame(frame); };
  }, [w]); // eslint-disable-line react-hooks/exhaustive-deps
  const title = w.view === work.view && w.medium === work.medium ? work.title : VIEWS[w.view].name;
  const big = async () => { setBusy(t('Preparando la lámina…', 'Preparing the plate…')); await new Promise(r => setTimeout(r, 40)); const c = document.createElement('canvas'), p = await prepare(c, w, 3600); p.step(1e6); save(plate(c, title, [`${p.source}. ${formatTime(p.time)}`, `OLEA · Juan Sebastian Huertas Olea · semilla ${w.seed} · tinta ${INKS[w.ink].name}`], INKS[w.ink].ground), `OLEA_${w.view}_${w.medium}_${w.ink}_${w.seed}.png`); setBusy(''); };
  const pick = (label: string, value: string, list: [string, string][], set: (v: string) => void) => <label>{label}<select value={value} onChange={e => set(e.target.value)}>{list.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>;
  return <div className="art-one"><div className="art-frame"><canvas ref={canvas} role="img" aria-label={title} /></div><section>
    <button type="button" className="living-all" onClick={back}>{t('Toda la galería', 'Whole gallery')}</button><h3>{title}</h3>
    <p>{t('Cada trazo sigue el dato: hacia dónde y qué tan rápido se mueve el agua o el aire. El color y el papel son de la obra.', 'Every stroke follows the data: where and how fast water or air moves. Colour and paper belong to the artwork.')}</p>
    {pick(t('Fluido', 'Fluid'), w.medium, [['corriente', t('Corriente del mar', 'Sea current')], ['viento', t('Viento', 'Wind')]], v => setW({ ...w, medium: v as Medium }))}
    {pick(t('Lugar', 'Place'), w.view, Object.entries(VIEWS).map(([k, v]) => [k, v.name]), v => setW({ ...w, view: v }))}
    {pick(t('Tinta', 'Ink'), w.ink, Object.entries(INKS).map(([k, v]) => [k, v.name]), v => setW({ ...w, ink: v }))}
    <div className="living-buttons"><button type="button" onClick={() => setW({ ...w, seed: Math.floor(Math.random() * 99999) })}>{t('Otra versión', 'Another version')}</button><button type="button" className="living-main" disabled={!!busy} onClick={() => void big()}>{t('Descargar lámina 4K', 'Download 4K plate')}</button></div>
    <p role="status" className="living-source">{busy || `${info.source}. ${formatTime(info.time)}`}</p></section></div>;
}

export default function LivingGallery({ english, first, open, hall, close }: { english: boolean; first?: string; open: (query: string) => void; hall: () => void; close: () => void }) {
  const t = (es: string, en: string) => (english ? en : es), [work, setWork] = useState<Work | null>(WORKS.find(w => w.id === first) ?? null), [making, setMaking] = useState('');
  // Afiche con código: al apuntarle con la cámara, la obra 4D corre encima del papel (página /viva).
  const take = async (image: string, name: string, live: string) => { setMaking(image); const b = codeBox('afiche'); try { download(pdf([await sheet(`<svg viewBox="0 0 1000 1400"><rect width="1000" height="1400" fill="#05050f"/><image href="${BASE}studio/galeria/${image}.webp" width="1000" height="1130" preserveAspectRatio="xMidYMid slice"/><text x="56" y="1250" font-size="${Math.min(84, 1500 / Math.max(12, name.length))}" font-weight="800" fill="#fff">${name}</text><text x="56" y="1306" font-size="26" fill="#dfe3ff">Apunta con la cámara: la obra se mueve</text>${code(liveUrl({ e: live }), b.x, b.y, b.s)}</svg>`, [500, 700], 150)], `${name} · OLEA`), `OLEA_viva_${image}.pdf`); } catch { /* el botón vuelve a su texto */ } setMaking(''); };
  const card = (key: string, image: string, name: string, note: string, act: () => void, live?: string) => <li key={key}><button type="button" onClick={act}><img src={`${BASE}studio/galeria/${image}.webp`} alt="" loading="lazy" /><b>{name}</b><small>{note}</small></button>{live && <button type="button" className="art-print" onClick={() => void take(image, name, live)}>{making === image ? t('Preparando…', 'Preparing…') : t('Lámina que se mueve', 'Print that moves')}</button>}</li>;
  return <div className="living-data art" role="dialog" aria-modal="true" aria-label={t('Galería', 'Gallery')} onKeyDown={e => { if (e.key === 'Escape') close(); }}>
    <header><h2>{t('Obras de OLEA', 'OLEA artworks')}</h2><button type="button" onClick={hall}>{t('Entrar a la sala', 'Enter the hall')}</button><a href={COLAB_ART} target="_blank" rel="noreferrer">{t('Renderizar en Colab', 'Render in Colab')}</a><button type="button" autoFocus onClick={close}>{t('Volver al mapa', 'Back to the map')}</button></header>
    <div className="art-body">{work ? <Painter key={work.id} work={work} english={english} back={() => setWork(null)} /> : <>
      <section><h3>{t('Cuadros de fluidos', 'Fluid paintings')}</h3><p>{t('Se pintan delante de ti con el viento y las corrientes medidos o modelados del océano Austral.', 'Painted before you with Southern Ocean wind and currents.')}</p><ul>{WORKS.map(w => card(w.id, `fluido-${w.id}`, w.title, `${w.medium === 'corriente' ? t('Corriente', 'Current') : t('Viento', 'Wind')} · ${INKS[w.ink].name}`, () => setWork(w)))}</ul></section>
      <section><h3>{t('Expediciones de Colombia', 'Colombian expeditions')}</h3><p>{t('Una obra 4D por campaña, con sus estaciones publicadas.', 'One 4D piece per campaign, with its published stations.')}</p><ul>{card('todas', 'exp-todas', t('Las doce juntas', 'All twelve'), '2014–2026', () => open('expedition=todas&palette=tricolor&t=0.7'), 'expedition=todas&palette=tricolor&t=0.7')}{ROMAN.map((r, i) => card(r, `exp-${i + 1}`, `${r} ${t('Expedición', 'Expedition')}`, '4D', () => open(`expedition=${i + 1}&t=0.7`), `expedition=${i + 1}&t=0.7`))}</ul></section>
      <section><h3>{t('Mares antárticos', 'Antarctic seas')}</h3><p>{t('Hielo, corrientes, animales y fondo marino en el tiempo.', 'Ice, currents, animals and seabed over time.')}</p><ul>{SEAS.map(([id, palette, name]) => card(id, `mar-${id}`, name, '4D', () => open(`region=${id}&palette=${palette}&t=0.55`), `region=${id}&palette=${palette}&t=0.55`))}</ul></section></>}</div></div>;
}
