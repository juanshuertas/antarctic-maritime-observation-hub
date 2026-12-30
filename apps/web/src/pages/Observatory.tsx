// SPDX-License-Identifier: AGPL-3.0-or-later
// Página principal: un mapa, tres vistas y un menú corto. Todo lo demás se abre encima del mapa.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import './observatory.css';
import { useI18nStore } from '../lib/i18n';
import { MARK_SMALL } from '../lib/brand';
import { addRecord } from '../lib/field-records';
import { earn } from '../lib/achievements';
import Intro, { introDue } from '../components/Intro';
import type { Start } from '../components/LivingMap';
import MapBar from '../components/MapBar';
import { targetByKey, useHub } from '../lib/living/hub';

const LivingAtlas = lazy(() => import('../components/LivingAtlas'));
const LivingGlobe = lazy(() => import('../components/LivingGlobe'));
const OleaVisor3D = lazy(() => import('../components/OleaVisor3D'));
const PhotoAntarctica = lazy(() => import('../components/PhotoAntarctica'));
const IceDive = lazy(() => import('../components/IceDive'));
const OjoMenu = lazy(() => import('../components/OjoMenu'));
const SeabedView = lazy(() => import('../components/SeabedView'));
const OceanWaves = lazy(() => import('../components/OceanWaves'));
const ObservationModal = lazy(() => import('../components/ObservationModal'));

const STARTS = ['datos', 'reportes', 'camaras', 'obras', 'sala', 'puente', 'ods', 'satelites', 'satelital', 'batimetria', 'geofisica', 'redes'];

export default function Observatory() {
  const [params, setParams] = useSearchParams(), { language } = useI18nStore();
  const english = language !== 'es', t = (es: string, en: string) => (english ? en : es);
  const plane = params.get('plano') === 'spilhaus' ? 'spilhaus' : 'polar', view = params.get('ver') ?? '';
  const [menu, setMenu] = useState(false), [intro, setIntro] = useState(() => !view && !params.get('lugar') && introDue()), [sea, setSea] = useState<[number, number] | null>(null), opener = useRef<HTMLButtonElement>(null);
  const put = (key: string, value: string | null) => setParams(p => { const q = new URLSearchParams(p); if (value) q.set(key, value); else q.delete(key); if (value === 'satelital') q.delete('plano'); return q; }, { replace: true });
  useEffect(() => { document.title = 'OLEA · Ojo Polar'; const id = setTimeout(() => earn('mapa'), introDue() ? 14000 : 6000); return () => clearTimeout(id); }, []);
  useEffect(() => { const goal = ({ '3d': 'orbita', puente: 'puente', datos: 'fuentes' } as Record<string, string>)[view]; if (goal) earn(goal); }, [view]);
  const close = () => { setMenu(false); opener.current?.focus(); };
  // Lo que se abre encima vuelve al mapa de donde salió.
  const from = useRef('/'), solid = view === '3d' || view === 'fotos4d'; useEffect(() => { if (!view || solid) from.current = view; }, [view, solid]); const back = () => { const v = from.current === '3d' || from.current === 'fotos4d' ? from.current : null; setParams(p => { const q = new URLSearchParams(p); for (const k of ['ver', 'canal', 'tema']) q.delete(k); if (v) q.set('ver', v); return q; }, { replace: true }); };
  const go = (q: Record<string, string>) => setParams(q, { replace: true }), pick = useHub(s => s.pick), away = useHub(() => { const q = targetByKey(pick); return !!q && q.lat > -50; }), covered = STARTS.includes(view) && !['satelites', 'batimetria', 'geofisica', 'redes'].includes(view);
  // El enlace compartido ya se leyó: al cambiar de mapa no debe volver a mandar.
  const show = (q: Record<string, string>) => setParams(q, { replace: true });
  const start = STARTS.includes(view) ? view as Start : undefined;
  const introEnd = useCallback(() => setIntro(false), []);
  return <div className="obs" onKeyDown={e => { if (e.key === 'Escape' && menu) close(); }}>
    {intro && <Intro english={english} done={introEnd} />}
    <header>
      <Link to="/observatory" className="obs-name"><svg viewBox="-50 -50 100 100" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d={MARK_SMALL} /></svg><b>OLEA</b><i aria-hidden="true" /><span>{t('Ojo Polar', 'Polar Eye')}</span></Link>
      <div role="group" aria-label={t('Vista', 'View')} className="obs-views">
        <button type="button" aria-pressed={plane === 'polar' && !solid} onClick={() => show({})}>Polar</button>
        <button type="button" aria-pressed={plane === 'spilhaus' && !solid} onClick={() => show({ plano: 'spilhaus' })} title="Spilhaus · ESRI:54099"><span>{t('Un océano', 'One ocean')}</span><span aria-hidden="true">{t('Océano', 'Ocean')}</span></button>
        <button type="button" aria-pressed={view === '3d'} onClick={() => show({ ver: '3d' })} title={t('El planeta con satélites en órbita', 'The planet with orbiting satellites')}>3D</button>
        <button type="button" aria-pressed={view === 'fotos4d'} onClick={() => show({ ver: 'fotos4d' })} title={t('Hielo, fondo marino y subsuelo, día por día', 'Ice, seafloor and subsurface, day by day')}>4D</button>
      </div>
      <div className="obs-tools"><button type="button" className="obs-observe" onClick={() => put('ver', 'observar')}>{t('Observar', 'Observe')}</button>
        <button type="button" ref={opener} aria-expanded={menu} onClick={() => setMenu(true)}>{t('Menú', 'Menu')}</button></div>
    </header>
    <main>
      <Suspense fallback={<p role="status" className="living-alert">{t('Cargando mapa…', 'Loading map…')}</p>}>
{view === '3d' ? <LivingGlobe english={english} onModels={() => put('ver', 'modelos')} go={go} /> : view === 'fotos4d' ? <PhotoAntarctica english={english} camera={key => go({ ver: 'camaras', canal: key })} go={go} /> : <>
        <LivingAtlas plane={plane} start={start} english={english} onStartClosed={back} onSea={(lon, lat, open) => { if (open) setSea([lon, lat]); }} /></>}
      </Suspense>
      {!covered && <MapBar english={english} report={() => go({ ...(plane === 'spilhaus' && !solid ? { plano: 'spilhaus' } : {}), ver: 'reportes' })} blocked={away && (view === 'fotos4d' || plane === 'polar' && !solid) ? { say: t('está al norte de este mapa.', 'is north of this map.'), label: t('Ver en 3D', 'See in 3D'), go: () => show({ ver: '3d' }) } : null} />}
    </main>
    <Suspense fallback={null}>
      {sea && <OceanWaves english={english} lon={sea[0]} lat={sea[1]} onClose={() => setSea(null)} />}
      {view === 'hielo' && <IceDive english={english} close={() => put('ver', null)} find={code => setParams(code ? { especie: code } : { especie: 'todas' }, { replace: true })} />}
      {view === 'fondo' && <SeabedView english={english} close={() => put('ver', null)} />}
      {view === 'modelos' && <OleaVisor3D english={english} onClose={() => put('ver', null)} />}
      {view === 'observar' && <ObservationModal isOpen onClose={() => put('ver', null)} onSave={r => { addRecord(r); earn('registro'); if (r.latitude !== null) earn('lugar'); if (r.location_source === 'browser' && r.latitude !== null && r.latitude < -60) earn('sur60'); }} />}
    </Suspense>
    {menu && <Suspense fallback={null}><OjoMenu english={english} close={close} open={v => { put('ver', v); setMenu(false); }} intro={() => { setMenu(false); setIntro(true); }} /></Suspense>}
  </div>;
}
