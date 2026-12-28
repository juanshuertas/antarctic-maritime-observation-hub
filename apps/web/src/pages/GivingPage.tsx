// SPDX-License-Identifier: AGPL-3.0-or-later
// Aportes: cómo una tarjeta o un fondo podrían pagar corales, manglares y expediciones. Es una maqueta para
// entender y decidir: no hay cuentas, billeteras, llaves ni dinero en esta página.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import './plain.css';
import './giving.css';

const B = import.meta.env.BASE_URL, cop = (v: number) => `$${Math.round(v).toLocaleString('es-CO')}`;
const CAUSES = [['Corales', 'var(--kril)'], ['Manglares', 'var(--esmeralda)'], ['Expediciones', 'var(--azul)']] as const;
const RATES: [string, number, string, string][] = [['Como la tarjeta Coral de BBVA, 2024', .0066, '0,66 % de la facturación, a cargo del banco', 'https://www.bbva.com/es/sostenibilidad/bbva-colombia-lanza-la-tarjeta-coral-para-contribuir-a-la-conservacion-de-los-corales/'], ['Como Colombia Vive de BBVA, 2025', .005, '0,5 % de cada compra, a cargo del banco', 'https://www.bbva.com/es/co/sostenibilidad/bbva-y-conservacion-internacional-lanzan-portafolio-de-tarjetas-para-proteger-cinco-ecosistemas-de-colombia/']];
const PATHS: [string, string, string, string][] = [
  ['Tarjeta con un banco', 'Existe y funciona en Colombia', 'El banco emite, responde y gira a una fundación. Tú solo pones la marca y la causa.', 'Hace falta una empresa constituida y un acuerdo con el banco.'],
  ['Fondo con votación', 'Existe, en plataformas digitales', 'La gente dona y el reparto premia lo que apoyan muchos. Un colectivo de arrecifes lo prueba desde 2025.', 'Hace falta una fundación que reciba y rinda cuentas.'],
  ['Moneda propia', 'No la recomendamos hoy', 'Su precio depende de la atención, no de los corales. Si baja, el proyecto se queda sin plata y la gente también.', 'Hace falta abogado, auditoría y una ley que en Colombia todavía se discute.']];
export default function GivingPage() {
  const [spend, setSpend] = useState(1_200_000), [rate, setRate] = useState(0), [people, setPeople] = useState(5000), [share, setShare] = useState([40, 35, 25]), [many, setMany] = useState(200), [big, setBig] = useState(2_000_000);
  useEffect(() => { document.title = 'OLEA · Aportes'; }, []);
  const year = spend * 12 * RATES[rate][1], total = year * people, sum = share.reduce((a, b) => a + b, 0) || 1, pot = 20_000_000;
  return <div className="plain giving"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/tienda">Tienda</Link><Link to="/passport">Pasaporte</Link></nav>
    <header><div><h1>Pagas el tinto. Crece un coral.</h1><p>Así podría funcionar. Es una maqueta: todavía no hay banco, cuenta ni moneda detrás.</p></div><img src={`${B}marca/merch/tarjetas.webp`} alt="Tres tarjetas de muestra: coral, manglar y Antártida" width="1200" height="1200" /></header>
    <h2>Haz la cuenta</h2><div className="sum"><div className="sum-in">
      <label>Gasto al mes con la tarjeta<b>{cop(spend)}</b><input type="range" min="100000" max="6000000" step="100000" value={spend} onChange={e => setSpend(+e.target.value)} /></label>
      <label>Personas con tarjeta<b>{people.toLocaleString('es-CO')}</b><input type="range" min="100" max="40000" step="100" value={people} onChange={e => setPeople(+e.target.value)} /></label>
      <div role="radiogroup" aria-label="Modelo">{RATES.map(([n, , how], i) => <button key={n} type="button" role="radio" aria-checked={rate === i} onClick={() => setRate(i)}><b>{n}</b><span>{how}</span></button>)}</div></div>
      <div className="sum-out"><small>En un año</small><strong>{cop(total)}</strong><p>{cop(year)} por persona. No sale de tu bolsillo: lo pone el banco.</p>
        {CAUSES.map(([n, c], i) => <label key={n}><span>{n}<b>{cop(total * share[i] / sum)}</b></span><input type="range" min="0" max="100" value={share[i]} style={{ accentColor: c }} onChange={e => setShare(share.map((v, k) => k === i ? +e.target.value : v))} /></label>)}</div></div>
    <p className="giving-src">Son porcentajes reales de tarjetas que ya existen: <a href={RATES[0][3]} target="_blank" rel="noreferrer">Coral</a> y <a href={RATES[1][3]} target="_blank" rel="noreferrer">Colombia Vive</a>, de BBVA con Conservación Internacional. El resultado es una multiplicación, no una promesa.</p>
    <h2>Muchos pesan más que uno</h2><p>Un fondo puede repartir así: cuenta más cuánta gente apoya un proyecto que cuánta plata pone cada quien. Se llama financiación cuadrática.</p>
    <Quadratic many={many} setMany={setMany} big={big} setBig={setBig} pot={pot} />
    <h2>Tres caminos</h2><div className="paths">{PATHS.map(([n, state, how, need], i) => <article key={n} data-no={i === 2 || undefined}><h3>{n}</h3><b>{state}</b><p>{how}</p><p>{need}</p></article>)}</div>
    <h2>Lo que nunca haríamos</h2><ul className="never"><li>Prometer ganancias</li><li>Guardar plata de otros sin permiso para hacerlo</li><li>Lanzar una moneda para pagar una expedición</li><li>Decir «salvaste un coral» sin mostrar el recibo</li></ul>
    <p className="giving-src">Esto no es asesoría financiera ni legal. Antes de dar un paso, hay que hablar con un abogado y con el banco. Sobre el fondo con votación: <a href="https://paragraph.com/@mesoreefdao/on-chain-coral-reef-coordination" target="_blank" rel="noreferrer">MesoReefDAO, 2025</a>. Sobre los riesgos de las monedas de moda: <a href="https://trendandticker.com/guides/what-is-a-memecoin" target="_blank" rel="noreferrer">guía de Trend &amp; Ticker</a>.</p></div>;
}
/** Dos proyectos y una bolsa: el reparto sale de (suma de raíces) al cuadrado menos lo donado. */
function Quadratic({ many, setMany, big, setBig, pot }: { many: number; setMany: (v: number) => void; big: number; setBig: (v: number) => void; pot: number }) {
  const small = 10_000, lone = 3, a = (many * Math.sqrt(small)) ** 2 - many * small, each = big / lone, b = (lone * Math.sqrt(each)) ** 2 - big, all = a + b || 1, A = pot * a / all, C = pot * b / all;
  return <div className="quad"><div style={{ background: 'var(--kril)' }}><b>Vivero de coral</b><span>{many} personas, {cop(small)} cada una</span><strong>{cop(A + many * small)}</strong><input type="range" min="2" max="500" value={many} aria-label="Personas que apoyan el vivero" onChange={e => setMany(+e.target.value)} /></div>
    <div style={{ background: 'var(--aurora)' }}><b>Proyecto con tres padrinos</b><span>3 personas, {cop(big)} entre todas</span><strong>{cop(C + big)}</strong><input type="range" min="100000" max="30000000" step="100000" value={big} aria-label="Dinero de los tres padrinos" onChange={e => setBig(+e.target.value)} /></div><p>Ejemplo inventado para mostrar la fórmula, con una bolsa de {cop(pot)}. Mueve las barras.</p></div>;
}
