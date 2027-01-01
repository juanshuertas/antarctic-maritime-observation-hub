// SPDX-License-Identifier: AGPL-3.0-or-later
// Títulos de juguete: suenan a nobleza y solo dan deberes. No conceden tierra, renta ni rango.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ANTARCTICA, rosette } from '../components/PassportArt';
import { TEXTURES, texture } from '../lib/art';
import { download, paint, pdf, sheet } from '../lib/pdf';
import './plain.css';
import './title.css';

type Kind = typeof TEXTURES[number][0];
const TITLES: [string, string, string, Kind][] = [
  ['Duquesa del Kril', 'Duque del Kril', 'Recordará en toda reunión que la ballena come porque existe el kril.', 'marea'], ['Condesa del Estrecho', 'Conde del Estrecho', 'Cruzará el Drake sin quejarse. O se quejará bajito.', 'marea'],
  ['Guardiana del Témpano', 'Guardián del Témpano', 'Mirará siempre lo que está debajo del agua.', 'trenza'], ['Marquesa de la Noche Polar', 'Marqués de la Noche Polar', 'Apagará la luz al salir, aunque falten seis meses para el amanecer.', 'tejido'],
  ['Baronesa del Viento Catabático', 'Barón del Viento Catabático', 'Cerrará bien la puerta. Siempre.', 'escama'], ['Vizcondesa de la Última Foca', 'Vizconde de la Última Foca', 'Guardará la distancia, por más que la foca haga ojitos.', 'tejido'],
];
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), W = 1188, H = 840;
/** El diploma entero en SVG: marco de nácar, papel, roseta y texto. */
function diploma(name: string, title: string, duty: string, kind: Kind, date: string) {
  const art = texture(kind, 5, 600).replace(/^<svg[^>]*>|<\/svg>$/g, ''), lines = rosette(name + title, 150, 11), tiles = [[0, 0], [600, 0], [0, 600], [600, 600]].map(([x, y]) => `<use href="#nacar" x="${x}" y="${y}"/>`).join(''), size = Math.min(76, 900 / Math.max(8, title.length) * 1.75), who = Math.min(50, 860 / Math.max(6, name.length) * 1.8), mid = (y: number, s: number, t: string, w = 500, c = '#000078') => `<text x="594" y="${y}" text-anchor="middle" font-family="Jost,sans-serif" font-size="${s}" font-weight="${w}" fill="${c}">${esc(t)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><defs><g id="nacar">${art}</g><clipPath id="hoja"><rect width="${W}" height="${H}"/></clipPath></defs><g clip-path="url(#hoja)">${tiles}</g><rect x="62" y="62" width="1064" height="716" rx="6" fill="#f6f0e2"/><rect x="74" y="74" width="1040" height="692" rx="3" fill="none" stroke="#b98a2e" stroke-width="2.4"/><rect x="82" y="82" width="1024" height="676" fill="none" stroke="#b98a2e" stroke-width=".8"/>
<path d="${ANTARCTICA}" transform="translate(594 430) scale(7.4)" fill="#e9dfc8"/><g transform="translate(594 430)" fill="none" stroke="#7a86c4" stroke-width=".7" opacity=".5">${lines.map(d => `<path d="${d}" transform="scale(2.1)"/>`).join('')}</g>
${mid(150, 22, 'Observatorio Polar OLEA', 600)}${mid(206, 25, 'Por el poder que nadie nos dio, se nombra a')}${mid(284, who, name, 700)}${mid(338, 25, 'con el título de')}${mid(424, size, title, 800, '#9a166f')}${mid(496, 25, 'Su único privilegio es un deber:')}${mid(538, 27, duty, 600)}
${mid(690, 17, 'Este título no da tierra, renta, rango ni silla en ninguna parte. La Antártida no es de nadie.', 500, '#50548c')}${mid(720, 17, `Hecho en este aparato el ${date}. No es un documento oficial.`, 500, '#50548c')}
<g transform="translate(594 612)"><circle r="44" fill="#d9ae52"/><circle r="38" fill="none" stroke="#8a631a" stroke-width="1.6"/><path d="${ANTARCTICA}" transform="scale(.62)" fill="#8a631a"/></g></svg>`;
}
export default function TitlePage() {
  const [name, setName] = useState(''), [form, setForm] = useState(0), [pick, setPick] = useState(0), [busy, setBusy] = useState(''), stage = useRef<HTMLDivElement>(null), t = TITLES[pick], date = new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
  useEffect(() => { document.title = 'OLEA · Títulos'; }, []);
  const svg = useMemo(() => diploma(name.trim() || 'Tu nombre aquí', t[form], t[2], t[3], date), [name, form, t, date]);
  const take = async (kind: 'pdf' | 'png') => { setBusy('Preparando…'); try { if (kind === 'pdf') download(pdf([await sheet(svg, [297, 210], 250)], `${t[form]} · OLEA`), 'OLEA_titulo.pdf'); else download(await paint(svg, [W * 2, H * 2], 'image/png'), 'OLEA_titulo.png'); setBusy('Descargado.'); } catch { setBusy('No se pudo hacer aquí. Prueba en otro navegador.'); } };
  return <div className="plain title-page"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/passport">Pasaporte</Link><Link to="/tienda">Tienda</Link></nav><header><h1>Tu título, sin castillo</h1><p>Suena a nobleza. Solo trae un deber.</p></header>
    <div className="title-work"><div ref={stage} className="title-sheet" onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--x', ((e.clientX - r.left) / r.width - .5).toFixed(3)); e.currentTarget.style.setProperty('--y', ((e.clientY - r.top) / r.height - .5).toFixed(3)); }}><div role="img" aria-label={`Diploma: ${name.trim() || 'tu nombre'}, ${t[form]}. ${t[2]}`} dangerouslySetInnerHTML={{ __html: svg }} /><i aria-hidden="true" /></div>
      <div className="title-tools"><label>Tu nombre<input value={name} maxLength={44} placeholder="Tu nombre aquí" onChange={e => setName(e.target.value)} /></label><div className="title-form" role="radiogroup" aria-label="Forma">{['Ella', 'Él'].map((f, i) => <button key={f} type="button" role="radio" aria-checked={form === i} onClick={() => setForm(i)}>{f}</button>)}</div>
        <div className="title-list" role="radiogroup" aria-label="Título">{TITLES.map((q, i) => <button key={q[0]} type="button" role="radio" aria-checked={pick === i} onClick={() => setPick(i)}>{q[form]}</button>)}</div><div className="title-do"><button type="button" className="title-main" onClick={() => void take('pdf')}>Descargar PDF</button><button type="button" onClick={() => void take('png')}>Imagen</button></div><p role="status">{busy}</p></div></div>
    <p className="giving-src">Es un juego y es gratis. Tu nombre no sale de este aparato. Nadie puede vender pedazos ni títulos de la Antártida: el Tratado de 1959 dejó quietos todos los reclamos.</p></div>;
}
