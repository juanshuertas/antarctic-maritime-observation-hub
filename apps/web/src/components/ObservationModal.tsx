/**
 * OBSERVAR — captura de campo del observatorio publico.
 *
 * Se abre como una cámara: primero la foto, después dos o tres toques, y al final una postal.
 * Camara en vivo, varias fotos, identificacion asistida por modelo de vision e
 * envio directo a Supabase (tabla `olea_public_observations` + bucket privado).
 * Todo lo que entra por aqui nace como PENDING_REVIEW: no se mezcla con la
 * cadena auditada PB124.
 *
 * Sin conexion el registro no se pierde: queda en la lista local del mapa y se
 * ofrece reintentar el envio sin volver a llenar el formulario.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import './observe.css';
import { readPlace } from '../lib/photo-place';
import { fromPolar, toPolar } from '../lib/polar-smoc-field';
import { postcard } from '../lib/postcard';
import { ANTARCTICA } from './PassportArt';
import { MARK } from '../lib/brand';
import { earn } from '../lib/achievements';
import { checkPhoto, labelPhoto, sealRecord } from '../lib/photo-check';
import AutoLabels from './AutoLabels';
import FieldScan from './FieldScan';
import { KINDS, countLabels, type Reading } from '../lib/detect';
import {
  identifyPhoto, shrinkImage, uploadObservationPhoto, createPublicObservation,
  type VisionResult,
} from '../lib/olea-cloud';

export interface LocalRecord {
  id: string;
  type: string;
  notes: string;
  recorded_at: string;
  latitude: number | null;
  longitude: number | null;
  accuracy_m?: number | null;
  location_source: 'browser' | 'manual' | 'none';
  status: string;
  photo_count?: number;
  ai_summary?: string | null;
  cloud_status?: 'sent' | 'local_only';
}

interface ObservationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (record: LocalRecord) => void;
}

/** Catalogo de lo que se puede registrar en campo, agrupado por dominio. */
const CATALOG: { group: string; emoji: string; items: string[] }[] = [
  {
    group: 'Fauna', emoji: '🐋',
    items: [
      'Cetáceos (ballenas, delfines)', 'Pinnípedos (focas, lobos marinos)', 'Pingüinos',
      'Aves marinas', 'Krill o enjambre', 'Peces', 'Bentos y esponjas',
      'Fauna varada o muerta', 'Interacción fauna–buque',
    ],
  },
  {
    group: 'Hielo', emoji: '🧊',
    items: [
      'Iceberg tabular', 'Iceberg no tabular o growler', 'Banquisa / hielo marino',
      'Nilas o hielo nuevo', 'Hielo panqueque', 'Grieta o polinia',
      'Desprendimiento (calving)', 'Hielo sucio o con sedimento',
    ],
  },
  {
    group: 'Océano y atmósfera', emoji: '🌊',
    items: [
      'Estado del mar y oleaje', 'Color del agua o floración', 'Visibilidad y nubosidad',
      'Viento y mar de fondo', 'Aurora austral', 'Precipitación', 'Niebla',
    ],
  },
  {
    group: 'Actividad humana', emoji: '🚢',
    items: [
      'Buque avistado', 'Arte de pesca o actividad pesquera', 'Base, refugio o campamento',
      'Aeronave', 'Turismo o desembarco', 'Residuos o plástico',
      'Mancha de hidrocarburo', 'Ruido o molestia a fauna',
    ],
  },
  {
    group: 'Ciencia', emoji: '🔬',
    items: [
      'Lance CTD o muestreo', 'Despliegue de instrumento', 'Boya o deriva',
      'Marcaje o anillamiento', 'Nota oceanográfica general', 'Incidente o seguridad',
    ],
  },
];

const MAX_PHOTOS = 8;

interface Shot {
  id: string;
  blob: Blob;
  url: string;
  sha256?: string;
  hint?: string;
}

/** Se monta solo cuando está abierto: así los hooks no cambian de orden y la cámara se apaga al cerrar. */
export default function ObservationModal(props: ObservationModalProps) {
  return props.isOpen ? <OpenModal {...props} /> : null;
}

function OpenModal({ isOpen, onClose, onSave }: ObservationModalProps) {
  const [group, setGroup] = useState(CATALOG[0].group);
  const [kind, setKind] = useState(CATALOG[0].items[0]);
  const [notes, setNotes] = useState('');
  const [observer, setObserver] = useState('');

  const [lat, setLat] = useState('');
  const [lon, setLon] = useState('');
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [source, setSource] = useState<'browser' | 'manual' | 'none'>('none');
  const [locStatus, setLocStatus] = useState('El navegador pedirá permiso. La ubicación se guarda solo si la confirmas.');
  const [locating, setLocating] = useState(false);

  const [shots, setShots] = useState<Shot[]>([]);
  const [camOpen, setCamOpen] = useState(false);
  const [camError, setCamError] = useState<string | null>(null);

  const [ai, setAi] = useState<VisionResult | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  // Modo "lente": el modelo va mirando mientras apuntas, sin obturador.
  const [autoOn, setAutoOn] = useState(false), [scanOn, setScanOn] = useState(false);
  const reading = useRef<Reading | null>(null);
  const [liveOn, setLiveOn] = useState(false);
  const [liveResult, setLiveResult] = useState<VisionResult | null>(null);
  const [liveNote, setLiveNote] = useState<string | null>(null);
  const liveBusy = useRef(false);
  const lastSig = useRef<Uint8ClampedArray | null>(null);
  const cadence = useRef(5000);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  // Tres momentos: mirar, contar y la postal.
  const [step, setStep] = useState<'mirar' | 'contar' | 'postal'>('mirar'), [taken, setTaken] = useState<string | null>(null), [card, setCard] = useState(''), [drag, setDrag] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const items = useMemo(() => CATALOG.find((c) => c.group === group)?.items ?? [], [group]);

  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCamOpen(false);
    setLiveOn(false);
    setAutoOn(false);
    setScanOn(false);
    lastSig.current = null;
  };

  // La camara no puede quedar encendida si el modal se cierra.
  useEffect(() => () => stopCamera(), []);
  useEffect(() => { if (!isOpen) stopCamera(); }, [isOpen]);
  // Solo se sueltan al cerrar: las fotos siguen en pantalla mientras cambia la lista.
  const urls = useRef<string[]>([]);
  useEffect(() => { urls.current = shots.map((s) => s.url); }, [shots]);
  useEffect(() => () => { urls.current.forEach((u) => URL.revokeObjectURL(u)); }, []);


  // El video existe cuando la página ya se dibujó: conectarlo antes dejaba la cámara en negro.
  useEffect(() => { const v = videoRef.current; if (camOpen && step === 'mirar' && v && v.srcObject !== streamRef.current) { v.srcObject = streamRef.current; void v.play().catch(() => {}); } }, [camOpen, step]);

  const openCamera = async () => {
    setCamError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError('Este navegador no da acceso a la cámara. Usa "Subir foto".');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } },
        audio: false,
      });
      streamRef.current = stream;
      setCamOpen(true);
    } catch (e) {
      const name = (e as { name?: string }).name;
      setCamError(`${name === 'NotAllowedError' ? 'Falta el permiso de la cámara. Dalo en los ajustes del sitio' : name === 'NotReadableError' ? 'Otra aplicación está usando la cámara. Ciérrala' : 'No se pudo abrir la cámara'}, o usa "Subir foto".`);
    }
  };

  const addBlob = async (raw: Blob) => {
    if (shots.length >= MAX_PHOTOS) return;
    try {
      if (raw instanceof File) { const w = readPlace(await raw.arrayBuffer()); if (w.taken) setTaken(w.taken); if (w.lat !== undefined && w.lon !== undefined && source !== 'browser') { setLat(w.lat.toFixed(5)); setLon(w.lon.toFixed(5)); setAccuracy(null); setSource('manual'); setLocStatus('La posición venía en la foto. Corrígela si no es.'); } }
      const { blob } = await shrinkImage(raw);
      const id = crypto.randomUUID();
      setShots((prev) => [...prev, { id, blob, url: URL.createObjectURL(blob) }]);
      const found = await checkPhoto(blob);
      setShots((prev) => prev.map((s) => (s.id === id ? { ...s, ...found } : s)));
    } catch {
      setCamError('No se pudo procesar esa imagen.');
    }
  };

  const shoot = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext('2d')?.drawImage(video, 0, 0);
    setTaken(new Date().toISOString());
    canvas.toBlob((b) => { if (b) void addBlob(b).then(() => { stopCamera(); setStep('contar'); }); }, 'image/jpeg', 0.92);
    // Lo que el lente venia leyendo es la identificacion de esa captura.
    if (liveResult?.ok && !ai) setAi(liveResult);
    // Las etiquetas del aparato se proponen como nota: la persona las corrige antes de enviar.
    const tracks = autoOn ? reading.current?.tracks ?? [] : [];
    if (tracks.length) {
      const text = `Reconocido por el teléfono, sin confirmar: ${countLabels(tracks).join(', ')}.`;
      setNotes((n) => (n.includes(text) ? n : `${n.trim()}${n.trim() ? '\n' : ''}${text}`));
      const guess = KINDS[[...tracks].sort((a, b) => b.score - a.score)[0].label];
      if (guess && !notes.trim()) { setGroup(guess[0]); setKind(guess[1]); }
    }
  };

  /** Firma barata de la escena (32x32 en gris) para no gastar cuota en fotogramas iguales. */
  const sceneChanged = (video: HTMLVideoElement): boolean => {
    const c = document.createElement('canvas');
    c.width = 32; c.height = 32;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return true;
    ctx.drawImage(video, 0, 0, 32, 32);
    const data = ctx.getImageData(0, 0, 32, 32).data;
    const prev = lastSig.current;
    lastSig.current = data;
    if (!prev) return true;
    let diff = 0;
    for (let i = 0; i < data.length; i += 4) diff += Math.abs(data[i] - prev[i]);
    return diff / (data.length / 4) > 7; // umbral: cambio real, no ruido del sensor
  };

  const grabFrame = (maxSide: number): Promise<Blob | null> => {
    const video = videoRef.current;
    if (!video?.videoWidth) return Promise.resolve(null);
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    const c = document.createElement('canvas');
    c.width = Math.round(video.videoWidth * scale);
    c.height = Math.round(video.videoHeight * scale);
    c.getContext('2d')?.drawImage(video, 0, 0, c.width, c.height);
    return new Promise((res) => c.toBlob(res, 'image/jpeg', 0.75));
  };

  const handleLocate = () => {
    if (!navigator.geolocation) { setLocStatus('Geolocalización no disponible en este navegador.'); return; }
    setLocating(true);
    setLocStatus('Obteniendo coordenadas GPS…');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLat(pos.coords.latitude.toFixed(6));
        setLon(pos.coords.longitude.toFixed(6));
        setAccuracy(Math.round(pos.coords.accuracy));
        setSource('browser');
        setLocStatus(`Posición fijada · precisión ±${Math.round(pos.coords.accuracy)} m`);
        setLocating(false);
      },
      () => { setLocStatus('No se pudo obtener señal GPS. Puedes escribir las coordenadas a mano.'); setLocating(false); },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
  };

  // El bucle no es streaming real: muestrea fotogramas. El plan gratuito de
  // Gemini ronda los 15 req/min, asi que solo manda cuando la escena cambio y
  // se frena solo si la cuota responde 429.
  useEffect(() => {
    if (!liveOn || !camOpen) return;
    let stopped = false;

    const tick = async () => {
      if (stopped || liveBusy.current) return;
      const video = videoRef.current;
      if (!video?.videoWidth || !sceneChanged(video)) return;

      const frame = await grabFrame(768);
      if (!frame || stopped) return;

      liveBusy.current = true;
      const result = await identifyPhoto({
        blob: frame,
        hintType: kind,
        lat: lat ? parseFloat(lat) : null,
        lon: lon ? parseFloat(lon) : null,
      }).catch((e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) } as VisionResult));
      liveBusy.current = false;
      if (stopped) return;

      if (result.ok) {
        cadence.current = 5000;
        setLiveNote(null);
        setLiveResult(result);
      } else if (/cuota|429|quota/i.test(result.error ?? '')) {
        cadence.current = Math.min(30000, cadence.current * 2);
        setLiveNote('Cuota del modelo al limite: el lente va mas lento.');
      } else {
        setLiveNote(result.error ?? 'El lente no pudo analizar el cuadro.');
      }
    };

    const id = setInterval(() => void tick(), cadence.current);
    void tick();
    return () => { stopped = true; clearInterval(id); };
  }, [liveOn, camOpen, kind, lat, lon]);

  const [local, setLocal] = useState('');
  const runLocal = async () => {
    setLocal('Preparando el modelo…');
    try {
      const r = await labelPhoto(shots[shots.length - 1].blob, (p) => setLocal(`Descargando el modelo: ${p} %`));
      setLocal(`${r.labels ? `Reconoce: ${r.labels}. Confírmalo tú.` : 'No reconoce nada de lo que sabe buscar: aves, barcos, aviones y vehículos.'}${r.people ? ' Hay personas en la foto: pide su permiso antes de enviarla.' : ''}`);
      if (r.labels) {
        const text = `Reconocido por el teléfono, sin confirmar: ${r.labels}.`;
        setNotes((n) => (n.includes(text) ? n : `${n.trim()}${n.trim() ? '\n' : ''}${text}`));
      }
    } catch { setLocal('No se pudo usar el modelo en este aparato.'); }
  };

  const runIdentify = async () => {
    if (!shots.length) return;
    setAiBusy(true);
    setAi(null);
    const result = await identifyPhoto({
      blob: shots[0].blob,
      hintType: kind,
      lat: lat ? parseFloat(lat) : null,
      lon: lon ? parseFloat(lon) : null,
    }).catch((e) => ({ ok: false, error: e instanceof Error ? e.message : String(e) } as VisionResult));
    setAi(result);
    setAiBusy(false);
  };

  const adoptAi = () => {
    if (!ai?.summary) return;
    setNotes((prev) => (prev.trim() ? `${prev.trim()}\n\n` : '') + `Identificación asistida: ${ai.summary}`);
  };

  const submit = async () => {
    if (!notes.trim() && shots.length === 0) {
      setSendError('Agrega al menos una nota o una foto.');
      return;
    }
    setSending(true);
    setSendError(null);

    const parsedLat = lat.trim() !== '' ? parseFloat(lat) : null;
    const parsedLon = lon.trim() !== '' ? parseFloat(lon) : null;
    const capturedAt = taken ?? new Date().toISOString();

    const seal = await sealRecord({ type: kind, notes: notes.trim(), captured_at_utc: capturedAt, latitude: parsedLat, longitude: parsedLon, photos: shots.map((s) => s.sha256 ?? null) });
    let cloudStatus: 'sent' | 'local_only' = 'local_only';
    try {
      const paths: string[] = [];
      for (let i = 0; i < shots.length; i += 1) {
        paths.push(await uploadObservationPhoto(shots[i].blob, i));
      }
      await createPublicObservation({
        observation_type: kind,
        notes: notes.trim() || null,
        captured_at_utc: capturedAt,
        device_local_time: new Date().toString().slice(0, 33),
        latitude: parsedLat,
        longitude: parsedLon,
        accuracy_m: accuracy,
        location_source: parsedLat !== null ? source : 'none',
        observer_name: observer.trim() || null,
        photo_paths: paths,
        ai_identification: ai?.ok ? (ai as unknown as Record<string, unknown>) : {},
        app_metadata: { group, user_agent: navigator.userAgent.slice(0, 180), photos: paths.length, photo_sha256: shots.map((s) => s.sha256 ?? null), seal },
      });
      cloudStatus = 'sent';
      setSent(true);
    } catch (e) {
      setSendError(e instanceof Error ? e.message : String(e));
    }

    onSave({
      id: `OBS-${Date.now().toString().slice(-5)}`,
      type: kind,
      notes: notes.trim(),
      recorded_at: capturedAt,
      latitude: parsedLat,
      longitude: parsedLon,
      accuracy_m: accuracy,
      location_source: parsedLat !== null ? source : 'none',
      status: cloudStatus === 'sent' ? 'sent_pending_review' : 'local_unreviewed',
      photo_count: shots.length,
      ai_summary: ai?.summary ?? null,
      cloud_status: cloudStatus,
    });

    setSending(false);
    setCard(await postcard({ photo: shots[0]?.url, kind, when: capturedAt, lat: parsedLat, lon: parsedLon, notes: notes.trim(), key: seal?.key ?? '' }).catch(() => ''));
    if (shots.some((s) => s.sha256 && !s.hint)) earn('nitida');
    stopCamera(); setStep('postal');
  };

  const close = () => { stopCamera(); onClose(); };

  // En un teléfono la cámara se abre sola; en un computador se espera la foto.
  useEffect(() => { if (window.matchMedia('(pointer:coarse)').matches) void openCamera(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const take = async (files: FileList | null) => { const list = Array.from(files ?? []).filter((f) => f.type.startsWith('image/')).slice(0, MAX_PHOTOS - shots.length); if (!list.length) return; for (const f of list) await addBlob(f); stopCamera(); setStep('contar'); };
  const point = lat.trim() && lon.trim() && Number.isFinite(+lat) && Number.isFinite(+lon) ? toPolar(+lon, +lat).map((v) => v * 46 / 2_700_000) : null;
  const place = (e: React.MouseEvent<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(), x = ((e.clientX - r.left) / r.width - .5) * 124, y = ((e.clientY - r.top) / r.height - .5) * 124, [lo, la] = fromPolar(x / 46 * 2_700_000, -y / 46 * 2_700_000); setLat(la.toFixed(3)); setLon(lo.toFixed(3)); setAccuracy(null); setSource('manual'); setLocStatus('Punto puesto a mano en el mapa.'); };
  const share = async () => { earn('postal'); const blob = await (await fetch(card)).blob(), file = new File([blob], 'postal-olea.jpg', { type: 'image/jpeg' }); try { if (navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file] }); return; } } catch { return; } const a = document.createElement('a'); a.href = card; a.download = file.name; a.click(); };
  const again = () => { setStep('mirar'); setShots([]); setNotes(''); setAi(null); setLocal(''); setCard(''); setSent(false); setSendError(null); setTaken(null); if (window.matchMedia('(pointer:coarse)').matches) void openCamera(); };
  const picker = <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { void take(e.target.files); e.target.value = ''; }} />;

  return (
    <div className="see" role="dialog" aria-modal="true" aria-label="Observar" onKeyDown={(e) => { if (e.key === 'Escape') close(); }} onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); void take(e.dataTransfer.files); }}>
      {picker}
      {shots[0] && step !== 'mirar' && <img className="see-back" src={shots[0].url} alt="" />}
      <button type="button" className="see-close" onClick={close} aria-label="Cerrar">×</button>

      {step === 'mirar' && <div className="see-look" data-scan={camOpen && scanOn || undefined}>
        {camOpen ? <div className="see-video"><video ref={videoRef} playsInline muted />{scanOn && <FieldScan media={videoRef} close={() => setScanOn(false)} save={(photo, note) => { setTaken(new Date().toISOString()); if (note) setNotes((n) => (n.includes(note) ? n : `${n.trim()}${n.trim() ? '\n' : ''}${note}`)); void addBlob(photo).then(() => { stopCamera(); setStep('contar'); }); }} />}{autoOn && !scanOn && <AutoLabels media={videoRef} onRead={(r) => { reading.current = r; }} />}
          {liveOn && <p className="see-lens" role="status">{liveResult?.ok ? liveResult.summary : liveNote ?? 'Apunta y espera un momento…'}</p>}</div>
          : <div className="see-empty" data-drag={drag || undefined}><svg viewBox="-50 -50 100 100" aria-hidden="true"><path fill="currentColor" fillRule="evenodd" d={MARK} /></svg><h2>¿Qué estás viendo?</h2><p>Suelta aquí una foto, o ábrela. Si trae hora y lugar, OLEA los llena por ti.</p>
            <div><button type="button" className="see-main" onClick={() => fileRef.current?.click()}>Elegir una foto</button><button type="button" onClick={() => void openCamera()}>Abrir la cámara</button><button type="button" onClick={() => setStep('contar')}>Escribir sin foto</button></div>{camError && <p role="alert">{camError}</p>}</div>}
        {camOpen && !scanOn && <div className="see-controls"><div className="see-modes" role="group" aria-label="Qué estás viendo">{CATALOG.map((c) => <button key={c.group} type="button" aria-pressed={group === c.group} onClick={() => { setGroup(c.group); setKind(c.items[0]); }}>{c.group}</button>)}</div>
          <div className="see-shoot"><button type="button" onClick={() => fileRef.current?.click()}>Fotos</button><button type="button" className="see-shutter" onClick={shoot} aria-label="Tomar la foto" /><button type="button" onClick={() => { stopCamera(); setStep('contar'); }}>Sin foto</button></div>
          <div className="see-extra"><button type="button" aria-pressed={scanOn} onClick={() => setScanOn(true)}>Escanear en 3D</button><button type="button" aria-pressed={autoOn} onClick={() => setAutoOn((v) => !v)}>Etiquetas</button><button type="button" aria-pressed={liveOn} onClick={() => { setLiveOn((v) => !v); setLiveResult(null); setLiveNote(null); lastSig.current = null; }}>Lente</button></div></div>}
      </div>}

      {step === 'contar' && <div className="see-tell"><div className="see-photos">{shots.map((s) => <figure key={s.id}><img src={s.url} alt="Tu foto" />{s.hint && <figcaption>{s.hint}</figcaption>}<button type="button" onClick={() => setShots((p) => p.filter((x) => x.id !== s.id))} aria-label="Quitar esta foto">×</button></figure>)}
          {shots.length < MAX_PHOTOS && <button type="button" className="see-add" onClick={() => fileRef.current?.click()}>{shots.length ? 'Otra foto' : 'Poner una foto'}</button>}</div>
        <form className="see-sheet" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
          <h2>Cuéntanos</h2>
          <div className="see-modes" role="group" aria-label="Tipo">{CATALOG.map((c) => <button key={c.group} type="button" aria-pressed={group === c.group} onClick={() => { setGroup(c.group); setKind(c.items[0]); }}>{c.group}</button>)}</div>
          <div className="see-kinds" role="group" aria-label="Qué era">{items.map((i) => <button key={i} type="button" aria-pressed={kind === i} onClick={() => setKind(i)}>{i}</button>)}</div>
          <textarea aria-label="Notas" placeholder="Cuántos eran, qué hacían, cómo estaba el mar…" value={notes} onChange={(e) => setNotes(e.target.value)} />
          {shots.length > 0 && <div className="see-ask"><button type="button" onClick={() => void runLocal()}>Reconocer aquí</button><button type="button" onClick={() => void runIdentify()} disabled={aiBusy}>{aiBusy ? 'Analizando…' : 'Preguntar al modelo'}</button>
            <p role="status">{ai?.ok ? <>{ai.summary} {ai.caveats} <button type="button" onClick={adoptAi}>Copiar a mis notas</button></> : ai ? ai.error : local || '«Reconocer aquí» no envía la foto. «Preguntar al modelo» la analiza en el servidor. Confirma siempre lo que digan.'}</p></div>}
          <div className="see-where"><svg viewBox="-62 -62 124 124" onClick={place} role="img" aria-label="Mapa de la Antártida. Toca para poner el punto."><circle r="61" /><path d={ANTARCTICA} />{point && Math.hypot(point[0], point[1]) < 61 && <><circle cx={point[0]} cy={-point[1]} r="3.4" className="dot" /><circle cx={point[0]} cy={-point[1]} r="8" className="ring" /></>}</svg>
            <div><h3>¿Dónde fue?</h3><button type="button" onClick={handleLocate} disabled={locating}>{locating ? 'Buscando…' : 'Estoy aquí'}</button><p>{source === 'none' ? 'O toca el mapa. También puedes escribirlo.' : locStatus}</p>
              <span><input aria-label="Latitud" placeholder="Latitud" inputMode="decimal" value={lat} onChange={(e) => { setLat(e.target.value); setSource('manual'); }} /><input aria-label="Longitud" placeholder="Longitud" inputMode="decimal" value={lon} onChange={(e) => { setLon(e.target.value); setSource('manual'); }} /></span></div></div>
          <input aria-label="Tu nombre, opcional" placeholder="Tu nombre (opcional)" value={observer} maxLength={120} onChange={(e) => setObserver(e.target.value)} />
          {sendError && <p role="alert">{sendError}</p>}
          <button type="submit" className="see-main" disabled={sending}>{sending ? 'Enviando…' : 'Enviar'}</button>
          <p className="see-fine">Va al equipo de OLEA para revisión; no se publica. Incluye las fotos con su huella, el lugar si lo pusiste y la firma de este aparato, la misma de tu pasaporte.{taken ? ` Hora de la foto: ${new Date(taken).toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })}.` : ''}</p></form></div>}

      {step === 'postal' && <div className="see-card">{card && <img src={card} alt="Tu postal con la foto, el lugar y la fecha" />}<h2>{sent ? 'Enviado. Gracias por mirar' : 'Guardado en este aparato'}</h2><p>{sent ? 'El equipo lo revisa antes de usarlo. Esta postal es para ti.' : `No se pudo enviar ahora (${sendError}). Tu registro no se perdió.`}</p>
        <div>{card && <button type="button" className="see-main" onClick={() => void share()}>Compartir la postal</button>}{!sent && <button type="button" onClick={() => { setStep('contar'); }}>Intentar otra vez</button>}<button type="button" onClick={again}>Hacer otro</button><button type="button" onClick={close}>Volver al mapa</button></div></div>}
    </div>
  );
}
