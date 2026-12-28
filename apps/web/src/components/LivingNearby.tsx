// SPDX-License-Identifier: AGPL-3.0-or-later
// Lo que se puede consultar en vivo alrededor de una base o de un punto: cámara oficial, fauna y fotos libres.
import { useEffect, useState } from 'react';
import { freePhotos, recentWildlife, type MediaItem } from '../lib/living/open-media';
import { canFrame, haversineKm } from '../lib/living/bases';
import type { Props } from '../lib/living/store';

type Tab = 'wild' | 'free' | 'cam' | 'social';
export default function LivingNearby({ lon, lat, base, english }: { lon: number; lat: number; base?: Props; english: boolean }) {
  const t = (es: string, en: string) => (english ? en : es);
  const [tab, setTab] = useState<Tab | null>(null), [items, setItems] = useState<MediaItem[] | null>(null), [failed, setFailed] = useState(false), [framed, setFramed] = useState(false);
  useEffect(() => { setTab(null); setFramed(false); }, [lon, lat]);
  useEffect(() => {
    if (tab !== 'wild' && tab !== 'free') return;
    let gone = false; setItems(null); setFailed(false);
    (tab === 'wild' ? recentWildlife : freePhotos)(lat, lon).then(r => { if (!gone) setItems(r); }).catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [tab, lon, lat]);
  const cam = typeof base?.webcam_url === 'string' ? base.webcam_url : '', name = String(base?.base ?? '');
  const pin = typeof base?.instagram_pin_lat === 'number' && typeof base?.instagram_pin_lon === 'number' ? haversineKm([lon, lat], [base.instagram_pin_lon, base.instagram_pin_lat]) : null;
  const post = typeof base?.instagram_post_url === 'string' && base.instagram_post_url.startsWith('https://www.instagram.com/') ? base.instagram_post_url : '';
  const button = (id: Tab, label: string) => <button type="button" aria-pressed={tab === id} onClick={() => setTab(tab === id ? null : id)}>{label}</button>;
  return <section className="living-nearby">
    <h3>{t('Cerca de aquí, ahora', 'Near here, now')}</h3>
    <div className="living-buttons">{cam && button('cam', t('Cámara', 'Camera'))}{button('wild', t('Fauna reciente', 'Recent wildlife'))}{button('free', t('Fotos libres', 'Free photos'))}{button('social', t('Redes', 'Social'))}</div>
    {tab === 'cam' && <div><p>{String(base!.webcam_provider)}. {String(base!.webcam_note ?? '')}</p>
      <p className="living-source">{t('Puede verse oscura o congelada: depende de la noche polar, del clima y de la ventana del satélite.', 'It may be dark or frozen: it depends on polar night, weather and the satellite window.')}</p>
      <a className="living-follow" href={cam} target="_blank" rel="noreferrer">{t('Abrir la cámara', 'Open the camera')}</a>
      {canFrame(cam) && <>{' '}<button type="button" className="living-all" onClick={() => setFramed(!framed)}>{framed ? t('Ocultar', 'Hide') : t('Ver aquí', 'View here')}</button>
        {framed && <iframe title={`${t('Cámara de', 'Camera at')} ${name}`} src={cam} loading="lazy" referrerPolicy="no-referrer" sandbox="allow-scripts allow-same-origin" />}</>}</div>}
    {tab === 'social' && <div>
      <p>{t('Snapchat e Instagram no permiten buscar publicaciones por ubicación desde una página. Estos enlaces abren la búsqueda para que la revises tú.', 'Snapchat and Instagram do not allow location searches from a page. These links open the search for you to review.')}</p>
      <div className="living-buttons"><a href={`https://map.snapchat.com/@${lat.toFixed(5)},${lon.toFixed(5)},11.00z`} target="_blank" rel="noreferrer">Snap Map</a>
        {name && <a href={`https://www.instagram.com/explore/search/keyword/?q=${encodeURIComponent(name)}`} target="_blank" rel="noreferrer">Instagram</a>}{post && <a href={post} target="_blank" rel="noreferrer">{t('Publicación conocida', 'Known post')}</a>}</div>
      <p className="living-source">{pin === null ? t('Sin pin de Instagram validado para esta base.', 'No validated Instagram pin for this station.') : <><b className="living-badge">{pin <= 5 ? '≤ 5 km' : `${pin.toFixed(1)} km`}</b> {t(`El pin de Instagram está a ${pin.toFixed(1)} km de la base.`, `The Instagram pin is ${pin.toFixed(1)} km from the station.`)}</>}</p></div>}
    {(tab === 'wild' || tab === 'free') && (failed ? <p role="alert">{t('No responde ahora. Vuelve a intentarlo más tarde.', 'Not responding now. Try again later.')}</p> : !items ? <p role="status">{t('Buscando…', 'Searching…')}</p>
      : !items.length ? <p>{tab === 'wild' ? t('Sin observaciones con foto abierta a menos de 30 km.', 'No observations with an open photo within 30 km.') : t('Sin fotos libres a menos de 10 km.', 'No free photos within 10 km.')}</p>
        : <><ul className="living-shots">{items.map(m => <li key={m.id}><a href={m.url} target="_blank" rel="noreferrer"><img src={m.image} alt={m.title} loading="lazy" referrerPolicy="no-referrer" /><b>{m.title}</b></a><small>{m.date}<br />{m.author} · {m.license}</small></li>)}</ul>
          <p className="living-source">{tab === 'wild' ? 'iNaturalist · 30 km' : 'Wikimedia Commons · 10 km'}</p></>)}
  </section>;
}
