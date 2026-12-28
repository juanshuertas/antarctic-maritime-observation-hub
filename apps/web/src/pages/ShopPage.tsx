// SPDX-License-Identifier: AGPL-3.0-or-later
// La tienda: objetos propios. Hoy muestra diseños; el botón de compra aparece cuando la pieza existe.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import './plain.css';
import './shop.css';
import { PRODUCTS, type Group, type Product } from '../lib/shop';
import { inkOn } from '../lib/palette';

const LIKED = 'olea:tienda:v1', B = import.meta.env.BASE_URL, liked = (): string[] => { try { const v = JSON.parse(localStorage.getItem(LIKED) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const GROUPS: ('Todo' | 'Del mar' | Group)[] = ['Todo', 'Ropa y calle', 'Tablas', 'Coleccionables', 'Casa', 'Joyas y relojes', 'Piezas únicas', 'Del mar'];
const VOWS: [string, string][] = [['Decir de dónde salió el plástico', 'Cada pieza llevará el lugar de recolección, el peso y el porcentaje reciclado. Sin prueba del proveedor, no se imprime la palabra «reciclado».'],
  ['Limpiar el sur con cada venta', 'La idea es que una parte fija vaya a recoger basura marina en la Antártida. Falta firmar con una organización que trabaje allí; hasta entonces no se cobra ni se promete una cifra.'],
  ['Empacar sin plástico', 'Papel reciclado y nada más. Seguimos los criterios del Blue Standard de Oceanic Global. OLEA todavía no tiene esa verificación y no usa su sello.'],
  ['Hacer pocas', 'Series cortas y numeradas. Si se rompe, se arregla o vuelve al molino.']];
export default function ShopPage() {
  const [group, setGroup] = useState<typeof GROUPS[number]>('Todo'), [open, setOpen] = useState<Product | null>(null), [mine, setMine] = useState(liked), box = useRef<HTMLDialogElement>(null);
  useEffect(() => { document.title = 'OLEA · Tienda'; }, []);
  useEffect(() => { if (open) box.current?.showModal(); }, [open]);
  const like = (id: string) => { const next = mine.includes(id) ? mine.filter(q => q !== id) : [...mine, id]; setMine(next); try { localStorage.setItem(LIKED, JSON.stringify(next)); } catch { /* sin guardar */ } };
  const list = PRODUCTS.filter(p => group === 'Todo' || (group === 'Del mar' ? p.ocean : p.group === group));
  return <div className="plain shop"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/laminas">Hacer una lámina</Link><Link to="/marca">Marca</Link></nav>
    <header><h1>Cosas con sur</h1><p>Objetos pensados para hacerse con plástico que ya estuvo en el mar. Por ahora son diseños: ninguno está a la venta.</p></header>
    <div className="shop-tabs" role="group" aria-label="Categoría">{GROUPS.map(g => <button key={g} type="button" aria-pressed={g === group} onClick={() => setGroup(g)}>{g}</button>)}</div>
    <ul className="shelf" data-all={group === 'Todo' || undefined}>{list.map(p => <li key={p.id}><button type="button" onClick={() => setOpen(p)}><img src={`${B}marca/merch/${p.id}.webp`} alt="" loading="lazy" width="1200" height="1200" /><b>{p.name}</b><span>{p.line}</span></button></li>)}</ul>
    <section className="sea"><h2>De red perdida a bandeja</h2><ol><li><b>Se recoge</b><span>Redes, boyas y tapas.</span></li><li><b>Se lava y se tritura</b><span>Cada color por aparte.</span></li><li><b>Se prensa</b><span>Con calor, sin pintura.</span></li><li><b>Se corta</b><span>Lo que sobra vuelve al molino.</span></li></ol></section>
    <section className="move"><h2>Una pieza. Un kilo menos.</h2><p>Queremos un movimiento, no solo una tienda: cada objeto pagaría la recogida de un peso fijo de basura, con acta, foto y balanza.</p><ol><li><b>Compras</b><span>La pieza dice cuántos kilos paga.</span></li><li><b>Se recoge</b><span>Una cuadrilla local, con contrato y sueldo.</span></li><li><b>Se pesa</b><span>El acta queda pública, con lugar y fecha.</span></li><li><b>Lo ves en el mapa</b><span>Tu kilo, donde salió del mar.</span></li></ol><p className="move-src">Así trabaja <a href="https://4oceanfoundation.org/" target="_blank" rel="noreferrer">4ocean</a>, que publica sus kilos cada mes. OLEA no tiene relación con ellos y todavía no recoge ni cobra. Para las joyas, el modelo es el certificado de origen, como el de <a href="https://muzo.co/" target="_blank" rel="noreferrer">Muzo</a>. Tampoco hay relación.</p></section>
    <h2>Lo que prometemos antes de vender</h2><div className="vow">{VOWS.map(([a, b]) => <details key={a}><summary>{a}</summary><p>{b}</p></details>)}</div>
    <dialog ref={box} className="shop-card" onClose={() => setOpen(null)} onClick={e => { if (e.target === e.currentTarget) box.current?.close(); }} aria-label={open?.name}>{open && <div style={{ background: open.floor, color: inkOn(open.floor) }}><img src={`${B}marca/merch/${open.id}.webp`} alt={`${open.name}, imagen en 3D`} width="1200" height="1200" /><div><h2>{open.name}</h2><p>{open.line}</p><p>{open.made}</p><small>{open.plan}</small>
      {open.buy ? <a className="plain-main" href={open.buy.url} target="_blank" rel="noreferrer">Comprar por {open.buy.price}</a> : open.id === 'afiches' ? <Link className="plain-main" to="/laminas">Hacer el mío</Link> : <button type="button" className="plain-main" aria-pressed={mine.includes(open.id)} onClick={() => like(open.id)}>{mine.includes(open.id) ? 'Guardado en tu lista' : 'Lo quiero'}</button>}
      {(open.id === 'tarjetas' || open.id === 'acero') && <Link className="plain-main plain-more" to="/aportes">Ver cómo funciona</Link>}{open.id === 'rov' && <Link className="plain-main plain-more" to="/observatory?ver=modelos">Verlo en 3D</Link>}<button type="button" className="plain-main plain-more" onClick={() => box.current?.close()}>Cerrar</button></div></div>}</dialog>
    {mine.length > 0 && <p className="easel-end">Tu lista: {mine.map(id => PRODUCTS.find(p => p.id === id)?.name).filter(Boolean).join(', ')}. Se guarda en este navegador.</p>}</div>;
}
