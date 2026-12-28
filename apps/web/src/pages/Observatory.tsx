// SPDX-License-Identifier: AGPL-3.0-or-later
// Página principal: un mapa, tres vistas y un menú corto. Todo lo demás se abre encima del mapa.
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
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
const PhotoAntarctica = lazy(() => import('../components/PhotoAntarctica'));
const IceDive = lazy(() => import('../components/IceDive'));
const SeabedView = lazy(() => import('../components/SeabedView'));
const OceanWaves = lazy(() => import('../components/OceanWaves'));
const ObservationModal = lazy(() => import('../components/ObservationModal'));

/** Lo que más se usa va arriba, grande. Lo demás, por lo que uno quiere hacer. */
const TOP: [string, string, string, string][] = [['?ver=satelites', 'Qué se mueve ahora', 'What is moving now', 'var(--turquesa)'], ['?ver=camaras', 'OLEA TV', 'OLEA TV', '#cfe8f5'], ['?ver=observar', 'Registrar algo', 'Record something', 'var(--amarillo)'], ['?ver=reportes', 'Hacer un reporte', 'Make a report', 'var(--naranja)'], ['?ver=fotos4d', 'La Antártida en 4D', 'Antarctica in 4D', '#c9bcff'], ['/laminas', 'Arte con datos', 'Data art', 'var(--rosa)']];
const MENU: [string, string, [string, string, string, string][]][] = [
  ['Mirar', 'Look', [
    ['?ver=camaras', 'OLEA TV', 'OLEA TV', 'televisión cámaras en vivo live bases barcos youtube 4D 360'], ['?ver=fotos4d', 'La Antártida en 4D', 'Antarctica in 4D', 'fotos turistas científicos splat gaussian nube puntos redes'], ['?ver=satelital', 'Satélites', 'Satellites', 'imágenes nasa modis viirs worldview hielo nubes descargar comparar'], ['?ver=3d', 'Mapa 3D', '3D map', 'tierra globo satélites'], ['?ver=puente', 'Desde un barco', 'From a ship', 'vista de puente navegación'], ['?ver=fondo', 'Fondo del mar', 'Seabed', 'fotos weddell 3D'], ['?ver=hielo', 'Bajo el hielo', 'Under the ice', 'especies buceo'], ['?ver=modelos', 'Visor 3D', '3D viewer', 'rov modelo glb splat'], ['?ver=redes', 'Redes', 'Social', 'actividad mapa de calor'],
  ]],
  ['Entender', 'Understand', [
    ['/pronostico', 'Pronóstico', 'Forecast', 'drake hielo nivel del mar'], ['?ver=batimetria', 'Profundidades', 'Depths', 'batimetría'], ['?ver=geofisica', 'Geofísica', 'Geophysics', 'gravedad sismos placas'], ['/expeditions', 'Expediciones', 'Expeditions', 'colombia programas historia'], ['/revistas', 'Revistas', 'Magazines', 'informes scar sectores'], ['?ver=ods', 'Objetivos globales', 'Global goals', 'ods desarrollo sostenible'], ['?ver=datos', 'Datos y fuentes', 'Data and sources', 'capas licencia procedencia'],
  ]],
  ['Participar', 'Take part', [
    ['/passport', 'Mi pasaporte', 'My passport', 'tarjeta nfc sellos credencial'], ['/titulo', 'Títulos', 'Titles', 'diploma nobiliario duquesa conde nácar'], ['/logros', 'Mis logros', 'My achievements', 'pregunta del día copos'], ['/opportunities', 'Becas y plazos', 'Grants and deadlines', 'oportunidades convocatorias'], ['/licitaciones', 'Licitaciones', 'Public tenders', 'secop contratos seguridad marítima rov empresa'], ['/telefono', 'Conectar mi teléfono', 'Connect my phone', 'qr app'], ['/verificar', 'Verificar un código', 'Verify a code', 'credencial reporte firma'], ['/field/device-test', 'Probar sensores', 'Test sensors', 'gps brújula cámara'],
  ]],
  ['Crear', 'Create', [
    ['?ver=obras', 'Obras 4D', '4D art', 'galería fluidos expediciones mares'], ['?ver=sala', 'Sala y eventos', 'Hall and events', 'dj exposición'], ['/viva', 'Lámina viva', 'Living print', 'realidad aumentada cámara'], ['/tienda', 'Tienda', 'Shop', 'objetos merch plástico reciclado'], ['/aportes', 'Aportes', 'Giving', 'tarjeta débito crédito corales manglares criptomoneda fondo'], ['/core11', 'Core 11', 'Core 11', 'rov robot submarino'], ['/marca', 'Marca', 'Brand', 'logo colores manual'],
  ]],
  ['Archivo', 'Archive', [['/cobertura-ais-radar', 'AIS y radar, Livingston', 'AIS and radar, Livingston', 'cuaderno'], ['/mapas-clasicos', 'Mapas anteriores', 'Earlier maps', 'globo mercator'], ['/credits', 'Créditos y licencias', 'Credits and licences', '']]],
];
const plain = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const STARTS = ['datos', 'reportes', 'camaras', 'obras', 'sala', 'puente', 'ods', 'satelites', 'satelital', 'batimetria', 'geofisica', 'redes'];

export default function Observatory() {
  const [params, setParams] = useSearchParams(), { language, setLanguage } = useI18nStore();
  const english = language !== 'es', t = (es: string, en: string) => (english ? en : es);
  const plane = params.get('plano') === 'spilhaus' ? 'spilhaus' : 'polar', view = params.get('ver') ?? '';
  const [menu, setMenu] = useState(false), [find, setFind] = useState(''), [intro, setIntro] = useState(() => !view && introDue()), [sea, setSea] = useState<[number, number] | null>(null), opener = useRef<HTMLButtonElement>(null), first = useRef<HTMLButtonElement>(null);
  const put = (key: string, value: string | null) => setParams(p => { const q = new URLSearchParams(p); if (value) q.set(key, value); else q.delete(key); if (value === 'satelital') q.delete('plano'); return q; }, { replace: true });
  useEffect(() => { document.title = 'OLEA · Ojo Polar'; const id = setTimeout(() => earn('mapa'), introDue() ? 14000 : 6000); return () => clearTimeout(id); }, []);
  useEffect(() => { const goal = ({ '3d': 'orbita', puente: 'puente', datos: 'fuentes' } as Record<string, string>)[view]; if (goal) earn(goal); }, [view]);
  useEffect(() => { if (menu) first.current?.focus(); }, [menu]);
  const close = () => { setMenu(false); opener.current?.focus(); };
  const start = STARTS.includes(view) ? view as Start : undefined;
  const item = (to: string, name: string, style?: CSSProperties) => to.startsWith('?') ? <button key={to} type="button" style={style} onClick={() => { put('ver', to.slice(5)); setMenu(false); }}>{name}</button> : to.startsWith('/') ? <Link key={to} to={to} style={style}>{name}</Link> : <a key={to} href={import.meta.env.BASE_URL + to} style={style}>{name}</a>;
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
      {view === 'hielo' && <IceDive english={english} close={() => put('ver', null)} find={code => setParams(code ? { especie: code } : { especie: 'todas' }, { replace: true })} />}
      {view === 'fotos4d' && <PhotoAntarctica english={english} close={() => put('ver', null)} camera={key => setParams({ ver: 'camaras', canal: key }, { replace: true })} />}
      {view === 'fondo' && <SeabedView english={english} close={() => put('ver', null)} />}
      {view === 'modelos' && <OleaVisor3D english={english} onClose={() => put('ver', null)} />}
      {view === 'observar' && <ObservationModal isOpen onClose={() => put('ver', null)} onSave={r => { addRecord(r); earn('registro'); if (r.latitude !== null) earn('lugar'); if (r.location_source === 'browser' && r.latitude !== null && r.latitude < -60) earn('sur60'); }} />}
    </Suspense>
    {menu && <div className="obs-menu" role="dialog" aria-modal="true" aria-label={t('Menú', 'Menu')} onClick={e => { if (e.target === e.currentTarget) close(); }}><div>
      <p><label>{t('Idioma', 'Language')} <select value={language} onChange={e => setLanguage(e.target.value as typeof language)}>{SUPPORTED_LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.nativeName}</option>)}</select></label>
        <button type="button" ref={first} onClick={close}>{t('Cerrar', 'Close')}</button></p>
      <input type="search" value={find} onChange={e => setFind(e.target.value)} placeholder={t('¿Qué buscas?', 'What are you looking for?')} aria-label={t('Buscar en el menú', 'Search the menu')} />
      {!find.trim() && <div className="obs-top">{TOP.map(([to, a, b, color]) => item(to, t(a, b), { background: color }))}</div>}
      <div className="obs-groups">{MENU.map(([es, en, items]) => { const list = items.filter(([, a, b, more]) => !find.trim() || plain(`${a} ${b} ${more} ${es}`).includes(plain(find.trim()))); return list.length > 0 && <section key={es}><h2>{t(es, en)}</h2><ul>{list.map(([to, a, b]) => <li key={to}>{item(to, t(a, b))}</li>)}</ul></section>; })}</div>
      <button type="button" className="obs-again" onClick={() => { setMenu(false); setIntro(true); }}>{t('Ver la entrada otra vez', 'Play the intro again')}</button>
      <p className="obs-made"><i aria-hidden="true" />{t('Hecho en Colombia. Proyecto independiente.', 'Made in Colombia. Independent project.')}</p></div></div>}
  </div>;
}
