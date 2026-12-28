// SPDX-License-Identifier: AGPL-3.0-or-later
// Aportes: cómo una tarjeta o un fondo podrían pagar corales, manglares y expediciones. Es una maqueta para
// entender y decidir: no hay cuentas, billeteras, llaves ni dinero en esta página.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MARK } from '../lib/brand';
import TokenLab from '../components/TokenLab';
import Nacar from '../components/Nacar';
import './plain.css';
import './giving.css';

const B = import.meta.env.BASE_URL, cop = (v: number) => `$${Math.round(v).toLocaleString('es-CO')}`;
const CAUSES = [['Corales', 'var(--kril)'], ['Manglares', 'var(--esmeralda)'], ['Expediciones', 'var(--azul)']] as const;
const RATES: [string, number, string, string][] = [['Como la tarjeta Coral de BBVA, 2024', .0066, '0,66 % de la facturación, a cargo del banco', 'https://www.bbva.com/es/sostenibilidad/bbva-colombia-lanza-la-tarjeta-coral-para-contribuir-a-la-conservacion-de-los-corales/'], ['Como Colombia Vive de BBVA, 2025', .005, '0,5 % de cada compra, a cargo del banco', 'https://www.bbva.com/es/co/sostenibilidad/bbva-y-conservacion-internacional-lanzan-portafolio-de-tarjetas-para-proteger-cinco-ecosistemas-de-colombia/']];
const PATHS: [string, string, string, string][] = [
  ['Tarjeta con un banco', 'Existe y funciona en Colombia', 'El banco emite, responde y gira a una fundación. Tú solo pones la marca y la causa.', 'Hace falta una empresa constituida y un acuerdo con el banco.'],
  ['Fondo con votación', 'Existe, en plataformas digitales', 'La gente dona y el reparto premia lo que apoyan muchos. Un colectivo de arrecifes lo prueba desde 2025.', 'Hace falta una fundación que reciba y rinda cuentas.'],
  ['Moneda propia', 'No la recomendamos hoy', 'Su precio depende de la atención, no de los corales. Si baja, el proyecto se queda sin plata y la gente también.', 'Hace falta abogado, auditoría y una ley que en Colombia todavía se discute.']];
const STEEL: [string, string][] = [['Registra', 'Diez observaciones con lugar y foto'], ['Limpia', 'Una jornada en playa, manglar o río, con acta'], ['Enseña', 'Una charla o una lámina colgada en un colegio']];
const STAIRS: [string, string][] = [['Fundación o empresa', 'Alguien que pueda firmar, recibir y rendir cuentas.'], ['Donaciones con recibo público', 'Cada peso con su factura. En pesos o en dólares digitales, por una pasarela autorizada.'], ['Tarjeta de marca compartida', 'La emite un banco o una empresa que ya tiene permiso.'], ['Licencia propia', 'Solo si lo anterior funciona. La da la Superintendencia Financiera.']];
export default function GivingPage() {
  const [spend, setSpend] = useState(1_200_000), [rate, setRate] = useState(0), [people, setPeople] = useState(5000), [share, setShare] = useState([40, 35, 25]), [many, setMany] = useState(200), [big, setBig] = useState(2_000_000);
  useEffect(() => { document.title = 'OLEA · Aportes'; }, []);
  const year = spend * 12 * RATES[rate][1], total = year * people, sum = share.reduce((a, b) => a + b, 0) || 1, pot = 20_000_000;
  return <div className="plain giving"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/tienda">Tienda</Link><Link to="/passport">Pasaporte</Link></nav>
    <header className="bank"><Nacar kind="marea" size={1400} /><div><h1>Pagas el tinto. Crece un coral.</h1><p>Tres tarjetas, sin filas y sin letra pequeña. Es una maqueta: todavía no hay banco, cuenta ni moneda detrás.</p><nav aria-label="En esta página">{[['#tarjetas', 'Las tarjetas'], ['#cuenta', 'Cómo se abre'], ['#kril', 'La ficha Kril'], ['#calcula', 'Haz la cuenta']].map(([to, name]) => <a key={to} href={to} onClick={e => { e.preventDefault(); document.querySelector(to)?.scrollIntoView({ behavior: 'smooth' }); }}>{name}</a>)}</nav></div></header>
    <section className="trio" id="tarjetas" aria-label="Las tres tarjetas">{TRIO.map(c => <article key={c.name}><BankCard {...c} /><h2>{c.name}</h2><p>{c.say}</p></article>)}</section>
    <div id="cuenta" /><Account />
    <TwoCards />
    <div id="kril" /><Token />
    <TokenLab />
    <h2 id="calcula">Haz la cuenta</h2><div className="sum"><div className="sum-in">
      <label>Gasto al mes con la tarjeta<b>{cop(spend)}</b><input type="range" min="100000" max="6000000" step="100000" value={spend} onChange={e => setSpend(+e.target.value)} /></label>
      <label>Personas con tarjeta<b>{people.toLocaleString('es-CO')}</b><input type="range" min="100" max="40000" step="100" value={people} onChange={e => setPeople(+e.target.value)} /></label>
      <div role="radiogroup" aria-label="Modelo">{RATES.map(([n, , how], i) => <button key={n} type="button" role="radio" aria-checked={rate === i} onClick={() => setRate(i)}><b>{n}</b><span>{how}</span></button>)}</div></div>
      <div className="sum-out"><small>En un año</small><strong>{cop(total)}</strong><p>{cop(year)} por persona. No sale de tu bolsillo: lo pone el banco.</p>
        {CAUSES.map(([n, c], i) => <label key={n}><span>{n}<b>{cop(total * share[i] / sum)}</b></span><input type="range" min="0" max="100" value={share[i]} style={{ accentColor: c }} onChange={e => setShare(share.map((v, k) => k === i ? +e.target.value : v))} /></label>)}</div></div>
    <p className="giving-src">Son porcentajes reales de tarjetas que ya existen: <a href={RATES[0][3]} target="_blank" rel="noreferrer">Coral</a> y <a href={RATES[1][3]} target="_blank" rel="noreferrer">Colombia Vive</a>, de BBVA con Conservación Internacional. El resultado es una multiplicación, no una promesa.</p>
    <h2>Muchos pesan más que uno</h2><p>Un fondo puede repartir así: cuenta más cuánta gente apoya un proyecto que cuánta plata pone cada quien. Se llama financiación cuadrática.</p>
    <Quadratic many={many} setMany={setMany} big={big} setBig={setBig} pot={pot} />
    <h2>Tres caminos</h2><div className="paths">{PATHS.map(([n, state, how, need], i) => <article key={n} data-no={i === 2 || undefined}><h3>{n}</h3><b>{state}</b><p>{how}</p><p>{need}</p></article>)}</div>
    <h2>La de acero</h2><div className="steel"><img src={`${B}marca/merch/acero.webp`} alt="Tarjeta de muestra en acero negro con la Antártida recortada en nácar" loading="lazy" width="1200" height="1200" /><div><p>No se gana gastando más. Se gana cuidando.</p><ol>{STEEL.map(([a, b]) => <li key={a}><b>{a}</b><span>{b}</span></li>)}</ol></div></div>
    <h2>Aliados</h2><div className="allies"><img src={`${B}marca/merch/reverso.webp`} alt="Respaldo de las dos tarjetas de muestra, con un espacio para millas y otro para cripto" loading="lazy" width="1080" height="1080" /><div><p>El respaldo ya guarda dos espacios: una aerolínea para las millas y un aliado para la cripto.</p><p>Las primeras puertas por tocar son LATAM y Binance. Sus logos se ponen el día que firmen; antes, sería decir que ya son socios.</p></div></div>
    <h2>Millas que limpian</h2><p>LATAM ya sacó más de 6.000 kilos de residuos reciclables de San Andrés en sus aviones, dentro de su programa Avión Solidario. La idea: que tus compras sumen millas y que puedas entregarlas para mover plástico de las islas al taller, o a un científico hasta Punta Arenas.</p><p className="giving-src">Es una propuesta: OLEA no tiene acuerdo con LATAM. Dato de octubre de 2025, en un <a href="https://www.elespectador.com/turismo/avion-solidario-de-latam-vuelos-que-transforman-vidas-y-cuidan-el-pais/" target="_blank" rel="noreferrer">contenido patrocinado de El Espectador</a>.</p>
    <h2>¿Y un banco cripto?</h2><p>Se puede llegar, pero por escalones. Abrir la puerta sin permiso sería captar plata del público.</p><ol className="stairs">{STAIRS.map(([a, b], i) => <li key={a}><b>{i + 1}. {a}</b><span>{b}</span></li>)}</ol>
    <p className="giving-src">Las tarjetas cripto ya funcionan en Colombia: hay ocho confirmadas, entre ellas la de Binance (<a href="https://criptoinforme.com/tarjetas-cripto-por-pais/colombia/" target="_blank" rel="noreferrer">Criptoinforme, diciembre de 2026</a>). El proyecto de ley 545, «Cripto Ya», pediría registro y separar la plata de los clientes; <a href="https://criptoinforme.com/legal/colombia-proyecto-cripto-ya-545-superfinanciera-separar-activos/" target="_blank" rel="noreferrer">todavía no es ley</a>.</p>
    <h2>Lo que nunca haríamos</h2><ul className="never"><li>Prometer ganancias</li><li>Guardar plata de otros sin permiso para hacerlo</li><li>Lanzar una moneda para pagar una expedición</li><li>Decir «salvaste un coral» sin mostrar el recibo</li></ul>
    <p className="giving-src">Esto no es asesoría financiera ni legal. Antes de dar un paso, hay que hablar con un abogado y con el banco. Sobre el fondo con votación: <a href="https://paragraph.com/@mesoreefdao/on-chain-coral-reef-coordination" target="_blank" rel="noreferrer">MesoReefDAO, 2025</a>. Sobre los riesgos de las monedas de moda: <a href="https://trendandticker.com/guides/what-is-a-memecoin" target="_blank" rel="noreferrer">guía de Trend &amp; Ticker</a>.</p></div>;
}
/** Dos proyectos y una bolsa: el reparto sale de (suma de raíces) al cuadrado menos lo donado. */
function Quadratic({ many, setMany, big, setBig, pot }: { many: number; setMany: (v: number) => void; big: number; setBig: (v: number) => void; pot: number }) {
  const small = 10_000, lone = 3, a = (many * Math.sqrt(small)) ** 2 - many * small, each = big / lone, b = (lone * Math.sqrt(each)) ** 2 - big, all = a + b || 1, A = pot * a / all, C = pot * b / all;
  return <div className="quad"><div style={{ background: 'var(--kril)' }}><b>Vivero de coral</b><span>{many} personas, {cop(small)} cada una</span><strong>{cop(A + many * small)}</strong><input type="range" min="2" max="500" value={many} aria-label="Personas que apoyan el vivero" onChange={e => setMany(+e.target.value)} /></div>
    <div style={{ background: 'var(--aurora)' }}><b>Proyecto con tres padrinos</b><span>3 personas, {cop(big)} entre todas</span><strong>{cop(C + big)}</strong><input type="range" min="100000" max="30000000" step="100000" value={big} aria-label="Dinero de los tres padrinos" onChange={e => setBig(+e.target.value)} /></div><p>Ejemplo inventado para mostrar la fórmula, con una bolsa de {cop(pot)}. Mueve las barras.</p></div>;
}

type Plastic = { name: string; say: string; kind: 'marea' | 'escama' | 'trenza'; base: string; tag: string };
const TRIO: Plastic[] = [{ name: 'Débito', say: 'Tu plata. Lo que hay, es lo que hay.', kind: 'marea', base: '#f26a1b', tag: 'Débito' }, { name: 'Crédito', say: 'Plata prestada. A una cuota duele menos.', kind: 'escama', base: '#0a1a9c', tag: 'Crédito' }, { name: 'Black', say: 'Acero y nácar. No se pide: se gana cuidando.', kind: 'trenza', base: '#0b0b10', tag: 'Custodio' }];
/** Tarjeta de muestra dibujada en la página: el nácar cambia con la inclinación del teléfono. */
const HOLE = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="-50 -50 100 100"><path fill-rule="evenodd" d="${MARK}"/></svg>`)}")`;
function BankCard({ kind, base, tag }: Plastic) {
  return <div className="plastic" style={{ background: base }} role="img" aria-label={`Tarjeta de muestra ${tag}, con la Antártida recortada en nácar`}><div className="plastic-o" style={{ maskImage: HOLE, WebkitMaskImage: HOLE }}><Nacar kind={kind} size={300} /></div><b>OLEA</b><span>{tag}</span><i /><small>TU NOMBRE<em>MUESTRA</em></small></div>;
}
const STEPS = ['Elige qué cuidas', 'Elige tu tarjeta', 'Llega la caja', 'Paga y mira el recibo'], CARDS: [string, string, string][] = [['Débito y crédito', 'tarjetas_dos', 'Naranja, tu plata. Azul, plata prestada. Las dos sin números al frente.'], ['De acero', 'acero', 'Negra, con nácar incrustado. Se gana cuidando.']], BUY: [string, number][] = [['Un tinto', 5_000], ['Mercado', 180_000], ['Un vuelo', 640_000]];
/** Recorrido de muestra: enseña los pasos, no pide datos ni abre nada. */
function Account() {
  const [step, setStep] = useState(0), [cause, setCause] = useState(0), [card, setCard] = useState(1), [buy, setBuy] = useState(0), [name, price] = BUY[buy];
  return <section className="account" aria-labelledby="account-title"><div className="account-say"><h2 id="account-title">Así se abriría la cuenta</h2><p>Cuatro pasos y ni una fila. Es una maqueta: no pide datos ni abre nada.</p>
    <ol>{STEPS.map((s, i) => <li key={s}><button type="button" aria-current={i === step ? 'step' : undefined} onClick={() => setStep(i)}><b>{i + 1}</b>{s}</button></li>)}</ol></div>
    <div className="handset"><div className="handset-in"><small>Maqueta</small><h3>{STEPS[step]}</h3>
      {step === 0 && <div className="handset-list" role="radiogroup" aria-label="Causa">{CAUSES.map(([n, c], i) => <button key={n} type="button" role="radio" aria-checked={i === cause} onClick={() => setCause(i)}><i style={{ background: c }} />{n}</button>)}</div>}
      {step === 1 && <><img src={`${B}marca/merch/${CARDS[card][1]}.webp`} alt={`Tarjeta ${CARDS[card][0].toLowerCase()}, de muestra`} width="1200" height="1200" /><div className="handset-two" role="radiogroup" aria-label="Tarjeta">{CARDS.map(([n], i) => <button key={n} type="button" role="radio" aria-checked={i === card} onClick={() => setCard(i)}>{n}</button>)}</div><p>{CARDS[card][2]}</p></>}
      {step === 2 && <><img src={`${B}marca/merch/caja.webp`} alt="Caja negra abierta con la tarjeta de acero, el pasaporte, una ficha de nácar y una carta" width="1200" height="1200" /><p>Tarjeta, pasaporte, ficha de nácar y una carta.</p></>}
      {step === 3 && <><div className="handset-two" role="radiogroup" aria-label="Compra">{BUY.map(([n], i) => <button key={n} type="button" role="radio" aria-checked={i === buy} onClick={() => setBuy(i)}>{n}</button>)}</div><dl><div><dt>{name}</dt><dd>{cop(price)}</dd></div><div className="handset-give"><dt>Para {CAUSES[cause][0].toLowerCase()}</dt><dd>{cop(price * RATES[0][1])}</dd></div><div><dt>Millas</dt><dd>Por acordar</dd></div></dl><p>Precios de ejemplo. El aporte lo pondría el banco, con el 0,66 % de la tarjeta Coral. Las millas son una propuesta.</p></>}
      <button type="button" className="handset-go" onClick={() => setStep((step + 1) % 4)}>{step === 3 ? 'Empezar otra vez' : 'Seguir'}</button></div></div>
    <aside><h3>Hoy, de verdad</h3><p>En Colombia ya existe la tarjeta de Binance. Se pide desde tu cuenta de Binance, en su página oficial.</p><dl><div><dt>Red</dt><dd>Mastercard</dd></div><div><dt>Virtual</dt><dd>0 USD</dd></div><div><dt>Física</dt><dd>10 USD</dd></div><div><dt>Devolución</dt><dd>hasta 2 %, tope 20 USD al mes</dd></div><div><dt>Cambio de cripto</dt><dd>0,9 %, salvo USDC</dd></div></dl>
      <p>OLEA no tiene relación con Binance. El precio de las criptomonedas sube y baja, y esto no es asesoría. Las tarifas pueden haber cambiado. Fuentes: <a href="https://www.diariobitcoin.com/colombia/binance-anuncia-regreso-de-binance-card-a-colombia/" target="_blank" rel="noreferrer">DiarioBitcoin, 2025</a> y <a href="https://criptoinforme.com/tarjetas-cripto-por-pais/colombia/" target="_blank" rel="noreferrer">Criptoinforme, 2026</a>.</p></aside></section>;
}

/** Débito y crédito, sin letra pequeña: la diferencia es de quién es la plata. */
function TwoCards() {
  const [price, setPrice] = useState(600_000), [months, setMonths] = useState(6), [rate, setRate] = useState(1.9), i = rate / 100, fee = months < 2 ? price : i ? price * i / (1 - (1 + i) ** -months) : price / months, total = fee * months;
  return <section className="two-cards"><h2>Débito o crédito</h2><div><article><h3>Débito</h3><p className="big">Pagas con tu plata.</p><p>Sale de tu cuenta en el momento. Si no hay, no pasa. No genera intereses.</p></article><article><h3>Crédito</h3><p className="big">Pagas con plata prestada.</p><p>El banco paga hoy y tú le devuelves. A una cuota casi nunca cobra intereses. A más cuotas, sí.</p></article><img src={`${B}marca/merch/pago.webp`} alt="Una tarjeta de muestra acercándose a un datáfono" loading="lazy" width="1080" height="1080" /></div>
    <div className="two-sum"><label>Compra<b>{cop(price)}</b><input type="range" min="50000" max="5000000" step="50000" value={price} onChange={e => setPrice(+e.target.value)} /></label><label>Cuotas<b>{months}</b><input type="range" min="1" max="36" value={months} onChange={e => setMonths(+e.target.value)} /></label><label>Interés al mes<b>{rate.toLocaleString('es-CO')} %</b><input type="range" min="0" max="3" step=".1" value={rate} onChange={e => setRate(+e.target.value)} /></label>
      <p><span>Con débito<strong>{cop(price)}</strong></span><span>Con crédito<strong>{cop(total)}</strong></span><span>De más<strong>{cop(total - price)}</strong></span></p></div>
    <p className="giving-src">El interés lo pones tú: mira el de tu banco. No incluye cuota de manejo ni seguros. Las tarjetas son de muestra.</p></section>;
}
/** El Kril: constancia de un aporte, no moneda. */
function Token() {
  return <section className="token"><img src={`${B}marca/merch/moneda.webp`} alt="Fichas doradas con un arrecife en relieve y la frase «No es dinero, es un recibo»" loading="lazy" width="1080" height="1080" /><div><h2>El Kril no es dinero. Es un recibo.</h2><p>La primera ficha viene con tu <Link to="/passport#ficha">pasaporte</Link>.</p><p>Cada aporte dejaría una ficha digital con cuatro datos: cuánto, para qué, quién lo recibió y la factura.</p><ul><li><b>No se vende</b>Queda atada a quien aportó.</li><li><b>No tiene precio</b>Nadie gana ni pierde con ella.</li><li><b>Se puede revisar</b>Cualquiera abre el recibo y lo compara con la factura.</li></ul><p className="giving-src">Todavía no existe: no hay contrato publicado, billetera ni venta. Si alguien te vende «Kril de OLEA», es una estafa.</p></div></section>;
}
