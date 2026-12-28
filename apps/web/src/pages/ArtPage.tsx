// SPDX-License-Identifier: AGPL-3.0-or-later
// Taller de láminas: eliges datos, color y formato; te llevas el archivo. No hay venta ni pago.
import { lazy, Suspense, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import './plain.css';
import './art.css';
import { FORMATS, LOOKS, PHRASES, WORKS, compose, phrase, type Format } from '../lib/art';
import { download, paint, pdf, sheet, standalone } from '../lib/pdf';
import { earn } from '../lib/achievements';


const NacreSphere = lazy(() => import('../components/NacreSphere')), OilPainting = lazy(() => import('../components/OilPainting')), NightWalk = lazy(() => import('../components/NightWalk'));
/** Espera a que la obra esté cerca de la pantalla: dos escenas 3D a la vez pesan mucho. */
function Later({ children }: { children: ReactNode }) { const box = useRef<HTMLDivElement>(null), [near, setNear] = useState(false); useEffect(() => { const w = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setNear(true); w.disconnect(); } }, { rootMargin: '200px' }); w.observe(box.current!); return () => w.disconnect(); }, []); return <div ref={box} style={{ minHeight: near ? undefined : '60vh' }}>{near && children}</div>; }
export default function ArtPage() {
  const [params] = useSearchParams(), [id, setId] = useState(() => WORKS.some(w => w.id === params.get('obra')) || params.get('obra') === 'frase' ? params.get('obra')! : WORKS[0].id), [data, setData] = useState<Record<string, unknown>>({}), [lookId, setLook] = useState('nacar'), [seed, setSeed] = useState(1), [format, setFormat] = useState<Format>('afiche'), [title, setTitle] = useState(''), [wall, setWall] = useState(false), [note, setNote] = useState(''), [table, setTable] = useState(false), [alive, setAlive] = useState(false);
  const words = id === 'frase', work = WORKS.find(w => w.id === id) ?? WORKS[0], look = LOOKS.find(l => l.id === lookId)!;
  useEffect(() => { document.title = 'OLEA · Taller de láminas'; }, []);
  useEffect(() => { let on = true; if (words || data[id]) return; setNote('Cargando los datos…'); work.load().then(d => { if (on) { setData(s => ({ ...s, [id]: d })); setNote(''); } }).catch(() => { if (on) setNote('Esos datos no están disponibles ahora. Prueba otra lámina.'); }); return () => { on = false; }; }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  const made = useMemo(() => words ? { svg: phrase(title, look, seed, format), made: null } : data[id] ? compose(work, data[id], look, seed, format, title.trim() || work.title) : null, [data, id, lookId, seed, format, title]); // eslint-disable-line react-hooks/exhaustive-deps
  const name = `OLEA_${id}_${lookId}_${seed}`, h = FORMATS[format].h;
  const take = async (kind: 'pdf' | 'png' | 'svg' | 'csv') => {
    if (!made) return; setNote('Preparando…'); const rows = made.made?.rows ?? [];
    try {
      if (kind === 'svg') download(new Blob([await standalone(made.svg)], { type: 'image/svg+xml' }), `${name}.svg`);
      else if (kind === 'png') download(await paint(made.svg, [2000, h * 2], 'image/png'), `${name}.png`);
      else if (kind === 'csv') download(new Blob(['\ufeff' + [['dato', 'valor'], ...rows, ['fuente', work.source], ['enlace', work.url]].map(r => r.map(v => `"${v.replace(/"/g, '""')}"`).join(',')).join('\n')], { type: 'text/csv' }), `${name}.csv`);
      else download(pdf([await sheet(made.svg, FORMATS[format].mm, 180)], `${title.trim() || (words ? PHRASES[0] : work.title)} · OLEA`), `${name}.pdf`);
      earn('lamina'); setNote('Descargado.');
    } catch { setNote('Este navegador no pudo crear el archivo. Prueba con SVG o con Chrome.'); }
  };
  return <div className="plain atelier"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/tienda">Tienda</Link><Link to="/observatory?ver=sala">Sala de arte</Link></nav>
    <h1>Datos incrustados en nácar</h1>
    <Suspense fallback={<div className="nacre" />}><NacreSphere /></Suspense>
    <p className="nacre-say">Gírala. Cada cifra es la velocidad del agua en ese punto, en centímetros por segundo, y cambia de color según desde dónde la mires. El nácar sobre laca es un oficio japonés de siglos; aquí lo hace el código.</p>
    <h2>Un cuadro que se puede rodear</h2>
    <Later><Suspense fallback={<div className="nacre" />}><OilPainting /></Suspense></Later>
    <p className="nacre-say">Estás de pie en un barco, en medio del estrecho. Las montañas salen del relieve medido; la luz, los témpanos y el barquito los puso la obra.</p>
    <h2>La noche polar</h2>
    <Later><Suspense fallback={<div className="nacre" />}><NightWalk /></Suspense></Later>
    <p className="nacre-say">Un viaje de las Shetland del Sur al mar de Ross. Cada farol es una base y cada esfera, un sitio que la gente visita. El relieve y las corrientes también son datos; la aurora y la nieve, no.</p>
    <h2>Cuelga un dato</h2>
    <section className="easel">
      <div className="easel-view" data-wall={wall || undefined} data-format={format}>{made ? <div className="print" data-alive={alive || undefined} dangerouslySetInnerHTML={{ __html: made.svg }} /> : <p role="status">{note}</p>}</div>
      <div className="easel-tools">
        <ul className="works" aria-label="Lámina">{WORKS.map(w => <li key={w.id}><button type="button" aria-pressed={w.id === id} onClick={() => { setId(w.id); setTitle(''); setTable(false); }}>{w.title}</button></li>)}<li><button type="button" aria-pressed={words} onClick={() => { setId('frase'); setTitle(PHRASES[0]); setTable(false); }}>Una frase con carácter</button></li></ul>
        <p>{words ? 'Escribe la tuya o pide otra.' : work.how}</p>
        <div className="looks" role="group" aria-label="Color">{LOOKS.map(l => <button key={l.id} type="button" aria-pressed={l.id === lookId} aria-label={l.name} title={l.name} style={{ background: l.id === 'nacar' ? 'conic-gradient(from 40deg,#7df5dc,#6aa8ff,#c08cff,#ff9fd2,#ffd9a0,#7df5dc)' : `linear-gradient(135deg,${l.bg} 58%,${l.c[0] === l.bg ? l.c[1] : l.c[0]} 0 76%,${l.c[1]} 0)` }} onClick={() => setLook(l.id)} />)}</div>
        <input value={title} maxLength={words ? 90 : 34} placeholder={words ? PHRASES[0] : work.title} aria-label={words ? 'Frase' : 'Título de la lámina'} onChange={e => setTitle(e.target.value)} />
        <div className="plain-row">{(Object.keys(FORMATS) as Format[]).map(k => <button key={k} type="button" className="plain-main plain-more" aria-pressed={k === format} onClick={() => setFormat(k)}>{FORMATS[k].name}</button>)}</div>
        <div className="plain-row"><button type="button" className="plain-main plain-more" aria-pressed={wall} onClick={() => setWall(!wall)}>Verla en la pared</button><button type="button" className="plain-main plain-more" aria-pressed={alive} onClick={() => setAlive(!alive)}>Darle vida</button>{words ? <button type="button" className="plain-main plain-more" onClick={() => { setTitle(PHRASES[(PHRASES.indexOf(title) + 1) % PHRASES.length]); setSeed(s => s + 1); }}>Otra frase</button> : <>{work.shuffles && <button type="button" className="plain-main plain-more" title={work.shuffles} onClick={() => setSeed(s => s + 1)}>Barajar</button>}<button type="button" className="plain-main plain-more" aria-pressed={table} onClick={() => setTable(!table)}>Ver los números</button></>}</div>
        <div className="plain-row"><button type="button" className="plain-main" disabled={!made} onClick={() => void take('pdf')}>PDF para imprimir</button><button type="button" className="plain-main plain-more" disabled={!made} onClick={() => void take('png')}>PNG</button><button type="button" className="plain-main plain-more" disabled={!made} onClick={() => void take('svg')}>SVG</button>{!words && <button type="button" className="plain-main plain-more" disabled={!made} onClick={() => void take('csv')}>CSV</button>}</div>
        <p role="status">{made ? note : ''}</p>
        {table && made?.made && <div className="numbers"><table><tbody>{made.made.rows.map(([a, b], i) => <tr key={a + i}><th scope="row">{a}</th><td>{b}</td></tr>)}</tbody></table><a href={work.url} target="_blank" rel="noreferrer">{work.source}</a></div>}
      </div></section>
    <section className="wakes"><h2>Cuélgala y apúntale con el teléfono</h2><p>Cada lámina trae un código. Al abrirlo con la cámara, el dibujo se mueve sobre el papel. Sin aplicación y sin marca de agua.</p><Link className="plain-main" to="/viva">Probar la cámara</Link></section>
    <p className="easel-end">Todo se baja gratis. Si lo publicas, deja la fuente que trae al pie. <Link to="/tienda">Ver los objetos de la tienda</Link></p></div>;
}
