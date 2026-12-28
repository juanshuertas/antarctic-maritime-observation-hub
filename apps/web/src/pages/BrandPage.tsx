// SPDX-License-Identifier: AGPL-3.0-or-later
// La marca de OLEA y cómo usarla. Los archivos los construye brand/build.py.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import './brand.css';
import { LOGO_BOX, MARK, MARK_SMALL, WORD } from '../lib/brand';
import { Cover } from '../components/PassportArt';

const F = `${import.meta.env.BASE_URL}marca/`;
export const Mark = ({ small, title }: { small?: boolean; title?: string }) => <svg viewBox="-50 -50 100 100" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}><path fill="currentColor" fillRule="evenodd" d={small ? MARK_SMALL : MARK} /></svg>;
export const Logo = () => <svg viewBox={LOGO_BOX} role="img" aria-label="OLEA"><path fill="currentColor" fillRule="evenodd" d={MARK} /><path fill="currentColor" d={WORD} /></svg>;
const COLORS: [string, string, string, string][] = [['Tinta', '#0b1118', 'Texto, símbolo y fondos oscuros', '#fff'], ['Hielo', '#ffffff', 'El espacio. Más de la mitad de cada pieza', '#0b1118'], ['Naranja polar', '#ff5a1f', 'Un solo acento por pieza: se ve en la nieve', '#0b1118'], ['Mar profundo', '#02305f', 'Mapas y agua', '#fff'], ['Plataforma', '#3fa7c0', 'Mapas y agua poco profunda', '#0b1118'], ['Bruma', '#e9eff3', 'Fondos suaves', '#0b1118']];
export default function BrandPage() {
  const [note, setNote] = useState(''); useEffect(() => { document.title = 'OLEA · Marca'; }, []);
  const copy = async (hex: string) => { try { await navigator.clipboard.writeText(hex); setNote(`${hex} copiado`); } catch { setNote(hex); } };
  return <div className="marca"><nav><Link to="/observatory" aria-label="Volver al mapa"><Logo /></Link><a href={`${F}OLEA_marca.zip`} download>Descargar todo</a></nav>
    <header><Mark title="Símbolo de OLEA" /><h1>La O es el océano. El vacío, la Antártida.</h1></header>
    <section><h2>Tres ideas</h2><div className="m-three"><p><b>Claro.</b> Se entiende antes de leer. Una idea por pieza y mucho espacio alrededor.</p><p><b>Verdadero.</b> Cada dato dice de dónde viene. Lo que no se sabe, se dice.</p><p><b>Vivo.</b> El hielo, el agua y los barcos se mueven. La marca se queda quieta y ellos no.</p></div></section>
    <section><h2>Símbolo y logo</h2><div className="m-two"><figure><Mark /><figcaption>Símbolo. Para íconos, sellos y perfiles.</figcaption></figure><figure className="dark"><Logo /><figcaption>Logo. El símbolo ocupa el lugar de la O y no se separa.</figcaption></figure></div>
      <div className="m-two"><figure className="space"><div><Logo /></div><figcaption>Deja libre a cada lado la mitad del ancho del símbolo.</figcaption></figure><figure className="sizes"><div>{[64, 40, 28, 20, 16].map(s => <span key={s} style={{ width: s }}><Mark small={s < 48} /></span>)}</div><figcaption>Por debajo de 48 px usa el símbolo pequeño: tiene menos detalle. El mínimo es 16 px, o 5 mm impreso.</figcaption></figure></div></section>
    <section><h2>Lo que no se hace</h2><ul className="m-dont"><li><span style={{ transform: 'scaleX(1.4)' }}><Logo /></span>Estirarlo</li><li><span style={{ transform: 'rotate(-14deg)' }}><Logo /></span>Girarlo: el norte de Greenwich va arriba</li><li><span className="grad"><Logo /></span>Ponerle degradados o sombras</li><li><span className="busy"><Logo /></span>Ponerlo sobre una foto con mucho detalle</li></ul></section>
    <section><h2>Color</h2><div className="m-colors">{COLORS.map(([n, h, use, ink]) => <button key={h} type="button" style={{ background: h, color: ink }} onClick={() => void copy(h)}><b>{n}</b><span>{h}</span><small>{use}</small></button>)}</div><p role="status">{note || 'Toca un color para copiarlo.'}</p><p>El símbolo va en tinta, en blanco o en naranja polar. En ningún otro color.</p></section>
    <section><h2>Letra</h2><div className="m-type"><p>Jost</p><div><p><b>Una sola familia.</b> Seminegra para títulos, normal para leer. Es libre, con licencia OFL.</p><p>Alinea a la izquierda. Usa pocos tamaños y que se noten. Escribe con frases cortas y palabras comunes.</p></div></div></section>
    <section><h2>En uso</h2><div className="m-use"><figure><div className="icon"><Mark /></div><figcaption>Aplicación</figcaption></figure><figure><Cover /><figcaption>Pasaporte de campo</figcaption></figure><figure><div className="shot" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}data/science/antartida_hielo.webp)` }}><Logo /></div><figcaption>Portada</figcaption></figure><figure><div className="shot rov" style={{ backgroundImage: `url(${import.meta.env.BASE_URL}models/core11.webp)` }}><Logo /></div><figcaption>Core 11</figcaption></figure></div></section>
    <section><h2>Archivos</h2><ul className="m-files">{[['Todo, en un ZIP', 'OLEA_marca.zip'], ['Logo en tinta, SVG', 'logo-tinta.svg'], ['Logo en blanco, SVG', 'logo-blanco.svg'], ['Símbolo en tinta, SVG', 'simbolo-tinta.svg'], ['Símbolo en naranja, SVG', 'simbolo-naranja.svg'], ['Ícono de aplicación, PNG', 'icono-app-1024.png'], ['Foto de perfil, PNG', 'avatar-800.png'], ['Colores, CSS', 'colores.css']].map(([n, f]) => <li key={f}><a href={F + f} download>{n}</a></li>)}</ul>
      <p>El nombre y el símbolo son de Juan Sebastian Huertas Olea. Puedes usarlos sin cambios para hablar de OLEA; para otra cosa, pide permiso. Los reportes usan la paleta de Marca País Colombia, que es aparte.</p></section></div>;
}
