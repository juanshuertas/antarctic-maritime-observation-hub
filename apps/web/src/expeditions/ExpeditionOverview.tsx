import { useState, type ReactNode } from 'react';
import { useParams, Link } from 'react-router-dom';
import PeaceBoatOverview from './PeaceBoatOverview';
import {
  Compass,
  MapPin,
  Layers,
  Activity,
  CheckCircle2,
  ShieldCheck,
  Radio,
  Cpu,
  ExternalLink,
  ChevronRight,
  FileText,
  HeartPulse,
  GraduationCap,
  ShieldAlert,
  TreePine,
  Sparkles,
} from 'lucide-react';
import {
  getExpedition,
  SEED_SCIENTIFIC_MATCHUPS,
  INITIAL_SYNC_STATE,
  SEED_PAC_READINESS,
} from './expeditions-data';

export default function ExpeditionOverview(): ReactNode {
  const { expeditionId = 'exp-pac-13' } = useParams();
  const expedition = getExpedition(expeditionId);
  const isPac = expedition.programType === 'PAC' || expeditionId.startsWith('exp-pac');
  const isPeaceBoat = expedition.programType === 'PEACE_BOAT' || expeditionId === 'PB124-OLEA-2026';

  const [selectedNode, setSelectedNode] = useState('gerlache');

  if (isPeaceBoat) return <PeaceBoatOverview expedition={expedition} />;

  // Illustrative PAC corridor nodes only. NG-LEX has no fixed stations and no field data yet.
  const NODES = !isPac ? [] : [
    { id: 'gerlache', name: 'Estrecho de Gerlache', lat: -64.502, lon: -61.765, density: 'Alta', vessels: 8 },
    { id: 'lemaire', name: 'Canal Lemaire', lat: -65.092, lon: -64.020, density: 'Crítica / Estrecha', vessels: 4 },
    { id: 'deception', name: 'Isla Decepción', lat: -62.980, lon: -60.550, density: 'Fondeadero Seguro', vessels: 5 },
    { id: 'margarita', name: 'Bahía Margarita', lat: -67.720, lon: -67.280, density: 'Baja / Hielo Pack', vessels: 2 },
  ];

  const expMatchups = SEED_SCIENTIFIC_MATCHUPS.filter((m) => m.expeditionId === expeditionId);
  const matchedCount = expMatchups.filter((m) => m.status === 'MATCH').length;
  const conflictCount = expMatchups.filter((m) => m.status === 'CONFLICT').length;
  const dataGapCount = expMatchups.filter((m) => m.status === 'DATA_GAP').length;

  const completedReadinessCount = SEED_PAC_READINESS.filter((r) => r.state === 'COMPLETE').length;

  return (
    <div className="space-y-6 font-mono">
      {/* 1. TOP BANNER: RESEARCH QUESTION & NON-INTERFERENCE PRINCIPLE */}
      <div className="rounded-3xl border border-[#1b2c66] bg-gradient-to-r from-[#070f37] via-[#0a143f] to-[#050c32] p-6 shadow-xl relative overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="space-y-2 max-w-3xl">
            <div className="flex items-center gap-2 text-[#a8d887] text-xs font-bold uppercase tracking-wider">
              <ShieldCheck className="w-4 h-4" />
              <span>
                {isPac
                  ? 'Gobernanza & Principio Rector de la Expedición Colombiana'
                  : 'Principio Central de Investigación AMOH'}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-white font-sans">
              &quot;{expedition.projectPrinciple}&quot;
            </h2>
            <p className="text-xs text-[#9ba5bc] font-sans leading-relaxed">
              {expedition.principleDetails}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#0e1947] border border-[#20316c] flex flex-col justify-center min-w-[240px]">
            <span className="text-[10px] uppercase font-bold text-[#9ba5bc]">
              {isPac ? 'Alistamiento de Pilares PAC' : 'Meta de Campo (propuesta)'}
            </span>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl font-bold text-[#a3d1fe]">
                {isPac ? completedReadinessCount : 0}
              </span>
              <span className="text-xs text-[#9ba5bc]">
                / {isPac ? `${SEED_PAC_READINESS.length} requerimientos` : `${expedition.successCriteria.minimum} sesiones mín. · ${expedition.successCriteria.worthwhile} deseable · ${expedition.successCriteria.ideal} ideal`}
              </span>
            </div>
            <div className="w-full bg-[#132053] h-2 rounded-full mt-2 overflow-hidden">
              <div
                className="bg-gradient-to-r from-[#a3d1fe] to-[#a8d887] h-full rounded-full transition-all"
                style={{
                  width: `${
                    isPac
                      ? (completedReadinessCount / SEED_PAC_READINESS.length) * 100
                      : 0
                  }%`,
                }}
              />
            </div>
            <span className="text-[10px] text-[#a8d887] mt-1.5 font-bold">
              {isPac
                ? 'Auditoría cualitativa independiente activa'
                : 'Sin datos de campo: propuesta en preparación'}
            </span>
          </div>
        </div>
      </div>

      {/* PAC ACTION SHORTCUTS BAR (ONLY FOR PAC) */}
      {isPac && (
        <div className="p-4 rounded-2xl bg-[#08113a] border border-[#18285f] flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#a3d1fe] animate-pulse" />
            <span className="text-white font-bold font-sans">
              Módulos de Planificación y Gestión Antártica PAC:
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              to={`/expeditions/${expeditionId}/readiness`}
              className="px-3 py-1.5 rounded-xl bg-[#0f1c4b] border border-[#21326d] hover:border-[#a3d1fe]/50 text-[#9ba5bc] hover:text-white flex items-center gap-1.5 transition-colors"
            >
              <CheckCircle2 className="w-3.5 h-3.5 text-[#76b049]" />
              <span>Matriz de Alistamiento</span>
            </Link>
            <Link
              to={`/expeditions/${expeditionId}/documents`}
              className="px-3 py-1.5 rounded-xl bg-[#0f1c4b] border border-[#21326d] hover:border-[#a3d1fe]/50 text-[#9ba5bc] hover:text-white flex items-center gap-1.5 transition-colors"
            >
              <FileText className="w-3.5 h-3.5 text-[#a3d1fe]" />
              <span>Documentos</span>
            </Link>
            <Link
              to={`/expeditions/${expeditionId}/training`}
              className="px-3 py-1.5 rounded-xl bg-[#0f1c4b] border border-[#21326d] hover:border-[#e133a6]/50 text-[#9ba5bc] hover:text-white flex items-center gap-1.5 transition-colors"
            >
              <GraduationCap className="w-3.5 h-3.5 text-[#e133a6]" />
              <span>Curso Pre-Antártico</span>
            </Link>
            <Link
              to={`/expeditions/${expeditionId}/health`}
              className="px-3 py-1.5 rounded-xl bg-[#0f1c4b] border border-[#21326d] hover:border-[#ee415e]/50 text-[#9ba5bc] hover:text-white flex items-center gap-1.5 transition-colors"
            >
              <HeartPulse className="w-3.5 h-3.5 text-[#ee415e]" />
              <span>Salud</span>
            </Link>
            <Link
              to={`/expeditions/${expeditionId}/safety`}
              className="px-3 py-1.5 rounded-xl bg-[#0f1c4b] border border-[#21326d] hover:border-[#ee415e]/50 text-[#9ba5bc] hover:text-white flex items-center gap-1.5 transition-colors"
            >
              <ShieldAlert className="w-3.5 h-3.5 text-[#ee415e]" />
              <span>Seguridad & SOS</span>
            </Link>
            <Link
              to={`/expeditions/${expeditionId}/environment`}
              className="px-3 py-1.5 rounded-xl bg-[#0f1c4b] border border-[#21326d] hover:border-[#71bd25]/50 text-[#9ba5bc] hover:text-white flex items-center gap-1.5 transition-colors"
            >
              <TreePine className="w-3.5 h-3.5 text-[#71bd25]" />
              <span>Bioseguridad & ASPA</span>
            </Link>
            <Link
              to={`/expeditions/${expeditionId}/lessons`}
              className="px-3 py-1.5 rounded-xl bg-[#0f1c4b] border border-[#21326d] hover:border-[#fe972f]/50 text-[#9ba5bc] hover:text-white flex items-center gap-1.5 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-[#fe972f]" />
              <span>Lecciones Aprendidas</span>
            </Link>
          </div>
        </div>
      )}

      {/* 2. THREE-COLUMN MISSION CONTROL GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* COLUMN A: RESEARCH QUESTION & SCIENTIFIC METHOD (4 Cols) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Research Question Card */}
          <div className="p-5 rounded-3xl border border-[#1b2c66] bg-[#071139] space-y-4">
            <div className="flex items-center gap-2 text-[#a3d1fe] text-xs font-bold uppercase">
              <Compass className="w-4 h-4" />
              <span>Pregunta de Investigación Principal</span>
            </div>
            <p className="text-xs sm:text-sm text-white font-sans italic leading-relaxed border-l-2 border-[#a3d1fe] pl-3 py-1">
              &quot;{expedition.researchQuestion}&quot;
            </p>
            <div className="text-[11px] text-[#9ba5bc] font-sans space-y-2">
              {isPac ? (
                <>
                  <p>
                    <strong>Tesis de Campo:</strong> La Península Antártica y el Estrecho de Bransfield son corredores de alto valor ecológico y tráfico marítimo creciente.
                  </p>
                  <p>
                    AMOH conecta la sensorización local embarcada (sensores BLE, Android Field Node, CTD) con pasadas satelitales Sentinel y registros de buques en tránsito sin interferir con las operaciones navales.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    <strong>Tesis metodológica:</strong> Ninguna fuente describe por sí sola la actividad marítima. OLEA enlaza registros AIS, observación satelital (Sentinel) y observaciones de campo georreferenciadas, conservando procedencia, incertidumbre y revisión humana.
                  </p>
                  <p>
                    <strong>Observación ≠ causalidad.</strong> Acuerdo, desacuerdo y vacío de datos son resultados científicos válidos. La ausencia de AIS no implica ausencia de buque.
                  </p>
                </>
              )}
            </div>
          </div>

          {/* Scientific Methodology Summary */}
          <div className="p-5 rounded-3xl border border-[#1b2c66] bg-[#071139] space-y-3">
            <h3 className="text-xs font-bold uppercase text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-[#a8d887]" />
              <span>Metodología de Campo No-Invasiva</span>
            </h3>
            {!isPac ? (
            <ul className="text-xs text-[#9ba5bc] font-sans space-y-2.5">
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#a3d1fe] mt-1.5 flex-shrink-0" />
                <span>
                  <strong className="text-white">Sesiones breves de observación:</strong> registro UTC, GNSS con precisión, foto/video y notas desde ubicaciones permitidas, sin alterar la operación de huéspedes.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#a8d887] mt-1.5 flex-shrink-0" />
                <span>
                  <strong className="text-white">Contexto AIS licenciado/abierto:</strong> sin antena propia ni conexión a sistemas del buque.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#64b5ff] mt-1.5 flex-shrink-0" />
                <span>
                  <strong className="text-white">Contexto satelital Sentinel-1/2/3:</strong> escenas asociadas al periodo de observación; si no hay escena compatible se registra «sin coincidencia».
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#fe972f] mt-1.5 flex-shrink-0" />
                <span>
                  <strong className="text-white">Preservación del desacuerdo:</strong> acuerdo, acuerdo parcial, desacuerdo, vacío de datos o evidencia insuficiente se documentan como resultado.
                </span>
              </li>
            </ul>
            ) : (
            <ul className="text-xs text-[#9ba5bc] font-sans space-y-2.5">
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#a3d1fe] mt-1.5 flex-shrink-0" />
                <span>
                  <strong className="text-white">Observación Óptica de Cubierta:</strong> Turnos de 30-60 min durante navegación en canales estrechos con binoculares náuticos de retícula.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#a8d887] mt-1.5 flex-shrink-0" />
                <span>
                  <strong className="text-white">Auditoría AIS en Tiempo Real:</strong> Receptor VHF pasivo en laboratorio para capturar paquetes NMEA de buques circundantes sin alterar el puente.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#64b5ff] mt-1.5 flex-shrink-0" />
                <span>
                  <strong className="text-white">Cruce de Pasadas Sentinel-1:</strong> Verificación de coordenadas de buque contra escenas de radar SAR de apertura sintética con latencia de horas.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-[#fe972f] mt-1.5 flex-shrink-0" />
                <span>
                  <strong className="text-white">Preservación del Conflicto:</strong> Si el satélite detecta y el AIS no emite, o viceversa, se documenta como señal científica (discrepancia).
                </span>
              </li>
            </ul>
            )}
          </div>
        </div>

        {/* COLUMN B: INTERACTIVE WAP CORRIDOR & SPATIAL DENSITY (5 Cols) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="p-5 rounded-3xl border border-[#1b2c66] bg-[#071139] space-y-4 flex flex-col h-full">
            <div className="flex items-center justify-between border-b border-[#132154] pb-3">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <MapPin className="w-4 h-4 text-[#a3d1fe]" />
                <span>Corredor de la Península Antártica Occidental</span>
              </div>
              <Link
                to="/map"
                className="text-[11px] text-[#a3d1fe] hover:underline flex items-center gap-1"
              >
                <span>Abrir en Live Lens</span>
                <ExternalLink className="w-3 h-3" />
              </Link>
            </div>

            {/* SVG Corridor Canvas Representation */}
            <div className="relative w-full aspect-[4/3] bg-[#030627] rounded-2xl border border-[#132053] p-4 flex flex-col justify-between overflow-hidden">
              <div className="absolute inset-0 opacity-15 pointer-events-none">
                <svg className="w-full h-full" xmlns="http://www.w3.org/2000/svg">
                  <defs>
                    <pattern id="grid-overview" width="40" height="40" patternUnits="userSpaceOnUse">
                      <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#a3d1fe" strokeWidth="0.5" />
                    </pattern>
                  </defs>
                  <rect width="100%" height="100%" fill="url(#grid-overview)" />
                </svg>
              </div>

              {/* Peninsula Coastline Schematic Vector */}
              <svg className="absolute inset-0 w-full h-full pointer-events-none" viewBox="0 0 400 300">
                <path
                  d="M 320 20 Q 280 80 230 130 T 170 190 T 120 250 L 90 290"
                  fill="none"
                  stroke="#6fb3f3"
                  strokeWidth="2.5"
                  strokeDasharray="4 2"
                  opacity="0.8"
                />
                <path
                  d="M 335 15 Q 295 75 245 125 T 185 185 T 135 245 L 105 285"
                  fill="none"
                  stroke="#a3d1fe"
                  strokeWidth="12"
                  opacity="0.12"
                />
                <circle cx="310" cy="45" r="5" fill="#fe972f" />
                <circle cx="240" cy="120" r="6" fill="#a3d1fe" />
                <circle cx="210" cy="150" r="6" fill="#a8d887" />
                <circle cx="140" cy="230" r="5" fill="#64b5ff" />
              </svg>

              <div className="relative z-10 flex items-center justify-between text-[10px] text-[#9ba5bc]">
                <span className="px-2 py-0.5 rounded bg-[#09143e] border border-[#1b2c66]">
                  62°S · Islas Shetland del Sur
                </span>
                <span className="px-2 py-0.5 rounded bg-[#09143e] border border-[#1b2c66] text-[#a8d887]">
                  {isPac ? 'GPS Activo: -65.09°, -64.02°' : 'Sin posición: propuesta'}
                </span>
              </div>

              {!isPac && (
                <p className="relative z-10 text-[11px] text-[#9ba5bc] font-sans pt-2">
                  Área de estudio: Western Antarctic Peninsula. Sin estaciones fijas: los sitios dependen del itinerario NG-LEX, que aún no está seleccionado. El esquema es ilustrativo.
                </p>
              )}
              {/* Interactive Node Selector Pills */}
              <div className="relative z-10 grid grid-cols-2 gap-2 pt-2">
                {NODES.map((node) => (
                  <button
                    key={node.id}
                    onClick={() => setSelectedNode(node.id)}
                    className={`p-2 rounded-xl text-left transition-all border text-xs ${
                      selectedNode === node.id
                        ? 'bg-[#101d4e] border-[#a3d1fe] text-white shadow-lg'
                        : 'bg-[#071038]/80 border-[#17255b] text-[#9ba5bc] hover:text-white'
                    }`}
                  >
                    <div className="font-bold truncate">{node.name}</div>
                    <div className="text-[10px] flex items-center justify-between mt-0.5 text-[#7d869c]">
                      <span>{node.density}</span>
                      <span className="text-[#a3d1fe] font-bold">{node.vessels} buques</span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="relative z-10 flex items-center justify-between text-[10px] text-[#9ba5bc] pt-1">
                <span>68°S · Bahía Margarita</span>
                <span>Proyección Estereográfica Polar WGS84</span>
              </div>
            </div>

            {/* Quick Metrics Footer */}
            <div className="grid grid-cols-3 gap-2 pt-1 text-center text-xs">
              <div className="p-2.5 rounded-xl bg-[#0c1743] border border-[#1b2c66]">
                <span className="text-[10px] text-[#9ba5bc] block">Coincidencias</span>
                <span className="text-base font-bold text-[#a3d1fe]">{matchedCount}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0c1743] border border-[#1b2c66]">
                <span className="text-[10px] text-[#9ba5bc] block">Discrepancias</span>
                <span className="text-base font-bold text-[#fe972f]">{conflictCount}</span>
              </div>
              <div className="p-2.5 rounded-xl bg-[#0c1743] border border-[#1b2c66]">
                <span className="text-[10px] text-[#9ba5bc] block">Vacíos Datos</span>
                <span className="text-base font-bold text-[#64b5ff]">{dataGapCount}</span>
              </div>
            </div>
          </div>
        </div>

        {/* COLUMN C: PROPOSAL STATUS, EQUIPMENT & READINESS (3 Cols) */}
        <div className="lg:col-span-3 space-y-6">
          {/* Status Box */}
          <div className="p-5 rounded-3xl border border-[#1b2c66] bg-[#071139] space-y-3">
            <div className="flex items-center justify-between">
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded border ${
                  isPac
                    ? 'bg-[#a3d1fe]/20 text-[#a3d1fe] border-[#a3d1fe]/40'
                    : 'bg-[#fe972f]/20 text-[#fe972f] border-[#fe972f]/40'
                }`}
              >
                {isPac ? 'ESTADO: PLANNING' : 'PROPOSAL / DRAFT'}
              </span>
              <span className="text-xs text-[#9ba5bc]">{expedition.season || '2026–2027'}</span>
            </div>
            <div className="text-xs text-[#cdd3e2] font-sans">
              <p className="font-bold text-white mb-1">{expedition.program}</p>
              {expedition.proposalReference && (
                <p className="text-[11px] text-[#9ba5bc] leading-relaxed">
                  Referencia: <code className="text-[#a3d1fe]">{expedition.proposalReference}</code>
                </p>
              )}
              {expedition.shipPlatform && (
                <p className="text-[11px] text-[#a8d887] mt-1">
                  Plataforma: <strong className="text-white">{expedition.shipPlatform}</strong>
                </p>
              )}
              <p className="text-[10px] text-[#fe972f] mt-2 italic border-t border-[#142255] pt-2">
                {expedition.disclaimer}
              </p>
            </div>
          </div>

          {/* Equipment Profile Checklist */}
          <div className="p-5 rounded-3xl border border-[#1b2c66] bg-[#071139] space-y-3">
            <h3 className="text-xs font-bold uppercase text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-[#64b5ff]" />
              <span>{isPac ? 'Equipamiento Ligero Requerido' : 'Equipamiento propuesto'}</span>
            </h3>
            <ul className="text-[11px] text-[#9ba5bc] font-sans space-y-2">
              {expedition.equipmentProfile.map((item, idx) => (
                <li key={idx} className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#a8d887] mt-0.5 flex-shrink-0" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          {/* Offline Readiness & Edge Sync */}
          <div className="p-5 rounded-3xl border border-[#1b2c66] bg-[#071139] space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase text-white flex items-center gap-1.5">
                <Radio className="w-4 h-4 text-[#a8d887]" />
                <span>Nodo Buque Edge</span>
              </h3>
              <span className={`w-2 h-2 rounded-full ${isPac ? 'bg-[#a8d887] animate-ping' : 'bg-[#9ba5bc]'}`} />
            </div>

            <div className="p-3 rounded-xl bg-[#03092b] border border-[#132053] text-[11px] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-[#9ba5bc]">IP Local:</span>
                <span className="text-[#a3d1fe] font-bold">{INITIAL_SYNC_STATE.shipEdgeIp || 'sin configurar'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9ba5bc]">Registros Locales:</span>
                <span className="text-white font-bold">{INITIAL_SYNC_STATE.localRecordsCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[#9ba5bc]">Cola de Sinc:</span>
                <span className="text-[#fe972f] font-bold">{INITIAL_SYNC_STATE.queuedCount} eventos</span>
              </div>
            </div>

            <Link
              to={`/expeditions/${expedition.expeditionId}/sync`}
              className="w-full py-2 rounded-xl bg-[#0c1845] border border-[#243671] text-[#a3d1fe] hover:text-white text-xs flex items-center justify-center gap-1.5 transition-colors"
            >
              <span>Administrar Sincronización</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* 3. BOTTOM WORKFLOW PIPELINE: AIS + SENTINEL + FIELD -> MATCH -> REVIEW -> OUTPUT */}
      <div className="p-6 rounded-3xl border border-[#1b2c66] bg-[#071139] space-y-4">
        <h3 className="text-xs font-bold uppercase tracking-wider text-[#9ba5bc] flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#a3d1fe]" />
          <span>Canal de Datos Científico Multifuente</span>
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 relative">
          <div className="p-4 rounded-2xl bg-[#050c30] border border-[#132053] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#a3d1fe] font-bold">01. CAPTURA</span>
              <span className="text-[10px] text-[#9ba5bc]">3 Canales</span>
            </div>
            <p className="text-xs text-white font-bold">AIS + Sentinel + Campo</p>
            <p className="text-[11px] text-[#9ba5bc] font-sans">
              {isPac ? 'Recepción NMEA local, pasadas de radar SAR Sentinel-1 y notas ópticas con Android Field Node.' : 'Registros AIS licenciados/abiertos, escenas Sentinel y observaciones de campo capturadas en el iPhone dedicado.'}
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#050c30] border border-[#132053] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#a8d887] font-bold">02. MATCHUP</span>
              <span className="text-[10px] text-[#9ba5bc]">Motor Espaciotemporal</span>
            </div>
            <p className="text-xs text-white font-bold">Correlación & Delta</p>
            <p className="text-[11px] text-[#9ba5bc] font-sans">
              Búsqueda de candidatos por tiempo y distancia según el protocolo. No se fuerzan coincidencias; se preservan las discrepancias.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#050c30] border border-[#132053] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#64b5ff] font-bold">03. REVISIÓN</span>
              <span className="text-[10px] text-[#9ba5bc]">Par Humano</span>
            </div>
            <p className="text-xs text-white font-bold">{isPac ? 'Cola Editorial SCAR' : 'Revisión científica humana'}</p>
            <p className="text-[11px] text-[#9ba5bc] font-sans">
              Validación cualificada sin automatismos de un solo clic. Registro de incertidumbre y procedencia.
            </p>
          </div>

          <div className="p-4 rounded-2xl bg-[#050c30] border border-[#132053] space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#fe972f] font-bold">04. RESULTADOS</span>
              <span className="text-[10px] text-[#9ba5bc]">Open Science</span>
            </div>
            <p className="text-xs text-white font-bold">KDE & Prioridades</p>
            <p className="text-[11px] text-[#9ba5bc] font-sans">
              {isPac ? 'Exportación en Parquet, GeoPackage y replay temporal del crucero para la toma de decisiones ambientales.' : 'Mapas de actividad y cobertura, tabla de coincidencias/desacuerdos/vacíos, protocolo reproducible y registro de incertidumbre.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
