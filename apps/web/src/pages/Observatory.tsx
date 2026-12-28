// SPDX-License-Identifier: AGPL-3.0-or-later
// Página principal: un mapa, tres vistas y un menú corto. Todo lo demás se abre encima del mapa.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import './observatory.css';
import { SUPPORTED_LANGUAGES, useI18nStore } from '../lib/i18n';
import { MARK_SMALL } from '../lib/brand';
import { addRecord } from '../lib/field-records';
import { earn } from '../lib/achievements';
import Intro, { introDue } from '../components/Intro';
import type { Start } from '../components/LivingMap';

const LivingAtlas = lazy(() => import('../components/LivingAtlas'));
const LivingGlobe = lazy(() => import('../components/LivingGlobe'));
const OleaVisor3D = lazy(() => import('../components/OleaVisor3D'));
const SeabedView = lazy(() => import('../components/SeabedView'));
const OceanWaves = lazy(() => import('../components/OceanWaves'));
const ObservationModal = lazy(() => import('../components/ObservationModal'));

const MENU: [string, string, [string, string, string, string][]][] = [
  ['Ver en el mapa', 'See on the map', [
    ['?ver=satelites', 'Satélites, aviones y barcos', 'Satellites, aircraft and ships', 'Lo que se está moviendo ahora'],
    ['?ver=3d', 'Mapa 3D', '3D map', 'La Tierra con sus satélites, barcos, aviones y bases'],
    ['?ver=modelos', 'Visor 3D', '3D viewer', 'Mira de cerca el ROV, un bloque de la Antártida o tu propio modelo'],
    ['?ver=puente', 'Vista de puente', 'Bridge view', 'Un barco real desde atrás, con el fondo y la costa que tiene cerca'],
    ['?ver=fondo', 'Fondo marino en 3D', 'Seabed in 3D', 'Fotos reales del mar de Weddell, para recorrerlas de cerca'],
    ['?ver=batimetria', 'Batimetría', 'Bathymetry', 'Profundidades y nombres del fondo'],
    ['?ver=geofisica', 'Geofísica', 'Geophysics', 'Gravedad, sedimento, placas, fallas y sismos'],
    ['?ver=redes', 'Actividad en redes', 'Social activity', 'Mapa de calor con lo publicado en los últimos 30 días'],
    ['?ver=camaras', 'Cámaras en vivo y 4D', 'Cameras, live and 4D', 'Bases, barcos polares y YouTube, con lo que reconoce el modelo'],
    ['?ver=ods', 'Objetivos de Desarrollo Sostenible', 'Sustainable Development Goals', 'Qué capas responden a cada ODS'],
    ['?ver=datos', 'Datos y fuentes', 'Data and sources', 'Cada capa con su origen, licencia y huella'],
  ]],
  ['Investigadores', 'Researchers', [
    ['/passport', 'Pasaporte y tarjeta NFC', 'Passport and NFC card', 'Tu libreta, sellos y credencial firmada'],
    ['/logros', 'Logros y pregunta del día', 'Achievements and daily question', 'Lo que has mirado, comprobado y registrado'],
    ['/opportunities', 'Oportunidades', 'Opportunities', 'Becas y convocatorias con su fecha de cierre'],
    ['/revistas', 'Revistas e informes', 'Magazines and reports', 'Por sector y por tema del SCAR 2026, con tu firma y código QR'],
    ['/verificar', 'Verificar una credencial o reporte', 'Verify a credential or report', ''],
    ['/expeditions', 'Expediciones', 'Expeditions', 'Las doce de Colombia y las de los 34 programas antárticos'],
  ]],
  ['Teléfono y campo', 'Phone and field', [
    ['?ver=observar', 'Observar', 'Observe', 'Registrar lo que ves, con foto y posición'],
    ['/telefono', 'Conectar mi teléfono', 'Connect my phone', 'Pasa registros y posición con un código QR'],
    ['/core11', 'Core 11, el ROV de OLEA', 'Core 11, OLEA’s ROV', 'El robot submarino que sale de este proyecto'],
    ['/field/device-test', 'Probar sensores', 'Test sensors', 'GPS, cámara y brújula'],
  ]],
  ['Obras y océano', 'Art and ocean', [
    ['?ver=sala', 'Sala de arte y eventos', 'Art hall and events', 'Recorre las obras, crea un evento o usa el modo DJ'],
    ['?ver=obras', 'Obras 4D y cuadros de fluidos', '4D art and fluid paintings', 'Expediciones, mares y corrientes'],
    ['/pronostico', 'Pronóstico', 'Forecast', 'Drake, nivel del mar y hielo'],
    ['inmersion/', 'Bajo el hielo', 'Under the ice', '39 especies antárticas'],
    ['/cobertura-ais-radar', 'AIS y radar en Livingston', 'AIS and radar, Livingston', 'Abre la salida del cuaderno'],
    ['/mapas-clasicos', 'Mapas anteriores', 'Earlier maps', 'Globo, satélite y Mercator'],
    ['/marca', 'Marca', 'Brand', 'Logo, colores y archivos para descargar'],
    ['/credits', 'Créditos y licencias', 'Credits and licences', ''],
  ]],
];
const STARTS = ['datos', 'reportes', 'camaras', 'obras', 'sala', 'puente', 'ods', 'satelites', 'batimetria', 'geofisica', 'redes'];

export default function Observatory() {
  const [params, setParams] = useSearchParams(), { language, setLanguage } = useI18nStore();
  const english = language !== 'es', t = (es: string, en: string) => (english ? en : es);
  const plane = params.get('plano') === 'spilhaus' ? 'spilhaus' : 'polar', view = params.get('ver') ?? '';
  const [menu, setMenu] = useState(false), [intro, setIntro] = useState(() => !view && introDue()), [sea, setSea] = useState<[number, number] | null>(null), opener = useRef<HTMLButtonElement>(null), first = useRef<HTMLButtonElement>(null);
  const put = (key: string, value: string | null) => setParams(p => { const q = new URLSearchParams(p); if (value) q.set(key, value); else q.delete(key); return q; }, { replace: true });
  useEffect(() => { document.title = 'OLEA · Ojo Polar'; const id = setTimeout(() => earn('mapa'), introDue() ? 14000 : 6000); return () => clearTimeout(id); }, []);
  useEffect(() => { const goal = ({ '3d': 'orbita', puente: 'puente', datos: 'fuentes' } as Record<string, string>)[view]; if (goal) earn(goal); }, [view]);
  useEffect(() => { if (menu) first.current?.focus(); }, [menu]);
  const close = () => { setMenu(false); opener.current?.focus(); };
  const start = STARTS.includes(view) ? view as Start : undefined;
  const introEnd = useCallback(() => setIntro(false), []);
  return <div className="obs" onKeyDown={e => { if (e.key === 'Escape' && menu) close(); }}>
    {intro && <Intro english={english} done={introEnd} />}
    <header>
      <Link to="/observatory" className="obs-name"><svg viewBox="-50 -50 100 100" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d={MARK_SMALL} /></svg><b>OLEA</b><i aria-hidden="true" /><span>{t('Ojo Polar', 'Polar Eye')}</span></Link>
      <div role="group" aria-label={t('Vista', 'View')} className="obs-views">
        <button type="button" aria-pressed={plane === 'polar' && view !== '3d'} onClick={() => { setParams({}, { replace: true }); }}>Polar</button>
        <button type="button" aria-pressed={plane === 'spilhaus' && view !== '3d'} onClick={() => { setParams({ plano: 'spilhaus' }, { replace: true }); }} title="Spilhaus · ESRI:54099">{t('Un océano', 'One ocean')}</button>
        <button type="button" aria-pressed={view === '3d'} onClick={() => put('ver', '3d')} title={t('Mapa 3D', '3D map')}>3D</button>
      </div>
      <div className="obs-tools"><button type="button" className="obs-observe" onClick={() => put('ver', 'observar')}>{t('Observar', 'Observe')}</button>
        <button type="button" ref={opener} aria-expanded={menu} onClick={() => setMenu(true)}>{t('Menú', 'Menu')}</button></div>
    </header>
    <main>
      <Suspense fallback={<p role="status" className="living-alert">{t('Cargando mapa…', 'Loading map…')}</p>}>
{view === '3d' ? <LivingGlobe english={english} onModels={() => put('ver', 'modelos')} /> : <>
        <LivingAtlas plane={plane} start={start} english={english} onStartClosed={() => put('ver', null)} onSea={(lon, lat, open) => { if (open) setSea([lon, lat]); }} /></>}
      </Suspense>
    </main>
    <Suspense fallback={null}>
      {sea && <OceanWaves english={english} lon={sea[0]} lat={sea[1]} onClose={() => setSea(null)} />}
      {view === 'fondo' && <SeabedView english={english} close={() => put('ver', null)} />}
      {view === 'modelos' && <OleaVisor3D english={english} onClose={() => put('ver', null)} />}
      {view === 'observar' && <ObservationModal isOpen onClose={() => put('ver', null)} onSave={r => { addRecord(r); earn('registro'); if (r.latitude !== null) earn('lugar'); if (r.location_source === 'browser' && r.latitude !== null && r.latitude < -60) earn('sur60'); }} />}
    </Suspense>
    {menu && <div className="obs-menu" role="dialog" aria-modal="true" aria-label={t('Menú', 'Menu')} onClick={e => { if (e.target === e.currentTarget) close(); }}><div>
      <p><label>{t('Idioma', 'Language')} <select value={language} onChange={e => setLanguage(e.target.value as typeof language)}>{SUPPORTED_LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.nativeName}</option>)}</select></label>
        <button type="button" ref={first} onClick={close}>{t('Cerrar', 'Close')}</button></p>
      {MENU.map(([es, en, items]) => <section key={es}><h2>{t(es, en)}</h2><ul>{items.map(([to, a, b, note]) => { const body = <><b>{t(a, b)}</b>{!english && note && <small>{note}</small>}</>; return <li key={to}>
        {to.startsWith('?') ? <button type="button" onClick={() => { put('ver', to.slice(5)); setMenu(false); }}>{body}</button> : to.startsWith('/') ? <Link to={to}>{body}</Link> : <a href={import.meta.env.BASE_URL + to}>{body}</a>}</li>; })}</ul></section>)}
      <button type="button" className="obs-again" onClick={() => { setMenu(false); setIntro(true); }}>{t('Ver la entrada otra vez', 'Play the intro again')}</button>
      <p className="obs-made"><i aria-hidden="true" />{t('Hecho en Colombia. Proyecto independiente.', 'Made in Colombia. Independent project.')}</p></div></div>}
  </div>;
}
