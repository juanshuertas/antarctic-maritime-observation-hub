// SPDX-License-Identifier: AGPL-3.0-or-later
// Pasaporte científico de campo: una sola página. Todo sale de los registros de este navegador.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import './passport.css';
import { formatTime } from '../lib/living/catalog';
import { readRecords, writeRecords } from '../lib/field-records';
import { NOTICE, deviceKey, fingerprint, sign, stampsFrom, validOrcid, verify, type Holder, type Passport, type Stamp, type Station } from '../lib/passport';

const HOLDER = 'olea:passport-holder:v1', EMPTY: Holder = { name: '', orcid: '', campaign: '' };
const readHolder = (): Holder => { try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(HOLDER) ?? '{}') }; } catch { return EMPTY; } };
const place = (lat: number, lon: number) => `${Math.abs(lat).toFixed(3)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(3)}° ${lon < 0 ? 'O' : 'E'}`;

function StampMark({ stamp, turn }: { stamp: Stamp; turn: number }) {
  const id = `p${stamp.id.replace(/\W/g, '')}`, long = stamp.place.length > 26 ? stamp.place.slice(0, 25) + '…' : stamp.place;
  return <li><svg viewBox="0 0 200 200" role="img" aria-label={`Sello: ${stamp.place}, ${stamp.date}`} style={{ rotate: `${turn}deg` }}>
    <defs><path id={id} d="M100 100m-76 0a76 76 0 1 1 152 0a76 76 0 1 1-152 0" /></defs>
    <circle cx="100" cy="100" r="93" /><circle cx="100" cy="100" r="62" />
    <text><textPath href={`#${id}`} startOffset="25%" textAnchor="middle">{long.toUpperCase()}</textPath></text>
    <text><textPath href={`#${id}`} startOffset="75%" textAnchor="middle">OLEA · CAMPO</textPath></text>
    <path d="M54 118L82 78L96 98L112 66L146 118Z" /><text x="100" y="137" textAnchor="middle" className="date">{stamp.date}</text></svg>
    <b>{stamp.place}</b><small>{stamp.detail}<br />{place(stamp.lat, stamp.lon)}{stamp.accuracy !== null && ` ± ${stamp.accuracy} m`}<br />Registro {stamp.record}</small></li>;
}

export default function PassportPage() {
  const [holder, setHolder] = useState(readHolder), [records, setRecords] = useState(readRecords), [stations, setStations] = useState<Station[]>([]);
  const [key, setKey] = useState(''), [message, setMessage] = useState(''), [checked, setChecked] = useState<Awaited<ReturnType<typeof verify>> | null>(null), [erase, setErase] = useState(false);
  useEffect(() => {
    document.title = 'OLEA · Pasaporte científico de campo';
    fetch(`${import.meta.env.BASE_URL}data/bases_antarticas_olea.geojson`).then(r => r.json()).then(d => setStations(d.features.map((f: { geometry: { coordinates: number[] }; properties: Record<string, string> }) => ({ name: f.properties.base, country: f.properties.pais ?? '', lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] })))).catch(() => setMessage('No se pudo cargar la lista de bases: los sellos de base aparecerán cuando haya red.'));
    deviceKey().then(k => crypto.subtle.exportKey('jwk', k.publicKey)).then(fingerprint).then(setKey).catch(() => {});
  }, []);
  const stamps = useMemo(() => stampsFrom(records, stations), [records, stations]);
  const put = (patch: Partial<Holder>) => { const next = { ...holder, ...patch }; setHolder(next); try { localStorage.setItem(HOLDER, JSON.stringify(next)); } catch { setMessage('Este navegador no deja guardar datos.'); } };
  const orcid = holder.orcid.trim(), badOrcid = orcid !== '' && !validOrcid(orcid);
  const save = async () => {
    try {
      const passport: Passport = { format: 'olea-pasaporte/1', notice: NOTICE, holder: { ...holder, orcid: badOrcid ? '' : orcid }, stamps, records, issued: new Date().toISOString() };
      const url = URL.createObjectURL(new Blob([JSON.stringify(await sign(passport, await deviceKey()), null, 1)], { type: 'application/json' })), a = document.createElement('a');
      a.href = url; a.download = `OLEA_pasaporte_${passport.issued.slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); setMessage('Pasaporte firmado y descargado.');
    } catch { setMessage('Este navegador no permite firmar el archivo.'); }
  };
  const check = async (file?: File) => { if (!file) return; try { setChecked(await verify(JSON.parse(await file.text()))); } catch { setChecked({ ok: false }); } };
  const south = records.filter(r => r.latitude !== null && r.latitude <= -60).length;
  return <div className="pass">
    <nav><Link to="/observatory">Volver al mapa</Link></nav>
    <p className="pass-notice" role="note">{NOTICE}</p>
    <div className="pass-book">
      <section aria-label="Titular"><img src={`${import.meta.env.BASE_URL}olea-symbol.svg`} alt="" /><h1>Pasaporte científico de campo</h1><p className="pass-sub">OLEA · edición de prueba</p>
        <label>Nombre o seudónimo<input value={holder.name} maxLength={80} autoComplete="name" onChange={e => put({ name: e.target.value })} /></label>
        <label>ORCID (opcional)<input value={holder.orcid} maxLength={19} placeholder="0000-0000-0000-0000" inputMode="text" aria-invalid={badOrcid} onChange={e => put({ orcid: e.target.value.toUpperCase() })} /></label>
        {badOrcid ? <small role="alert">Ese ORCID no pasa su dígito de control: no se incluirá al descargar.</small> : orcid && <small><a href={`https://orcid.org/${orcid}`} target="_blank" rel="noreferrer">Comprobar en orcid.org</a>. Lo declara el titular.</small>}
        <label>Campaña o viaje<input value={holder.campaign} maxLength={120} onChange={e => put({ campaign: e.target.value })} /></label>
        <dl><div><dt>Registros</dt><dd>{records.length}</dd></div><div><dt>Al sur de 60° S</dt><dd>{south}</dd></div><div><dt>Sellos</dt><dd>{stamps.length}</dd></div></dl>
        {key && <small>Llave de este navegador: <code>{key}</code></small>}</section>
      <section aria-label="Sellos"><h2>Sellos</h2>
        {stamps.length ? <ul className="pass-stamps">{stamps.map((s, i) => <StampMark key={s.id} stamp={s} turn={[-7, 4, -2, 8, -5][i % 5]} />)}</ul>
          : <p className="pass-empty">Aún no hay sellos. Aparecen solos cuando haces un registro con el GPS del teléfono a 5 km o menos de una base, al sur de 60° S o dentro del Círculo Polar.</p>}
        <Link className="pass-main" to="/observatory?ver=observar">Hacer un registro</Link></section>
    </div>
    <section><h2>Registros de este navegador</h2>
      {records.length ? <ul className="pass-records">{records.map(r => <li key={r.id}><div><b>{r.type}</b><small>{formatTime(r.recorded_at)} · {r.latitude === null || r.longitude === null ? 'sin posición' : `${place(r.latitude, r.longitude)} · ${r.location_source === 'browser' ? 'GPS del aparato' : 'escrita a mano, no sella'}`} · {r.cloud_status === 'sent' ? 'enviado, pendiente de revisión' : 'solo en este navegador'}</small>{r.notes && <p>{r.notes}</p>}</div>
        <button type="button" onClick={() => { const next = records.filter(q => q.id !== r.id); setRecords(next); writeRecords(next); }} aria-label={`Quitar ${r.type} del ${r.recorded_at.slice(0, 10)}`}>Quitar</button></li>)}</ul> : <p className="pass-empty">Ninguno todavía.</p>}</section>
    <section className="pass-two"><div><h2>Guardar</h2><p>El archivo lleva tus registros, sus sellos y una firma. Sirve de copia y se puede comprobar en otro equipo.</p>
      <button type="button" className="pass-main" onClick={() => void save()}>Descargar firmado</button>
      {erase ? <p>Se borran nombre, registros y llave de este navegador. No se puede deshacer; lo ya enviado a OLEA no se borra. <button type="button" onClick={() => { writeRecords([]); setRecords([]); setHolder(EMPTY); localStorage.removeItem(HOLDER); setErase(false); void deviceKey(true).then(k => crypto.subtle.exportKey('jwk', k.publicKey)).then(fingerprint).then(setKey); }}>Borrar todo</button> <button type="button" onClick={() => setErase(false)}>Cancelar</button></p>
        : <button type="button" onClick={() => setErase(true)}>Borrar mis datos</button>}
      <p role="status">{message}</p></div>
      <div><h2>Comprobar un pasaporte</h2><p>Dice si el archivo cambió desde que se firmó. No dice quién lo firmó ni si estuvo allí: el GPS de un teléfono se puede falsear.</p>
        <label className="pass-main pass-file">Elegir archivo<input type="file" accept=".json,application/json" onChange={e => { void check(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {checked && <p role="status" className={checked.ok ? 'pass-ok' : 'pass-bad'}>{checked.ok ? <>Sin cambios desde la firma. {checked.passport!.holder.name || 'Titular sin nombre'}, {checked.passport!.stamps.length} sellos, {formatTime(checked.passport!.issued)}. Llave <code>{checked.key}</code></> : checked.passport ? 'El contenido cambió después de la firma.' : 'No es un pasaporte de OLEA.'}</p>}</div></section>
    <section><h2>Buen uso</h2><ul className="pass-rules">
      <li>No lo muestres como identificación ni en una frontera. Lleva tus documentos y los permisos de tu programa antártico.</li>
      <li>Fauna: respeta la distancia que fije tu programa o tu guía. Un registro nunca justifica acercarse.</li>
      <li>No publiques la posición exacta de sitios sensibles ni fotos donde se reconozca a alguien sin su permiso.</li>
      <li>Tu nombre y tus registros se quedan en este navegador hasta que tú envías uno o descargas el archivo.</li>
      <li>Un sello prueba un registro con GPS, no un cargo, un aval ni una expedición oficial.</li></ul></section>
  </div>;
}
