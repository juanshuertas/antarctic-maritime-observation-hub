// SPDX-License-Identifier: AGPL-3.0-or-later
// Página principal: un mapa, tres vistas y un menú corto. Todo lo demás se abre encima del mapa.
import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import './observatory.css';
import { SUPPORTED_LANGUAGES, useI18nStore } from '../lib/i18n';
import { addRecord } from '../lib/field-records';
import type { Start } from '../components/LivingMap';

const LivingAtlas = lazy(() => import('../components/LivingAtlas'));
const OleaVisor3D = lazy(() => import('../components/OleaVisor3D'));
const OceanWaves = lazy(() => import('../components/OceanWaves'));
const ObservationModal = lazy(() => import('../components/ObservationModal'));

const MENU: [string, string, [string, string, string, string][]][] = [
  ['En el mapa', 'On the map', [
    ['?ver=camaras', 'Cámaras en vivo y 4D', 'Cameras, live and 4D', 'Palmer, McMurdo y las demás bases'],
    ['?ver=obras', 'Obras 4D', '4D art', 'Expediciones de Colombia y mares antárticos'],
    ['?ver=reportes', 'Reportes', 'Reports', 'De la zona que tengas a la vista'],
    ['?ver=datos', 'Datos y fuentes', 'Data and sources', 'Cada capa con su origen, licencia y huella'],
  ]],
  ['Campo', 'Field', [
    ['?ver=observar', 'Observar', 'Observe', 'Registrar lo que ves, con foto y posición'],
    ['/passport', 'Pasaporte de campo', 'Field passport', 'Tus registros, sellos y archivo firmado'],
    ['/field/device-test', 'Probar mi teléfono', 'Test my phone', 'GPS, cámara y sensores'],
    ['/expeditions', 'Planear una expedición', 'Plan an expedition', 'Espacio de trabajo con datos de ejemplo'],
  ]],
  ['Océano', 'Ocean', [
    ['/pronostico', 'Pronóstico', 'Forecast', 'Drake, nivel del mar y hielo'],
    ['/cobertura-ais-radar', 'AIS y radar en Livingston', 'AIS and radar, Livingston', 'Abre la salida del cuaderno'],
    ['inmersion/', 'Bajo el hielo', 'Under the ice', '39 especies antárticas'],
  ]],
  ['Más', 'More', [
    ['/opportunities', 'Convocatorias', 'Calls and grants', 'Enlaces a los portales oficiales'],
    ['/mapas-clasicos', 'Mapas anteriores', 'Earlier maps', 'Globo, satélite y Mercator'],
    ['/credits', 'Créditos y licencias', 'Credits and licences', ''],
  ]],
];
const STARTS = ['datos', 'reportes', 'camaras', 'obras'];

export default function Observatory() {
  const [params, setParams] = useSearchParams(), { language, setLanguage } = useI18nStore();
  const english = language !== 'es', t = (es: string, en: string) => (english ? en : es);
  const plane = params.get('plano') === 'spilhaus' ? 'spilhaus' : 'polar', view = params.get('ver') ?? '';
  const [menu, setMenu] = useState(false), [sea, setSea] = useState<[number, number] | null>(null), opener = useRef<HTMLButtonElement>(null), first = useRef<HTMLButtonElement>(null);
  const put = (key: string, value: string | null) => setParams(p => { const q = new URLSearchParams(p); if (value) q.set(key, value); else q.delete(key); return q; }, { replace: true });
  useEffect(() => { document.title = 'OLEA · Ojo Polar'; }, []);
  useEffect(() => { if (menu) first.current?.focus(); }, [menu]);
  const close = () => { setMenu(false); opener.current?.focus(); };
  const start = STARTS.includes(view) ? view as Start : undefined;
  return <div className="obs" onKeyDown={e => { if (e.key === 'Escape' && menu) close(); }}>
    <header>
      <Link to="/observatory" className="obs-name"><img src={`${import.meta.env.BASE_URL}olea-symbol.svg`} alt="" /><b>OLEA</b><span>{t('Ojo Polar', 'Polar Eye')}</span></Link>
      <div role="group" aria-label={t('Vista', 'View')} className="obs-views">
        <button type="button" aria-pressed={plane === 'polar' && view !== '3d'} onClick={() => { setParams({}, { replace: true }); }}>Polar</button>
        <button type="button" aria-pressed={plane === 'spilhaus' && view !== '3d'} onClick={() => { setParams({ plano: 'spilhaus' }, { replace: true }); }} title="Spilhaus · ESRI:54099">{t('Un océano', 'One ocean')}</button>
        <button type="button" aria-pressed={view === '3d'} onClick={() => put('ver', '3d')}>3D</button>
      </div>
      <div className="obs-tools"><button type="button" className="obs-observe" onClick={() => put('ver', 'observar')}>{t('Observar', 'Observe')}</button>
        <button type="button" ref={opener} aria-expanded={menu} onClick={() => setMenu(true)}>{t('Menú', 'Menu')}</button></div>
    </header>
    <main>
      <Suspense fallback={<p role="status" className="living-alert">{t('Cargando mapa…', 'Loading map…')}</p>}>
        <LivingAtlas plane={plane} start={start} english={english} onStartClosed={() => put('ver', null)} onSea={(lon, lat, open) => { if (open) setSea([lon, lat]); }} />
      </Suspense>
    </main>
    <Suspense fallback={null}>
      {sea && <OceanWaves english={english} lon={sea[0]} lat={sea[1]} onClose={() => setSea(null)} />}
      {view === '3d' && <OleaVisor3D english={english} onClose={() => put('ver', null)} />}
      {view === 'observar' && <ObservationModal isOpen onClose={() => put('ver', null)} onSave={r => { addRecord(r); }} />}
    </Suspense>
    {menu && <div className="obs-menu" role="dialog" aria-modal="true" aria-label={t('Menú', 'Menu')} onClick={e => { if (e.target === e.currentTarget) close(); }}><div>
      <p><label>{t('Idioma', 'Language')} <select value={language} onChange={e => setLanguage(e.target.value as typeof language)}>{SUPPORTED_LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.nativeName}</option>)}</select></label>
        <button type="button" ref={first} onClick={close}>{t('Cerrar', 'Close')}</button></p>
      {MENU.map(([es, en, items]) => <section key={es}><h2>{t(es, en)}</h2><ul>{items.map(([to, a, b, note]) => { const body = <><b>{t(a, b)}</b>{!english && note && <small>{note}</small>}</>; return <li key={to}>
        {to.startsWith('?') ? <button type="button" onClick={() => { put('ver', to.slice(5)); setMenu(false); }}>{body}</button> : to.startsWith('/') ? <Link to={to}>{body}</Link> : <a href={import.meta.env.BASE_URL + to}>{body}</a>}</li>; })}</ul></section>)}
    </div></div>}
  </div>;
}
