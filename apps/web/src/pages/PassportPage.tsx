// SPDX-License-Identifier: AGPL-3.0-or-later
// Pasaporte científico de campo: libreta que se abre, tarjeta con NFC y archivo firmado.
// Todo sale de los registros de este navegador; nada se inventa ni se sube.
import { useEffect, useMemo, useRef, useState, type PointerEvent as Pointer } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import './passport.css';
import { Back, CardBack, CardFront, Cover, DataPage, Inside, Rules, StampPage, type Face } from '../components/PassportArt';
import WorldProof from '../components/WorldProof';
import { formatTime } from '../lib/living/catalog';
import { readRecords, writeRecords } from '../lib/field-records';
import { newId, nfcWay, nfcWrite, seal, verifyUrl } from '../lib/credential';
import { NOTICE, deviceKey, fingerprint, sign, stampsFrom, validOrcid, verify, type Holder, type Passport, type Station } from '../lib/passport';

const HOLDER = 'olea:passport-holder:v1', CARD = 'olea:passport-card:v1', EMPTY: Holder = { name: '', orcid: '', campaign: '' };
type Card = { id: string; date: string; photo: string };
const load = <T,>(key: string, base: T): T => { try { return { ...base, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return base; } };
const today = () => new Date().toISOString().slice(0, 10);
const place = (lat: number, lon: number) => `${Math.abs(lat).toFixed(3)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(3)}° ${lon < 0 ? 'O' : 'E'}`;
/** La luz del holograma sigue el puntero (o la inclinación del teléfono). */
const tilt = (e: Pointer<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; e.currentTarget.style.setProperty('--x', x.toFixed(3)); e.currentTarget.style.setProperty('--y', y.toFixed(3)); };
const flat = (e: Pointer<HTMLElement>) => { e.currentTarget.style.setProperty('--x', '0'); e.currentTarget.style.setProperty('--y', '0'); };

export default function PassportPage() {
  const [holder, setHolder] = useState(() => load(HOLDER, EMPTY)), [card, setCard] = useState<Card>(() => load(CARD, { id: '', date: '', photo: '' })), [records, setRecords] = useState(readRecords), [stations, setStations] = useState<Station[]>([]);
  const [mark, setMark] = useState(''), [qr, setQr] = useState(''), [link, setLink] = useState(''), [page, setPage] = useState(0), [turned, setTurned] = useState(false), [message, setMessage] = useState(''), [tag, setTag] = useState(''), [checked, setChecked] = useState<Awaited<ReturnType<typeof verify>> | null>(null), [erase, setErase] = useState(false);
  const narrow = window.matchMedia('(max-width:767px)').matches, stop = useRef<AbortController | null>(null);
  const issue = async (fresh: boolean) => {
    try {
      const keys = await deviceKey(), next = fresh || !card.id ? { ...card, id: newId(), date: today() } : card; if (next !== card) { setCard(next); localStorage.setItem(CARD, JSON.stringify(next)); }
      setMark(await fingerprint(await crypto.subtle.exportKey('jwk', keys.publicKey))); const url = verifyUrl(await seal({ kind: 'tarjeta', id: next.id, date: next.date }, keys)); setLink(url); setQr(await QRCode.toDataURL(url, { errorCorrectionLevel: 'L', margin: 1, width: 680, color: { dark: '#0e2233', light: '#ffffff' } }));
    } catch { setMessage('Este navegador no permite crear la credencial. Prueba con Chrome, Edge o Safari actualizados.'); }
  };
  useEffect(() => {
    document.title = 'OLEA · Pasaporte científico de campo'; void issue(false);
    fetch(`${import.meta.env.BASE_URL}data/bases_antarticas_olea.geojson`).then(r => r.json()).then(d => setStations(d.features.map((f: { geometry: { coordinates: number[] }; properties: Record<string, string> }) => ({ name: f.properties.base, country: f.properties.pais ?? '', lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] })))).catch(() => setMessage('No se pudo cargar la lista de bases: los sellos de base aparecerán cuando haya red.'));
    return () => stop.current?.abort();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const stamps = useMemo(() => stampsFrom(records, stations), [records, stations]);
  const orcid = holder.orcid.trim(), badOrcid = orcid !== '' && !validOrcid(orcid);
  const face: Face = { holder: { ...holder, orcid: badOrcid ? '' : orcid }, photo: card.photo, id: card.id || '·····-·····', date: card.date, mark, qr, stamps, records: records.length };
  const put = (patch: Partial<Holder>) => { const next = { ...holder, ...patch }; setHolder(next); try { localStorage.setItem(HOLDER, JSON.stringify(next)); } catch { setMessage('Este navegador no deja guardar datos.'); } };
  const photo = async (file?: File) => {
    if (!file) return; try { const i = await createImageBitmap(file), c = document.createElement('canvas'); c.width = 450; c.height = 582; const k = Math.max(450 / i.width, 582 / i.height); c.getContext('2d')!.drawImage(i, (450 - i.width * k) / 2, (582 - i.height * k) / 2, i.width * k, i.height * k); const next = { ...card, photo: c.toDataURL('image/jpeg', .85) }; setCard(next); localStorage.setItem(CARD, JSON.stringify(next)); setPage(narrow ? 2 : 1); } catch { setMessage('No se pudo abrir esa foto.'); }
  };
  // Hojas: frente y dorso. En pantalla ancha se ve el pliego; en el teléfono, una página.
  const sides = [<Cover key="c" />, <Inside key="i" id={card.id} />, <DataPage key="d" f={face} />, <StampPage key="s1" f={face} from={0} number={1} />, <StampPage key="s2" f={face} from={4} number={2} />, <StampPage key="s3" f={face} from={8} number={3} />, <Rules key="r" id={card.id} />, <Back key="b" />];
  const last = narrow ? sides.length - 1 : sides.length / 2, open = narrow ? Math.ceil(page / 2) : page;
  const go = (d: number) => setPage(p => Math.max(0, Math.min(last, p + d)));
  const save = async () => {
    try {
      const passport: Passport = { format: 'olea-pasaporte/1', notice: NOTICE, holder: face.holder, stamps, records, issued: new Date().toISOString() }, url = URL.createObjectURL(new Blob([JSON.stringify(await sign(passport, await deviceKey()), null, 1)], { type: 'application/json' })), a = document.createElement('a');
      a.href = url; a.download = `OLEA_pasaporte_${passport.issued.slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); setMessage('Pasaporte firmado y descargado.');
    } catch { setMessage('Este navegador no permite firmar el archivo.'); }
  };
  const write = async () => { stop.current = new AbortController(); setTag('Acerca la tarjeta a la parte de atrás del teléfono…'); try { await nfcWrite(link, stop.current.signal); setTag('Tarjeta grabada. Acerca cualquier teléfono con NFC y se abrirá la verificación.'); } catch (e) { setTag(`No se grabó: ${e instanceof Error ? e.message : 'inténtalo otra vez'}.`); } };
  const check = async (file?: File) => { if (!file) return; try { setChecked(await verify(JSON.parse(await file.text()))); } catch { setChecked({ ok: false }); } };
  const print = (what: string) => { document.body.dataset.print = what; window.print(); delete document.body.dataset.print; };
  return <div className="pass"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/verificar">Verificar una tarjeta</Link></nav>
    <p className="pass-notice" role="note">{NOTICE}</p>
    <section className="pass-hero" aria-label="Libreta">
      <div className={`book ${narrow ? 'one' : ''}`} data-open={open === 0 ? 'no' : open === sides.length / 2 ? 'fin' : 'si'} data-side={narrow && page % 2 ? 'left' : 'right'} onPointerMove={tilt} onPointerLeave={flat} tabIndex={0} role="group" aria-roledescription="libreta" aria-label="Pasaporte. Usa las flechas para pasar las hojas."
        onKeyDown={e => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); }} onClick={e => { const r = e.currentTarget.getBoundingClientRect(); go(e.clientX - r.left > r.width / 2 || page === 0 ? 1 : -1); }}>
        {Array.from({ length: sides.length / 2 }, (_, i) => <div key={i} className="leaf" data-turned={i < open || undefined} style={{ zIndex: i < open ? i + 1 : 20 - i }} aria-hidden={i !== open && i !== open - 1}><div className="face front">{sides[i * 2]}</div><div className="face back">{sides[i * 2 + 1]}</div></div>)}</div>
      <div className="book-nav"><button type="button" onClick={() => go(-1)} disabled={page === 0}>Página anterior</button><button type="button" onClick={() => go(1)} disabled={page === last}>{page === 0 ? 'Abrir' : 'Página siguiente'}</button></div></section>
    <section className="pass-two"><div><h2>Tus datos</h2>
      <label>Nombre o seudónimo<input value={holder.name} maxLength={60} autoComplete="name" onChange={e => put({ name: e.target.value })} /></label>
      <label>ORCID (opcional)<input value={holder.orcid} maxLength={19} placeholder="0000-0000-0000-0000" aria-invalid={badOrcid} onChange={e => put({ orcid: e.target.value.toUpperCase() })} /></label>
      {badOrcid ? <small role="alert">Ese ORCID no pasa su dígito de control: no aparecerá en la libreta.</small> : <small>{orcid ? <a href={`https://orcid.org/${orcid}`} target="_blank" rel="noreferrer">Ver tu página en orcid.org</a> : <a href="https://orcid.org/register" target="_blank" rel="noreferrer">Crear un ORCID gratis</a>}. También firma tus reportes.</small>}
      <label>Campaña o viaje<input value={holder.campaign} maxLength={60} onChange={e => put({ campaign: e.target.value })} /></label>
      <label className="pass-main pass-file">{card.photo ? 'Cambiar la foto' : 'Poner una foto'}<input type="file" accept="image/*" onChange={e => { void photo(e.target.files?.[0]); e.target.value = ''; }} /></label>{card.photo && <button type="button" onClick={() => { const next = { ...card, photo: '' }; setCard(next); localStorage.setItem(CARD, JSON.stringify(next)); }}>Quitarla</button>}
      <p className="pass-soft">La foto se queda en este navegador. No va en la tarjeta ni en el código.</p><WorldProof signal={card.id} /></div>
      <div><h2>Tarjeta NFC</h2><button type="button" className="smart" data-turned={turned || undefined} onPointerMove={tilt} onPointerLeave={flat} onClick={() => setTurned(!turned)} aria-label={turned ? 'Ver el frente de la tarjeta' : 'Ver el reverso de la tarjeta'}><span className="face front"><CardFront f={face} /></span><span className="face back"><CardBack f={face} /></span></button>
        {nfcWay() ? <button type="button" className="pass-main" onClick={() => void write()} disabled={!link}>Grabar mi tarjeta NFC</button> : <p>Para grabar el chip abre esta página en Chrome para Android o en la app de OLEA. Sirve cualquier tarjeta o etiqueta NTAG215 o NTAG216.</p>}
        <p role="status">{tag}</p><button type="button" onClick={() => print('card')}>Imprimir tarjeta</button><button type="button" onClick={() => print('book')}>Imprimir libreta</button><button type="button" onClick={() => void issue(true)}>Renovar credencial</button>
        <p className="pass-soft">Se imprimen a tamaño real: tarjeta de 85,6 × 54 mm y libreta de 88 × 125 mm. {link && <a href={link}>Ver qué abre el código</a>}.</p></div></section>
    <section><h2>Registros de este navegador</h2><Link className="pass-main" to="/observatory?ver=observar">Hacer un registro</Link>
      {records.length ? <ul className="pass-records">{records.map(r => <li key={r.id}><div><b>{r.type}</b><small>{formatTime(r.recorded_at)} · {r.latitude === null || r.longitude === null ? 'sin posición' : `${place(r.latitude, r.longitude)} · ${r.location_source === 'browser' ? 'GPS del aparato' : 'escrita a mano, no sella'}`} · {r.cloud_status === 'sent' ? 'enviado, pendiente de revisión' : 'solo en este navegador'}</small>{r.notes && <p>{r.notes}</p>}</div>
        <button type="button" onClick={() => { const next = records.filter(q => q.id !== r.id); setRecords(next); writeRecords(next); }} aria-label={`Quitar ${r.type} del ${r.recorded_at.slice(0, 10)}`}>Quitar</button></li>)}</ul> : <p className="pass-empty">Ninguno todavía.</p>}</section>
    <section className="pass-two"><div><h2>Guardar</h2><p>El archivo lleva tus registros, sus sellos y una firma. Sirve de copia y se puede comprobar en otro equipo.</p>
      <button type="button" className="pass-main" onClick={() => void save()}>Descargar firmado</button>
      {erase ? <p>Se borran nombre, foto, registros y llave de este navegador. No se puede deshacer; lo ya enviado a OLEA no se borra. <button type="button" onClick={() => { writeRecords([]); setRecords([]); setHolder(EMPTY); localStorage.removeItem(HOLDER); localStorage.removeItem(CARD); setErase(false); void deviceKey(true).then(() => location.reload()); }}>Borrar todo</button> <button type="button" onClick={() => setErase(false)}>Cancelar</button></p>
        : <button type="button" onClick={() => setErase(true)}>Borrar mis datos</button>}<p role="status">{message}</p></div>
      <div><h2>Comprobar un pasaporte</h2><p>Dice si el archivo cambió desde que se firmó. No dice quién lo firmó ni si estuvo allí: el GPS de un teléfono se puede falsear.</p>
        <label className="pass-main pass-file">Elegir archivo<input type="file" accept=".json,application/json" onChange={e => { void check(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {checked && <p role="status" className={checked.ok ? 'pass-ok' : 'pass-bad'}>{checked.ok ? <>Sin cambios desde la firma. {checked.passport!.holder.name || 'Titular sin nombre'}, {checked.passport!.stamps.length} sellos, {formatTime(checked.passport!.issued)}. Llave <code>{checked.key}</code></> : checked.passport ? 'El contenido cambió después de la firma.' : 'No es un pasaporte de OLEA.'}</p>}</div></section>
    <div className="print-card" aria-hidden="true"><CardFront f={face} /><CardBack f={face} /></div><div className="print-book" aria-hidden="true">{sides.map((s, i) => <div key={i}>{s}</div>)}</div>
  </div>;
}
