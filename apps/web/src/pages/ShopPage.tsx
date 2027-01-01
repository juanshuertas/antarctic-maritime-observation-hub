// SPDX-License-Identifier: AGPL-3.0-or-later
// La tienda: objetos propios. Hoy muestra diseños; el botón de compra aparece cuando la pieza existe.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import './plain.css';
import './shop.css';
import { PAY_URL, PLANNED, planned } from '../lib/shop';
import { collection, type ShopEntry } from '../lib/shopCollection';
import './shopCollection.css';

const LIKED = 'olea:tienda:v1', liked = (): string[] => { try { const v = JSON.parse(localStorage.getItem(LIKED) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
const VOWS: [string, string][] = [['Decir de dónde salió el plástico', 'Cada pieza llevará el lugar de recolección, el peso y el porcentaje reciclado. Sin prueba del proveedor, no se imprime la palabra «reciclado».'],
  ['Limpiar el sur con cada venta', 'La idea es que una parte fija vaya a recoger basura marina en la Antártida. Falta firmar con una organización que trabaje allí; hasta entonces no se cobra ni se promete una cifra.'],
  ['Empacar sin plástico', 'Papel reciclado y nada más. Seguimos los criterios del Blue Standard de Oceanic Global. OLEA todavía no tiene esa verificación y no usa su sello.'],
  ['Hacer pocas', 'Series cortas y numeradas. Si se rompe, se arregla o vuelve al molino.']];

// Las variantes públicas llevan sufijos numéricos. Excluir las versiones privadas desde la compilación.
const sources = import.meta.glob<string>([
  '../assets/tienda/*.{png,webp}',
  '!../assets/tienda/*-[a-z]*.{png,webp}',
], {
  eager: true, query: '?url', import: 'default',
});
const published = new Map(Object.entries(sources).map(([file, url]) =>
  [file.slice(file.lastIndexOf('/') + 1, file.lastIndexOf('.')), url]));

const catalog = collection(published, false);
const B = import.meta.env.BASE_URL;
// Secciones en el orden de las fichas. Lo que no tiene serie va con la ropa.
const SECTIONS = [...new Set(catalog.map(p => p.series ?? 'Ropa'))].map(name =>
  ({ name, items: catalog.filter(p => (p.series ?? 'Ropa') === name) }));
const GROUPS = ['Todo', ...SECTIONS.map(s => s.name)];

export default function ShopPage() {
  const [group, setGroup] = useState('Todo');
  const [selected, setSelected] = useState<number | null>(null);
  const [mine, setMine] = useState(liked);
  const visible = SECTIONS.filter(sec => group === 'Todo' || sec.name === group);
  const list = visible.flatMap(sec => sec.items);
  const shots = list.reduce((n, p) => n + p.photos.length, 0);
  useEffect(() => { document.title = 'OLEA · Tienda'; }, []);

  function like(id: string) {
    const next = mine.includes(id) ? mine.filter(q => q !== id) : [...mine, id];
    setMine(next);
    try { localStorage.setItem(LIKED, JSON.stringify(next)); } catch { /* sin guardar */ }
  }

  return <div className="plain shop">
    <div className="shop-top">
      <img src={`${B}marca/logo-azul.svg`} alt="OLEA" width="128" height="37" />
      <nav><Link to="/observatory">Volver al mapa</Link><Link to="/laminas">Hacer una lámina</Link><Link to="/marca">Marca</Link></nav>
    </div>
    <header>
      <h1>Cosas con sur</h1>
      <p>Objetos pensados para hacerse con plástico que ya estuvo en el mar.</p>
      <p className="shop-now">Nada está a la venta todavía. Las imágenes son propuestas de diseño y los precios son estimaciones.</p>
    </header>
    <div className="shop-tabs" role="group" aria-label="Categoría">
      {GROUPS.map(g => <button key={g} type="button" aria-pressed={g === group} onClick={() => setGroup(g)}>{g}</button>)}
    </div>
    <p className="shop-count" role="status">{list.length} {list.length === 1 ? 'diseño' : 'diseños'} · {shots} {shots === 1 ? 'imagen' : 'imágenes'}</p>
    {visible.map(sec => <section key={sec.name} className="shop-section" data-section={sec.name}>
      <h2>{sec.name}</h2>
      <ul className="shelf">{sec.items.map(p => {
        const i = list.indexOf(p);
        return <li key={p.id}><button type="button" aria-haspopup="dialog" onClick={() => setSelected(i)}>
          <img src={p.photos[0].src} alt="" loading={i < 6 ? 'eager' : 'lazy'} width="1200" height="1200" />
          <b>{p.name}</b><span>{p.line}</span>
          {p.photos.length > 1 && <em>{p.photos.length} vistas</em>}
          {planned(p.id) && <em>{planned(p.id)}{PLANNED[p.id] !== 'encargo' && ' previsto'}</em>}
        </button></li>;
      })}</ul>
    </section>)}
    {group === 'Todo' && <section className="liga"><h2>Liga Polar</h2><p>Un equipo que no existe, de 1996, con uniforme propio. Entrena seis meses de noche.</p><p className="liga-gap">Espacio para una colaboración, cuando la firmen.</p></section>}
    <section className="cifras"><h2>Dígitos vivos</h2><p>El estampado original se inspira en datos. Cada columna es un año y cada número, el hielo marino antártico de esa fecha, en millones de km². Brilla más cuando hay más hielo. El rosa es menos que el promedio de 1981 a 2010. Las imágenes generadas de la colección son ilustrativas y no permiten leer mediciones reales.</p><a href="https://nsidc.org/data/seaice_index" target="_blank" rel="noreferrer">NSIDC, Sea Ice Index v4</a></section>
    <section className="sea"><h2>De red perdida a bandeja</h2><ol><li><b>Se recoge</b><span>Redes, boyas y tapas.</span></li><li><b>Se lava y se tritura</b><span>Cada color por aparte.</span></li><li><b>Se prensa</b><span>Con calor, sin pintura.</span></li><li><b>Se corta</b><span>Lo que sobra vuelve al molino.</span></li></ol></section>
    <section className="move"><h2>Una pieza. Un kilo menos.</h2><p>Queremos un movimiento, no solo una tienda: cada objeto pagaría la recogida de un peso fijo de basura, con acta, foto y balanza.</p><ol><li><b>Compras</b><span>La pieza dice cuántos kilos paga.</span></li><li><b>Se recoge</b><span>Una cuadrilla local, con contrato y sueldo.</span></li><li><b>Se pesa</b><span>El acta queda pública, con lugar y fecha.</span></li><li><b>Lo ves en el mapa</b><span>Tu kilo, donde salió del mar.</span></li></ol><p className="move-src">Así trabaja <a href="https://4oceanfoundation.org/" target="_blank" rel="noreferrer">4ocean</a>, que publica sus kilos cada mes. OLEA no tiene relación con ellos y todavía no recoge ni cobra. Para las joyas, el modelo es el certificado de origen, como el de <a href="https://muzo.co/" target="_blank" rel="noreferrer">Muzo</a>. Tampoco hay relación.</p></section>
    <h2>Lo que prometemos antes de vender</h2><div className="vow">{VOWS.map(([a, b]) => <details key={a}><summary>{a}</summary><p>{b}</p></details>)}</div>
    {selected !== null && list[selected] &&
      <Viewer entries={list} index={selected} preview={false} mine={mine} like={like}
        select={setSelected} close={() => setSelected(null)} />}
    {mine.length > 0 && <p className="easel-end">Tu lista: {mine.map(id => catalog.find(p => p.id === id)?.name).filter(Boolean).join(', ')}. Se guarda en este navegador.</p>}
  </div>;
}

interface ViewerProps {
  entries: ShopEntry[];
  index: number;
  preview: boolean;
  mine: string[];
  like: (id: string) => void;
  select: (index: number) => void;
  close: () => void;
}

export function Viewer({ entries, index, preview, mine, like, select, close }: ViewerProps) {
  const box = useRef<HTMLDialogElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const [shot, setShot] = useState(0);
  const [zoom, setZoom] = useState(false);
  const open = entries[index];
  const photo = open.photos[shot];
  useEffect(() => { box.current?.showModal(); }, []);

  function move(step: number) {
    if (!controls.current?.contains(document.activeElement)) {
      controls.current?.querySelector('button')?.focus();
    }
    setShot(0);
    setZoom(false);
    select((index + step + entries.length) % entries.length);
    box.current?.scrollTo(0, 0);
  }

  return <dialog className="shop-inspector" ref={box} onClose={close}
    onClick={e => { if (e.target === e.currentTarget) box.current?.close(); }}
    aria-labelledby="shop-title"
    onKeyDown={e => {
      if (entries.length < 2 || e.ctrlKey || e.altKey || e.metaKey || zoom) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        move(e.key === 'ArrowRight' ? 1 : -1);
      }
    }}>
    <div className="shop-tools" ref={controls}>
      {entries.length > 1 && <>
        <button type="button" aria-label="Diseño anterior" onClick={() => move(-1)}>←</button>
        <span aria-live="polite">{index + 1} / {entries.length}</span>
        <button type="button" aria-label="Diseño siguiente" onClick={() => move(1)}>→</button>
      </>}
      <button type="button" className="shop-close" onClick={() => box.current?.close()}>Cerrar ×</button>
    </div>
    <div className="shop-details" data-zoom={zoom || undefined}>
      <div className="shop-picture">
        <button type="button" className="shop-zoom" onClick={() => setZoom(!zoom)} aria-label={zoom ? 'Reducir imagen' : 'Ampliar imagen'} aria-pressed={zoom}>
          <img key={photo.id} src={photo.src} alt={open.name + ' · ' + photo.label} />
        </button>
        <div className="shop-links">
          <button type="button" onClick={() => setZoom(!zoom)} aria-pressed={zoom}>{zoom ? 'Reducir' : 'Ampliar'}</button>
          <a href={photo.src} target="_blank" rel="noreferrer">Abrir original ↗</a>
        </div>
        {open.photos.length > 1 && <div className="shop-shots" role="group" aria-label="Vistas del diseño">
          {open.photos.map((p, i) => <button key={p.id} type="button" aria-pressed={i === shot}
            onClick={() => { setShot(i); setZoom(false); }}>
            <img src={p.src} alt="" width="48" height="48" />{p.label}
          </button>)}
        </div>}
      </div>
      <div className="shop-description">
        <small>{open.series ?? open.group}{preview && ' · ' + photo.id + '.png'}</small>
        <h2 id="shop-title" aria-live="polite">{open.name}</h2>
        <p>{open.line}</p><p>{open.made}</p><small>{open.plan}</small>
        {open.notice && <small>{open.notice}</small>}
        {preview ? <small className="check-note">Diseño conceptual. Los materiales y las medidas son propuestas.</small> :
          <>{planned(open.id) && <p className="shop-price"><b>{planned(open.id)}</b><span>{PLANNED[open.id] === 'encargo' ? 'Se cotiza con el metal y la piedra del día. Todavía no recibimos encargos.' : 'Precio previsto. Todavía no está a la venta.'}</span></p>}
      {open.buy || (PAY_URL && typeof PLANNED[open.id] === 'number') ? <a className="plain-main" href={open.buy?.url ?? PAY_URL} target="_blank" rel="noreferrer">Pagar con Nequi o tarjeta</a> : open.id === 'afiches' ? <Link className="plain-main" to="/laminas">Hacer el mío</Link> : <button type="button" className="plain-main" aria-pressed={mine.includes(open.id)} onClick={() => like(open.id)}>{mine.includes(open.id) ? 'En tu lista' : 'Avísame'}</button>}
      {(open.id === 'tarjetas' || open.id === 'acero') && <Link className="plain-main plain-more" to="/aportes">Ver cómo funciona</Link>}{open.id === 'rov' && <Link className="plain-main plain-more" to="/observatory?ver=modelos">Verlo en 3D</Link>}{mine.includes(open.id) && <small className="shop-note" role="status">Quedó en tu lista, en este navegador. No pedimos datos, así que el aviso eres tú: vuelve a mirar.</small>}</>}
      </div>
    </div>
  </dialog>;
}
