// SPDX-License-Identifier: AGPL-3.0-or-later
// El computador muestra un código; el teléfono lo abre y le pasa registros, fotos y posición.
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import QRCode from 'qrcode';
import './plain.css';
import { readRecords, writeRecords } from '../lib/field-records';
import { shrinkImage } from '../lib/olea-cloud';
import { cleanRecord, connect, newRoom, readRoom, type Message } from '../lib/phone-link';
import type { LocalRecord } from '../components/ObservationModal';

type Link2 = Awaited<ReturnType<typeof connect>>;
const merge = (list: LocalRecord[]) => { const old = readRecords(), ids = new Set(old.map(r => r.id)), fresh = list.map(cleanRecord).filter((r): r is LocalRecord => !!r && !ids.has(r.id)); if (fresh.length && !writeRecords([...fresh, ...old].sort((a, b) => b.recorded_at.localeCompare(a.recorded_at)))) return -1; return fresh.length; };
const where = (lat: number | null, lon: number | null) => lat === null || lon === null ? 'sin posición' : `${Math.abs(lat).toFixed(4)}° ${lat < 0 ? 'S' : 'N'}, ${Math.abs(lon).toFixed(4)}° ${lon < 0 ? 'O' : 'E'}`;
let recent: GeolocationPosition | null = null;
const locate = () => recent && Date.now() - recent.timestamp < 60_000 ? Promise.resolve(recent) : new Promise<GeolocationPosition | null>(ok => { if (!navigator.geolocation) { ok(null); return; } navigator.geolocation.getCurrentPosition(ok, () => ok(null), { enableHighAccuracy: true, timeout: 8_000, maximumAge: 30_000 }); });

export default function PhonePage() {
  const [guest] = useState(() => readRoom(location.hash)); return guest ? <Phone room={guest} /> : <Computer />;
}
function Computer() {
  const [room] = useState(newRoom), [qr, setQr] = useState(''), [up, setUp] = useState(false), [seen, setSeen] = useState(false), [place, setPlace] = useState<Extract<Message, { kind: 'posicion' }> | null>(null), [items, setItems] = useState<{ record: LocalRecord; image: string }[]>([]), [note, setNote] = useState(''), link = useRef<Link2 | null>(null), url = `${location.origin}${import.meta.env.BASE_URL}telefono#${room.id}.${room.secret}`;
  useEffect(() => {
    document.title = 'OLEA · Teléfono'; let gone = false; void QRCode.toDataURL(url, { margin: 1, width: 720 }).then(setQr);
    void connect(room, m => {
      setSeen(true);
      if (m.kind === 'posicion' && Math.abs(m.lat) <= 90 && Math.abs(m.lon) <= 180) setPlace(m);
      else if (m.kind === 'registros' && Array.isArray(m.list)) { const n = merge(m.list); setNote(n < 0 ? 'No hay espacio para guardar los registros.' : n ? `Llegaron ${n} registros nuevos.` : 'Los registros ya estaban aquí.'); void link.current?.send({ kind: 'listo', count: Math.max(0, n) }); }
      else if (m.kind === 'foto') { const r = cleanRecord(m.record); if (r && /^data:image\/jpeg;base64,[\w+/=]+$/.test(m.image)) { merge([r]); setItems(l => [{ record: r, image: m.image }, ...l].slice(0, 30)); void link.current?.send({ kind: 'listo', count: 1 }); } }
    }, setUp).then(l => { if (gone) l.stop(); else link.current = l; });
    return () => { gone = true; link.current?.stop(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="plain"><nav><Link to="/observatory">Volver al mapa</Link><Link to="/passport">Mi pasaporte</Link></nav><h1>Conecta tu teléfono</h1>
    <div className="phone"><div>{qr && <img className="phone-qr" src={qr} alt="Código para abrir en el teléfono" />}<p role="status" style={{ marginTop: 12 }}>{!up ? 'Conectando…' : seen ? 'Teléfono conectado.' : 'Listo. Apunta la cámara del teléfono a este código.'}</p></div>
      <div><p>Deja esta página abierta. Desde el teléfono podrás enviar fotos, tu posición y los registros que ya hiciste. Todo viaja cifrado y solo este computador puede leerlo.</p>
        {place && <><h2>Posición del teléfono</h2><p>{where(place.lat, place.lon)}, con {Math.round(place.accuracy)} m de precisión. {new Date(place.at).toLocaleTimeString('es-CO')}</p></>}
        {note && <p role="status">{note} <Link to="/passport">Ver en el pasaporte</Link></p>}
        {items.length > 0 && <><h2>Recibido</h2><ul className="phone-list">{items.map(i => <li key={i.record.id}><img src={i.image} alt="" /><div><b>{i.record.notes || i.record.type}</b><small>{where(i.record.latitude, i.record.longitude)}</small><small>{new Date(i.record.recorded_at).toLocaleString('es-CO')}</small><a href={i.image} download={`${i.record.id}.jpg`}>Guardar la foto</a></div></li>)}</ul></>}
        {!items.length && !place && !note && <><h2>También puedes instalar OLEA</h2><p>En el teléfono abre el mapa y elige «Agregar a pantalla de inicio» en el menú del navegador.</p></>}</div></div></div>;
}
function Phone({ room }: { room: { id: string; secret: string } }) {
  const [up, setUp] = useState(false), [note, setNote] = useState(''), [words, setWords] = useState(''), [share, setShare] = useState(false), link = useRef<Link2 | null>(null), watch = useRef(0), mine = readRecords();
  useEffect(() => { document.title = 'OLEA · Teléfono'; let gone = false; void connect(room, m => { if (m.kind === 'listo') setNote(m.count ? 'El computador lo recibió.' : 'El computador ya lo tenía.'); }, setUp).then(l => { if (gone) { l.stop(); return; } link.current = l; void l.send({ kind: 'hola' }); }); return () => { gone = true; navigator.geolocation?.clearWatch(watch.current); link.current?.stop(); }; }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const photo = async (f?: File) => {
    if (!f) return; setNote('Preparando la foto…');
    try {
      const [small, spot] = await Promise.all([shrinkImage(f, 1100, .72), locate()]), image = await new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(small.blob); }), at = new Date().toISOString();
      if (image.length > 170_000) { const tiny = await shrinkImage(f, 720, .6); return await deliver(await new Promise<string>(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.readAsDataURL(tiny.blob); }), spot, at); } await deliver(image, spot, at);
    } catch { setNote('No se pudo leer esa foto.'); }
  };
  const deliver = async (image: string, spot: GeolocationPosition | null, at: string) => { const record: LocalRecord = { id: `OBS-${at.replace(/\D/g, '').slice(0, 17)}`, type: 'Fotografía de campo', notes: words.trim(), recorded_at: at, latitude: spot?.coords.latitude ?? null, longitude: spot?.coords.longitude ?? null, accuracy_m: spot?.coords.accuracy ?? null, location_source: spot ? 'browser' : 'none', status: 'PENDING_REVIEW', photo_count: 1, cloud_status: 'local_only' }; merge([record]); await link.current?.send({ kind: 'foto', record, image }); setWords(''); setNote(up ? 'Enviada.' : 'Se enviará cuando vuelva la conexión.'); };
  const follow = () => { if (share) { navigator.geolocation.clearWatch(watch.current); setShare(false); return; } if (!navigator.geolocation) { setNote('Este teléfono no da su posición al navegador.'); return; } let last = 0; watch.current = navigator.geolocation.watchPosition(p => { recent = p; if (Date.now() - last < 4000) return; last = Date.now(); void link.current?.send({ kind: 'posicion', lat: p.coords.latitude, lon: p.coords.longitude, accuracy: p.coords.accuracy, at: new Date(p.timestamp).toISOString() }); }, () => { setShare(false); setNote('No hay permiso para usar la posición.'); }, { enableHighAccuracy: true }); setShare(true); };
  return <div className="plain"><h1>Teléfono conectado a OLEA</h1><p role="status">{up ? 'En línea con tu computador.' : 'Buscando el computador…'}</p>
    <label className="phone-field">Qué ves<textarea rows={2} maxLength={500} value={words} onChange={e => setWords(e.target.value)} /></label>
    <div className="plain-row"><label className="plain-main" style={{ position: 'relative' }}>Tomar foto y enviar<input type="file" accept="image/*" capture="environment" style={{ position: 'absolute', opacity: 0, inset: 0 }} onChange={e => { void photo(e.target.files?.[0]); e.target.value = ''; }} /></label><button type="button" className="plain-main plain-more" aria-pressed={share} onClick={follow}>{share ? 'Dejar de compartir mi posición' : 'Compartir mi posición'}</button>
      {mine.length > 0 && <button type="button" className="plain-main plain-more" onClick={() => { for (let i = 0; i < mine.length; i += 60) void link.current?.send({ kind: 'registros', list: mine.slice(i, i + 60) }); setNote('Enviando…'); }}>Enviar mis {mine.length} registros</button>}</div>
    <p role="status">{note}</p><p><Link to="/observatory?ver=observar">Hacer un registro completo</Link></p></div>;
}
