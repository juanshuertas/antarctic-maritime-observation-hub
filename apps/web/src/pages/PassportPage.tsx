// SPDX-License-Identifier: AGPL-3.0-or-later
// Pasaporte científico de campo: libreta que se abre, tarjeta con NFC y archivo firmado.
// Todo sale de los registros de este navegador; nada se inventa ni se sube.
import { useEffect, useMemo, useRef, useState, type PointerEvent as Pointer } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import './passport.css';
import './plain.css';
import { earn } from '../lib/achievements';
import Ultra from '../components/PassportUltra';
import { Back, CardBack, CardFront, Cover, DataPage, Inside, NotePage, Rules, StampPage, VowPage, type Face } from '../components/PassportArt';
import { EditData, EditNote, EditVows } from '../components/PassportEdit';
import LiveCard, { bases, spot } from '../components/LiveCard';
import { passportPdf } from '../lib/passport-pdf';
import { download } from '../lib/pdf';
import WorldProof from '../components/WorldProof';
import { formatTime } from '../lib/living/catalog';
import { readRecords, writeRecords } from '../lib/field-records';
import { newId, nfcWay, nfcWrite, seal, verifyUrl, type Shown } from '../lib/credential';
import { NOTICE, deviceKey, fingerprint, sign, stampsFrom, validOrcid, verify, type Holder, type Passport, type Station } from '../lib/passport';

const HOLDER = 'olea:passport-holder:v1', CARD = 'olea:passport-card:v1', EMPTY: Holder = { name: '', orcid: '', campaign: '' };
type Card = { id: string; date: string; photo: string; signature?: string; base?: string };
const load = <T,>(key: string, base: T): T => { try { return { ...base, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return base; } };
const today = () => new Date().toISOString().slice(0, 10);
const place = (lat: number, lon: number) => `${Math.abs(lat).toFixed(3)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(3)}° ${lon < 0 ? 'O' : 'E'}`;
/** La luz del holograma sigue el puntero (o la inclinación del teléfono). */
const tilt = (e: Pointer<HTMLElement>) => { const r = e.currentTarget.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5; e.currentTarget.style.setProperty('--x', x.toFixed(3)); e.currentTarget.style.setProperty('--y', y.toFixed(3)); };
const flat = (e: Pointer<HTMLElement>) => { e.currentTarget.style.setProperty('--x', '0'); e.currentTarget.style.setProperty('--y', '0'); };

export default function PassportPage() {
  const [holder, setHolder] = useState(() => load(HOLDER, EMPTY)), [card, setCard] = useState<Card>(() => load(CARD, { id: '', date: '', photo: '' })), [records, setRecords] = useState(readRecords), [stations, setStations] = useState<Station[]>([]);
  const [mark, setMark] = useState(''), [qr, setQr] = useState(''), [link, setLink] = useState(''), [page, setPage] = useState(0), [turned, setTurned] = useState(false), [message, setMessage] = useState(''), [tag, setTag] = useState(''), [checked, setChecked] = useState<Awaited<ReturnType<typeof verify>> | null>(null), [erase, setErase] = useState(false), [uv, setUv] = useState(false), [edit, setEdit] = useState(false), [places, setPlaces] = useState<Awaited<ReturnType<typeof bases>>>([]), book = useRef<HTMLDivElement>(null);
  const [show, setShow] = useState<Record<string, boolean>>({ nombre: true }), [pass, setPass] = useState<{ qr: string; until: number } | null>(null), [left, setLeft] = useState(0);
  // La lámpara hace un primer barrido sola; después sigue el dedo o el puntero.
  useEffect(() => { if (!uv || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return; let id = 0, touched = false; const el = book.current!, start = performance.now(), stopIt = () => { touched = true; }; el.addEventListener('pointermove', stopIt, { once: true }); const run = (now: number) => { const k = (now - start) / 4200; if (touched || k > 1) return; el.style.setProperty('--x', (Math.sin(k * 6.283) * .38).toFixed(3)); el.style.setProperty('--y', (-.34 + k * .68).toFixed(3)); id = requestAnimationFrame(run); }; id = requestAnimationFrame(run); return () => { cancelAnimationFrame(id); el.removeEventListener('pointermove', stopIt); }; }, [uv, page]);
  useEffect(() => { if (!pass) return; const tick = () => { const s = Math.max(0, Math.round(pass.until - Date.now() / 1000)); setLeft(s); if (!s) setPass(null); }; tick(); const id = setInterval(tick, 1000); return () => clearInterval(id); }, [pass]);
  const narrow = window.matchMedia('(max-width:767px)').matches, stop = useRef<AbortController | null>(null);
  const issue = async (fresh: boolean, base = card.base) => {
    try {
      const keys = await deviceKey(), next = fresh || !card.id || base !== card.base ? { ...card, base, id: fresh || !card.id ? newId() : card.id, date: today() } : card; if (next !== card) { setCard(next); localStorage.setItem(CARD, JSON.stringify(next)); }
      setMark(await fingerprint(await crypto.subtle.exportKey('jwk', keys.publicKey))); const url = verifyUrl(await seal({ kind: 'tarjeta', id: next.id, date: next.date, base: next.base }, keys)); setLink(url); setQr(await QRCode.toDataURL(url, { errorCorrectionLevel: 'L', margin: 1, width: 680, color: { dark: '#0f1b4a', light: '#ffffff' } }));
    } catch { setMessage('Este navegador no permite crear la credencial. Prueba con Chrome, Edge o Safari actualizados.'); }
  };
  useEffect(() => {
    document.title = 'OLEA · Pasaporte científico de campo'; void issue(false); void bases().then(setPlaces).catch(() => {});
    fetch(`${import.meta.env.BASE_URL}data/bases_antarticas_olea.geojson`).then(r => r.json()).then(d => setStations(d.features.map((f: { geometry: { coordinates: number[] }; properties: Record<string, string> }) => ({ name: f.properties.base, country: f.properties.pais ?? '', lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] })))).catch(() => setMessage('No se pudo cargar la lista de bases: los sellos de base aparecerán cuando haya red.'));
    return () => stop.current?.abort();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const stamps = useMemo(() => stampsFrom(records, stations), [records, stations]);
  const orcid = holder.orcid.trim(), badOrcid = orcid !== '' && !validOrcid(orcid);
  const face: Face = { holder: { ...holder, orcid: badOrcid ? '' : orcid }, photo: card.photo, id: card.id || '·····-·····', date: card.date, mark, qr, stamps, records: records.length, signature: card.signature, base: card.base, where: (() => { const b = places.find(q => q.name === card.base); return b && `${b.country}, ${spot(b)}`; })() }, editing: Face = { ...face, edit: true };
  const keep = (patch: Partial<Card>) => { const next = { ...card, ...patch }; setCard(next); try { localStorage.setItem(CARD, JSON.stringify(next)); } catch { setMessage('Este navegador no deja guardar datos.'); } };
  const put = (patch: Partial<Holder>) => { const next = { ...holder, ...patch }; if (next.name.trim().length > 2) earn('pasaporte'); setHolder(next); try { localStorage.setItem(HOLDER, JSON.stringify(next)); } catch { setMessage('Este navegador no deja guardar datos.'); } };
  const photo = async (file?: File) => {
    if (!file) return; try { const i = await createImageBitmap(file), c = document.createElement('canvas'); c.width = 450; c.height = 582; const k = Math.max(450 / i.width, 582 / i.height); c.getContext('2d')!.drawImage(i, (450 - i.width * k) / 2, (582 - i.height * k) / 2, i.width * k, i.height * k); const next = { ...card, photo: c.toDataURL('image/jpeg', .85) }; setCard(next); localStorage.setItem(CARD, JSON.stringify(next)); setPage(narrow ? 2 : 1); } catch { setMessage('No se pudo abrir esa foto.'); }
  };
  // Hojas: frente y dorso. En pantalla ancha se ve el pliego; en el teléfono, una página.
  const sides = [<Cover key="c" />, <Inside key="i" id={card.id} />, <DataPage key="d" f={edit ? editing : face} />, <StampPage key="s1" f={face} from={0} number={1} />, <StampPage key="s2" f={face} from={4} number={2} />, <StampPage key="s3" f={face} from={8} number={3} />, <VowPage key="v" f={face} />, <NotePage key="n" f={edit ? editing : face} />, <Rules key="r" id={card.id} />, <Back key="b" />];
  const last = narrow ? sides.length - 1 : sides.length / 2, open = narrow ? Math.ceil(page / 2) : page;
  const tools = (i: number) => !edit ? null : i === 2 ? <EditData holder={holder} put={put} bad={badOrcid} photo={f => void photo(f)} signature={card.signature ?? ''} sign={signature => keep({ signature })} /> : i === 6 ? <EditVows holder={holder} put={put} /> : i === 7 ? <EditNote holder={holder} put={put} /> : null;
  const take = async (kind: 'book' | 'card', press = false) => { setEdit(false); setMessage('Haciendo el PDF…'); await new Promise(ok => setTimeout(ok, 120)); try { download(await passportPdf(document.querySelector(`.print-${kind}`)!, kind, press), `OLEA_${kind === 'book' ? 'pasaporte' : 'tarjeta'}${press ? '_imprenta' : ''}_${today()}.pdf`); setMessage('PDF descargado.'); } catch { setMessage('No se pudo hacer el PDF aquí. Usa Imprimir y elige «Guardar como PDF».'); } };
  const go = (d: number) => setPage(p => Math.max(0, Math.min(last, p + d)));
  const save = async () => {
    try {
      const passport: Passport = { format: 'olea-pasaporte/1', notice: NOTICE, holder: face.holder, stamps, records, issued: new Date().toISOString() }, url = URL.createObjectURL(new Blob([JSON.stringify(await sign(passport, await deviceKey()), null, 1)], { type: 'application/json' })), a = document.createElement('a');
      a.href = url; a.download = `OLEA_pasaporte_${passport.issued.slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); setMessage('Pasaporte firmado y descargado.');
    } catch { setMessage('Este navegador no permite firmar el archivo.'); }
  };
  const write = async () => { stop.current = new AbortController(); setTag('Acerca la tarjeta a la parte de atrás del teléfono…'); try { await nfcWrite(link, stop.current.signal); setTag('Tarjeta grabada. Acerca cualquier teléfono con NFC y se abrirá la verificación.'); } catch (e) { setTag(`No se grabó: ${e instanceof Error ? e.message : 'inténtalo otra vez'}.`); } };
  const check = async (file?: File) => { if (!file) return; try { setChecked(await verify(JSON.parse(await file.text()))); } catch { setChecked({ ok: false }); } };
  const facts: [keyof Shown, string, string][] = [['nombre', 'Mi nombre', holder.name.trim()], ['orcid', 'Mi ORCID', badOrcid ? '' : orcid], ['viaje', 'Mi campaña', holder.campaign.trim()], ['registros', 'Cuántos registros hice', String(records.length)], ['sellos', 'Cuántos sellos tengo', String(stamps.length)], ['sur60', 'Si registré algo al sur de 60° S', records.some(r => r.location_source === 'browser' && r.latitude !== null && r.latitude < -60) ? 'Sí, con el GPS de este aparato' : 'No']];
  const present = async () => { try { const shown: Shown = {}; for (const [k, , v] of facts) if (show[k] && v) shown[k] = v; const until = Math.round(Date.now() / 1000) + 300, url = verifyUrl(await seal({ kind: 'muestra', id: card.id, date: today(), until, shown }, await deviceKey())); setPass({ until, qr: await QRCode.toDataURL(url, { errorCorrectionLevel: 'L', margin: 1, width: 900, color: { dark: '#000078', light: '#ffffff' } }) }); } catch { setMessage('Este navegador no permite firmar.'); } };
  const print = (what: string) => { document.body.dataset.print = what; window.print(); delete document.body.dataset.print; };
  return <div className="pass" data-uv={uv || undefined}><nav><Link to="/observatory">Volver al mapa</Link><Link to="/logros">Mis logros</Link><Link to="/verificar">Verificar</Link></nav>
    <header><h1>Tu pasaporte de campo</h1><p>Guarda lo que registras y dónde estabas. Es una credencial de proyecto, no un documento de viaje.</p></header>
    <section className="pass-hero" aria-label="Libreta">
      <div ref={book} className={`book ${narrow ? 'one' : ''}`} data-open={open === 0 ? 'no' : open === sides.length / 2 ? 'fin' : 'si'} data-side={narrow && page % 2 ? 'left' : 'right'} onPointerMove={tilt} onPointerLeave={flat} tabIndex={0} role="group" aria-roledescription="libreta" aria-label="Pasaporte. Usa las flechas para pasar las hojas."
        onKeyDown={e => { if (e.key === 'ArrowRight') go(1); if (e.key === 'ArrowLeft') go(-1); }} onClick={e => { if (edit) return; const r = e.currentTarget.getBoundingClientRect(); go(e.clientX - r.left > r.width / 2 || page === 0 ? 1 : -1); }}>
        {Array.from({ length: sides.length / 2 }, (_, i) => <div key={i} className="leaf" data-turned={i < open || undefined} style={{ zIndex: i < open ? i + 1 : 20 - i }} aria-hidden={i !== open && i !== open - 1}><div className="face front">{sides[i * 2]}{uv && <Ultra page={i * 2} f={face} />}{tools(i * 2)}</div><div className="face back">{sides[i * 2 + 1]}{uv && <Ultra page={i * 2 + 1} f={face} />}{tools(i * 2 + 1)}</div></div>)}</div>
      <div className="book-nav"><button type="button" onClick={() => go(-1)} disabled={page === 0}>Página anterior</button><button type="button" onClick={() => go(1)} disabled={page === last}>{page === 0 ? 'Abrir' : 'Página siguiente'}</button><button type="button" aria-pressed={edit} className="pencil" onClick={() => { setEdit(!edit); setUv(false); if (!edit && page !== (narrow ? 2 : 1)) setPage(narrow ? 2 : 1); }}>{edit ? 'Listo' : 'Editar'}</button><button type="button" onClick={() => void take('book')}>Descargar PDF</button><button type="button" role="switch" aria-checked={uv} className="lamp" onClick={() => { setUv(!uv); setEdit(false); if (!uv) earn('uv'); }}>Luz ultravioleta</button></div><p role="status" className="pass-say">{edit ? 'Escribe sobre la hoja y firma con el dedo. Pasa las páginas para marcar tus compromisos y dejar notas.' : message}</p></section>
    <section className="present"><div><h2>Muestra solo lo que quieras</h2><p>Elige los datos y enséñale el código a quien te los pida. Dura cinco minutos. Lo demás no sale de aquí.</p>
      <ul>{facts.map(([k, label, v]) => <li key={k}><label><input type="checkbox" role="switch" checked={!!show[k] && !!v} disabled={!v} onChange={e => { setShow({ ...show, [k]: e.target.checked }); setPass(null); }} /><span>{label}<small>{v || 'Sin llenar'}</small></span></label></li>)}</ul>
      <button type="button" className="pass-main" onClick={() => void present()}>Mostrar</button></div>
      <div className="present-code" data-on={!!pass || undefined}>{pass ? <><img src={pass.qr} alt="Código con los datos que elegiste" /><p role="timer">{Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p></> : <p>Aquí aparece el código.</p>}</div></section>
    <section className="pocket"><div><h2>La etiqueta viva</h2><p>Elige una base y graba un chip una sola vez. Puede ser esta tarjeta o el de la contratapa. Cada vez que alguien la toque con el teléfono, verá cómo está ese lugar en ese momento.</p>
      <div className="pocket-pick"><select aria-label="Mi base" value={card.base ?? ''} onChange={e => { void issue(false, e.target.value || undefined); if (e.target.value) earn('viva'); }}><option value="">Elige una base</option>{[...places].sort((x, y) => x.name.localeCompare(y.name, 'es')).map(b => <option key={b.name} value={b.name}>{b.name}, {b.country}</option>)}</select><button type="button" disabled={!places.length} onClick={() => { void issue(false, places[Math.floor(Math.random() * places.length)].name); earn('viva'); }}>Sorpréndeme</button></div>
      <button type="button" className="smart" data-turned={turned || undefined} onPointerMove={tilt} onPointerLeave={flat} onClick={() => setTurned(!turned)} aria-label={turned ? 'Ver el frente de la tarjeta' : 'Ver el reverso de la tarjeta'}><span className="face front"><CardFront f={face} /></span><span className="face back"><CardBack f={face} /></span></button>
      <div className="pocket-do">{nfcWay() && <button type="button" className="pass-main" onClick={() => void write()} disabled={!link}>Grabar mi tarjeta</button>}<button type="button" onClick={() => void take('card')}>Descargar PDF</button><button type="button" onClick={() => print('card')}>Imprimir</button><button type="button" onClick={() => void issue(true)}>Renovar</button></div><p role="status">{tag}</p>
      <details><summary>Cómo se graba</summary><p>{nfcWay() ? 'Acerca una tarjeta NTAG215 o NTAG216 vacía a la parte de atrás del teléfono.' : 'Abre esta página en Chrome para Android o en la app de OLEA. Sirve cualquier tarjeta o etiqueta NTAG215 o NTAG216. Si no tienes, el código QR del reverso hace lo mismo.'} El chip lleva un número al azar, la base, la fecha y tu firma. No lleva nombre ni foto. {link && <a href={link}>Ver qué abre</a>}</p></details></div>
      <div className="pocket-phone"><LiveCard base={card.base ?? 'Palmer'} small />{!card.base && <p className="pass-soft">Un ejemplo: la base Palmer, ahora.</p>}</div></section>
    <section className="press"><h2>Mándalo a hacer</h2><p>Un taller de encuadernación puede fabricarla como una libreta de verdad.</p><ol><li><b>Tapa</b><span>Cuero vegetal o tela, con estampado dorado en caliente</span></li><li><b>Hojas</b><span>Papel de algodón de 100 g, cosidas con hilo por el lomo</span></li><li><b>Página de datos</b><span>Policarbonato o laminado de seguridad</span></li><li><b>Chip</b><span>Etiqueta NFC NTAG216 dentro de la contratapa</span></li><li><b>Número</b><span>Perforado o numerado, distinto en cada libreta</span></li></ol>
      <button type="button" className="pass-main" onClick={() => void take('book', true)}>PDF para imprenta</button><p className="pass-soft">Trae 3 mm de sangrado y caja de corte, a 400 puntos por pulgada. Sigue siendo una credencial de proyecto: no lleva escudo, código de país ni zona de lectura de máquina.</p></section>
    <section><h2>Tu ORCID</h2><p>{badOrcid ? 'Ese ORCID no pasa su dígito de control: no aparecerá en la libreta.' : orcid ? <a href={`https://orcid.org/${orcid}`} target="_blank" rel="noreferrer">Ver tu página en orcid.org</a> : <a href="https://orcid.org/register" target="_blank" rel="noreferrer">Crear uno gratis</a>} También firma tus reportes.</p>{card.photo && <button type="button" onClick={() => keep({ photo: '' })}>Quitar mi foto</button>}<button type="button" onClick={() => print('book')}>Imprimir la libreta</button><WorldProof signal={card.id} /></section>
    <section><h2>Registros de este navegador</h2><Link className="pass-main" to="/observatory?ver=observar">Hacer un registro</Link>
      {records.length ? <ul className="pass-records">{records.map(r => <li key={r.id}><div><b>{r.type}</b><small>{formatTime(r.recorded_at)} · {r.latitude === null || r.longitude === null ? 'sin posición' : `${place(r.latitude, r.longitude)} · ${r.location_source === 'browser' ? 'GPS del aparato' : 'escrita a mano, no sella'}`} · {r.cloud_status === 'sent' ? 'enviado, pendiente de revisión' : 'solo en este navegador'}</small>{r.notes && <p>{r.notes}</p>}</div>
        <button type="button" onClick={() => { const next = records.filter(q => q.id !== r.id); setRecords(next); writeRecords(next); }} aria-label={`Quitar ${r.type} del ${r.recorded_at.slice(0, 10)}`}>Quitar</button></li>)}</ul> : <p className="pass-empty">Ninguno todavía.</p>}</section>
    <section className="pass-two"><div><h2>Guardar</h2><p>El archivo lleva tus registros, sus sellos y una firma. Sirve de copia y se puede comprobar en otro equipo.</p>
      <button type="button" className="pass-main" onClick={() => void save()}>Descargar firmado</button>
      {erase ? <p>Se borran nombre, foto, registros y llave de este navegador. No se puede deshacer; lo ya enviado a OLEA no se borra. <button type="button" onClick={() => { writeRecords([]); setRecords([]); setHolder(EMPTY); localStorage.removeItem(HOLDER); localStorage.removeItem(CARD); setErase(false); void deviceKey(true).then(() => location.reload()); }}>Borrar todo</button> <button type="button" onClick={() => setErase(false)}>Cancelar</button></p>
        : <button type="button" onClick={() => setErase(true)}>Borrar mis datos</button>}</div>
      <div><h2>Comprobar un pasaporte</h2><p>Dice si el archivo cambió desde que se firmó. No dice quién lo firmó ni si estuvo allí: el GPS de un teléfono se puede falsear.</p>
        <label className="pass-main pass-file">Elegir archivo<input type="file" accept=".json,application/json" onChange={e => { void check(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {checked && <p role="status" className={checked.ok ? 'pass-ok' : 'pass-bad'}>{checked.ok ? <>Sin cambios desde la firma. {checked.passport!.holder.name || 'Titular sin nombre'}, {checked.passport!.stamps.length} sellos, {formatTime(checked.passport!.issued)}. Llave <code>{checked.key}</code></> : checked.passport ? 'El contenido cambió después de la firma.' : 'No es un pasaporte de OLEA.'}</p>}</div></section>
    <div className="print-card" aria-hidden="true"><CardFront f={face} /><CardBack f={face} /></div><div className="print-book" aria-hidden="true">{sides.map((s, i) => <div key={i}>{s}</div>)}</div>
  </div>;
}
