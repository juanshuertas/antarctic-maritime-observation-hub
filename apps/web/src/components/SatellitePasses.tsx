// SPDX-License-Identifier: AGPL-3.0-or-later
// Próximos pases de satélite sobre un punto. Se calculan aquí, de a poco, para no trabar el mapa.
import { useEffect, useState } from 'react';
import { wind } from '../lib/living/live-planes';
import type { Pass } from '../lib/living/passes';
export default function SatellitePasses({ lon, lat, english }: { lon: number; lat: number; english: boolean }) {
  const t = (es: string, en: string) => (english ? en : es), [open, setOpen] = useState(false), [list, setList] = useState<Pass[] | null>(null), [failed, setFailed] = useState(false);
  useEffect(() => { setOpen(false); setList(null); }, [lon, lat]);
  useEffect(() => { if (!open) return; let gone = false; setList(null); setFailed(false); void (async () => { try { const [{ passesOf }, { satelliteEntries }] = await Promise.all([import('../lib/living/passes'), import('../lib/observatory-orbits')]), out: Pass[] = [], now = Date.now(); for (const o of await satelliteEntries()) { if (gone) return; out.push(...passesOf(o, lat, lon, now, 12, 10, 1)); await new Promise(r => setTimeout(r)); } if (!gone) setList(out.sort((a, b) => a.rise.at - b.rise.at)); } catch { if (!gone) setFailed(true); } })(); return () => { gone = true; }; }, [open, lon, lat]);
  const hour = (ms: number) => new Date(ms).toISOString().slice(11, 16), row = (name: string, m: Pass['rise']) => <span>{name} <b>{hour(m.at)}</b> {t('al', 'to the')} {wind(m.az, english)}</span>;
  return <section className="living-around"><h3>{t('Qué satélite pasa', 'Which satellite passes')}</h3>{!open ? <div className="living-buttons"><button type="button" onClick={() => setOpen(true)}>{t('Próximas 12 horas', 'Next 12 hours')}</button></div>
    : failed ? <p role="alert">{t('Las órbitas no llegaron. Prueba otra vez.', 'The orbits did not arrive. Try again.')}</p> : !list ? <p role="status">{t('Calculando…', 'Computing…')}</p> : !list.length ? <p>{t('Ninguno de los que seguimos pasa en 12 horas.', 'None of those we follow passes in 12 hours.')}</p>
      : <><ul className="passes">{list.slice(0, 24).map(p => <li key={p.norad}><b>{p.name}</b><small>{row(t('sale', 'rises'), p.rise)}<span>{t('máximo', 'peak')} <b>{hour(p.peak.at)}</b> {t('a', 'at')} {Math.round(p.peak.el)}°, {p.km.toLocaleString(english ? 'en' : 'es-CO')} km</span>{row(t('se pone', 'sets'), p.set)}{p.visible && <em>{t('Podría verse a simple vista si está despejado', 'Might be visible to the naked eye if clear')}</em>}</small></li>)}</ul><p className="living-source">{t('Horas UTC, desde 10° sobre el horizonte. Calculado con SGP4. No cuenta montañas ni dice si el sensor está prendido.', 'UTC times, from 10° above the horizon. Computed with SGP4. It ignores mountains and does not say whether the sensor is on.')}</p></>}</section>;
}
