// SPDX-License-Identifier: AGPL-3.0-or-later
// Cómo se mira el mapa: ir a un lugar, cambiar la mirada, poner nombres a todo y mandar esta misma vista por enlace.
import { useState } from 'react';
import { LOOKS, type Look } from '../lib/living/live-planes';
export default function LivingView({ english, look, setLook, boxes, setBoxes, find, home, share, close, sky }: { english: boolean; look: Look; setLook: (l: Look) => void; boxes?: boolean; setBoxes?: (v: boolean) => void; find: (text: string) => string; home: () => void; share: () => string; close: () => void; sky: string }) {
  const t = (es: string, en: string) => (english ? en : es), [text, setText] = useState(''), [say, setSay] = useState(''), [link, setLink] = useState('');
  const send = async () => { const url = share(); setLink(url); try { if (navigator.share && matchMedia('(pointer:coarse)').matches) { await navigator.share({ title: 'OLEA', url }); setSay(''); } else { await navigator.clipboard.writeText(url); setSay(t('Enlace copiado.', 'Link copied.')); } } catch (e) { setSay((e as Error).name === 'AbortError' ? '' : t('Copia el enlace de abajo.', 'Copy the link below.')); } };
  return <aside className="living-view ocean-glass" aria-label={t('Mirar', 'Look')}>
    <button type="button" className="living-close" onClick={close} aria-label={t('Cerrar', 'Close')}>×</button><h2>{t('Mirar', 'Look')}</h2>
    <form onSubmit={e => { e.preventDefault(); if (text.trim()) setSay(find(text)); }}><input value={text} maxLength={80} onChange={e => setText(e.target.value)} aria-label={t('Ir a un lugar', 'Go to a place')} placeholder={t('Marambio, o -64.2, -56.6', 'Marambio, or -64.2, -56.6')} /><button type="submit">{t('Ir', 'Go')}</button></form>
    <div role="group" aria-label={t('Mirada', 'Look')} className="living-looks">{LOOKS.map(([id, es, en]) => <button key={id} type="button" data-look={id} aria-pressed={look === id} onClick={() => setLook(id)}>{english ? en : es}</button>)}</div>
    {look === 'termica' && <p>{t('Es un color de adorno: no mide temperatura.', 'It is a colour effect: it does not measure temperature.')}</p>}
    {setBoxes && <label className="living-check"><input type="checkbox" checked={!!boxes} onChange={e => setBoxes(e.target.checked)} />{t('Recuadro y nombre a todo lo que se mueve', 'Box and name on everything that moves')}</label>}
    <div className="living-buttons"><button type="button" onClick={() => void send()}>{t('Compartir esta vista', 'Share this view')}</button><button type="button" onClick={home}>{t('Volver al inicio', 'Back to start')}</button></div>
    {link && <input readOnly value={link} aria-label={t('Enlace', 'Link')} onFocus={e => e.currentTarget.select()} />}<p role="status">{say}</p>
    <p className="living-source">{sky} <a href="https://adsb.fi/" target="_blank" rel="noreferrer">adsb.fi</a></p></aside>;
}
