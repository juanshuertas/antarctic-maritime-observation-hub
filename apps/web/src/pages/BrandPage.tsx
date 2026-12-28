// SPDX-License-Identifier: AGPL-3.0-or-later
// El manual de OLEA. Todo el sitio, las revistas y el pasaporte siguen estas reglas. Archivos: brand/build.py.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import './plain.css';
import './brand.css';
import { LOGO_BOX, MARK, MARK_SMALL, WORD } from '../lib/brand';
import { PHRASES, TEXTURES, texture } from '../lib/art';
import { download } from '../lib/pdf';
import { ANTARTIDA, BASE, COLOMBIA, HEX, contrast, inkOn, type Tone } from '../lib/palette';

const B = import.meta.env.BASE_URL, F = `${B}marca/`;
export const Mark = ({ small, title }: { small?: boolean; title?: string }) => <svg viewBox="-50 -50 100 100" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}><path fill="currentColor" fillRule="evenodd" d={small ? MARK_SMALL : MARK} /></svg>;
export const Logo = () => <svg viewBox={LOGO_BOX} role="img" aria-label="OLEA"><path fill="currentColor" fillRule="evenodd" d={MARK} /><path fill="currentColor" d={WORD} /></svg>;
const VOICE: [string, string][] = [['Pregunta primero', '¿Cuánto hielo flota hoy alrededor de la Antártida?'], ['Da un solo número', '6,8 millones de km².'], ['Compáralo con algo conocido', 'Cabe casi seis veces la Colombia continental.'], ['Di lo que no se sabe', 'El dato es de hace dos días y no incluye el grosor.'], ['Invita a hacer algo', 'Mira tu zona y compárala con la de hace un año.']];
/** Toca un color: llena la pantalla de ejemplo, dice con qué letra se lee y se copia. */
function Palette() {
  const [tone, setTone] = useState<Tone>(COLOMBIA[0]), [note, setNote] = useState(''), ink = inkOn(tone.hex), ratio = contrast(tone.hex, ink);
  const pick = async (t: Tone) => { setTone(t); try { await navigator.clipboard.writeText(t.hex); setNote('Copiado'); } catch { setNote(''); } };
  return <div className="tones"><div className="tone-show" style={{ background: tone.hex, color: ink }}><small>{tone.use}</small><b>{tone.name}</b><span>{tone.hex}{note && `. ${note}`}</span><em>{ratio >= 4.5 ? 'Sirve para texto' : 'Solo títulos grandes y formas'}, con letra {ink === '#ffffff' ? 'blanca' : 'azul noche'} ({ratio.toFixed(1)} a 1)</em><Mark /></div>
    {([['De siempre', BASE], ['De Colombia', COLOMBIA], ['De la Antártida', ANTARTIDA]] as const).map(([name, list]) => <div key={name} className="tone-row"><h3>{name}</h3>{list.map(t => <button key={t.id} type="button" aria-pressed={t.id === tone.id} aria-label={`${t.name}, ${t.hex}`} style={{ background: t.hex, color: inkOn(t.hex) }} onClick={() => void pick(t)}><span>{t.name}</span></button>)}</div>)}
    <p>Azul noche manda. Por pieza, un color grande y uno pequeño. El naranja es para los objetos y para lo que se toca.</p></div>;
}
/** El brillo sigue el puntero, como la concha cuando se mueve la mano. */
function Textures() {
  const [seed, setSeed] = useState(3), all = useMemo(() => TEXTURES.map(([k]) => texture(k, seed)), [seed]);
  return <><ul className="nacres" data-nacar>{TEXTURES.map(([k, name, how], i) => <li key={k} onPointerMove={e => { const r = e.currentTarget.getBoundingClientRect(); e.currentTarget.style.setProperty('--h', `${((e.clientX - r.left) / r.width - .5) * 150 + ((e.clientY - r.top) / r.height - .5) * 90}deg`); e.currentTarget.style.setProperty('--gx', `${(e.clientX - r.left) / r.width * 100}%`); e.currentTarget.style.setProperty('--gy', `${(e.clientY - r.top) / r.height * 100}%`); }}><div dangerouslySetInnerHTML={{ __html: all[i] }} /><p><b>{name}</b> {how}</p><button type="button" onClick={() => download(new Blob([all[i]], { type: 'image/svg+xml' }), `OLEA_textura_${k}_${seed}.svg`)}>SVG</button></li>)}</ul>
    <p>Pasa el dedo o el puntero por encima. Son geometrías nuestras: no copian las texturas registradas de Marca País ni el dibujo de ningún pueblo.</p><button type="button" className="plain-main plain-more" onClick={() => setSeed(s => s + 1)}>Cortar otras</button></>;
}
const GOODS = ['radio', 'paraguas', 'tablas', 'correa', 'botella', 'bandeja', 'gorro', 'snowboard', 'taza', 'manga', 'pinguinos', 'carro'];
export default function BrandPage() {
  useEffect(() => { document.title = 'OLEA · Manual de marca'; }, []);
  return <div className="plain manual"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/tienda">Tienda</Link><a href={`${F}OLEA_marca.zip`} download>Descargar todo</a></nav>
    <header><Mark title="Símbolo de OLEA" /><h1>La O es el océano. El vacío, la Antártida.</h1></header>
    <h2>Símbolo y logo</h2><div className="m-two"><figure><Mark /><figcaption>Símbolo, para íconos y sellos.</figcaption></figure><figure className="dark"><Logo /><figcaption>Logo. Va en azul noche, en blanco o en negro. Nada más.</figcaption></figure><figure className="space"><div><Logo /></div><figcaption>Deja libre medio símbolo a cada lado.</figcaption></figure><figure className="sizes"><div>{[64, 40, 28, 20, 16].map(s => <span key={s} style={{ width: s }}><Mark small={s < 48} /></span>)}</div><figcaption>Por debajo de 48 px usa el símbolo pequeño. El mínimo es 16 px, o 5 mm impreso.</figcaption></figure></div>
    <h2>La línea</h2><div className="m-line" /><p>Cinco colores, una sola raya. Delgada, entera y una vez por pieza.</p>
    <h2>Color</h2><Palette />
    <h2>Letra</h2><div className="m-type"><p>Futura</p><div><p>Muy gruesa para dar la bienvenida, normal para contar el resto. Alinea a la izquierda y usa pocos tamaños.</p><p>Futura es de pago: si tienes la licencia, el sitio la usa. Si no, entra Jost, que nació de ella y es libre. Es la que estás leyendo.</p></div></div>
    <h2>Vidrio en pantalla, color en papel</h2><div className="m-use"><figure><div className="shot" style={{ backgroundImage: `url(${B}data/science/antartida_hielo.webp)` }}><span>Observar</span></div><figcaption>En el mapa los controles flotan en vidrio. Lo importante es lo que hay debajo.</figcaption></figure><figure><div className="shot paper" style={{ backgroundImage: `url(${B}data/science/antartida_hielo.webp)` }}><Logo /><b><i>Vecinos</i><i>con plumas</i></b></div><figcaption>En la revista, cajas rectas de color sólido. Máximo dos por página.</figcaption></figure><figure><img src={`${B}pasaporte/portada.webp`} alt="Portada del pasaporte" /><figcaption>En los objetos, un solo color y un solo metal.</figcaption></figure></div>
    <h2>Texturas de nácar</h2><Textures />
    <h2>En la calle</h2><ul className="goods">{GOODS.map(g => <li key={g}><img src={`${F}merch/${g}.webp`} alt={`Boceto 3D: ${g}`} loading="lazy" width="1200" height="1200" /></li>)}</ul><p>Bocetos en 3D. <Link to="/tienda">Verlos en la tienda</Link></p>
    <h2>Frases con filo</h2><p>Una idea, una vuelta y se acabó. Nos burlamos de la situación, nunca de alguien.</p><ul className="lines">{PHRASES.slice(0, 6).map((q, i) => <li key={q} style={{ background: [HEX.naranja, HEX.noche, HEX.kril, HEX.turquesa, HEX.amarillo, HEX.rosa][i], color: i === 1 ? '#fff' : HEX.noche }}>{q}</li>)}</ul>
    <h2>Cómo hablamos</h2><p>Como quien le cuenta algo a un amigo curioso. Sin adornos y sin asustar.</p><ol className="m-voice">{VOICE.map(([a, b]) => <li key={a}><b>{a}</b><q>{b}</q></li>)}</ol>
    <h2>Lo que no se hace</h2><ul className="m-dont"><li><span style={{ transform: 'scaleX(1.4)' }}><Logo /></span>Estirarlo</li><li><span style={{ transform: 'rotate(-14deg)' }}><Logo /></span>Girarlo</li><li><span className="grad"><Logo /></span>Ponerle color, brillo o sombra</li><li><span className="busy"><Logo /></span>Ponerlo sobre una foto confusa</li></ul>
    <h2>Colombia en OLEA</h2><p className="m-made"><i aria-hidden="true" />Hecho en Colombia. Proyecto independiente.</p><details><summary>Por qué no está el logo CO</summary><p>Es una marca registrada. ProColombia da la licencia gratis, pero solo a empresas constituidas en el país. Mientras no la haya, firmamos con la bandera y esa frase.</p></details>
    <h2>Archivos</h2><ul className="m-files">{[['Todo, en un ZIP', 'OLEA_marca.zip'], ['Logo azul, SVG', 'logo-azul.svg'], ['Logo blanco, SVG', 'logo-blanco.svg'], ['Símbolo azul, SVG', 'simbolo-azul.svg'], ['La línea, SVG', 'linea.svg'], ['Ícono de aplicación, PNG', 'icono-app-1024.png'], ['Foto de perfil, PNG', 'avatar-800.png'], ['Colores, CSS', 'colores.css']].map(([n, f]) => <li key={f}><a href={F + f} download>{n}</a></li>)}</ul>
    <p>El nombre y el símbolo son de Juan Sebastian Huertas Olea. Puedes usarlos sin cambios para hablar de OLEA; para otra cosa, pide permiso.</p></div>;
}
