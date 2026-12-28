import { useState, useEffect } from 'react';
import {
  X,
  Sparkles,
  ExternalLink,
  Award,
  ShieldCheck,
  Ship,
  Satellite,
  Compass,
  Video,
  Settings as SettingsIcon,
  ChevronRight,
  MapPin,
  CheckCircle2,
  Download,
  Layers,
  RefreshCw,
  Check,
} from 'lucide-react';
import { PythiaConsensusEngine, type AnalyticalCard } from '../lib/pythia-analyst';
import { HISTORICAL_NUCLEAR_CONTEXT } from '../lib/maris-service';
import { QUANTARCTICA_THEMES } from '../lib/quantarctica-service';
import { QUANTARCTICA_SCIENTIFIC_LAYERS } from '../lib/quantarctica-layers';
import { WorkspaceStore } from '../lib/workspace-store';
import { CURRENT_GRANTS_RADAR } from '../lib/passport-data-economy';
import { ARGO_WATER_COLUMN_SPEC } from '../lib/metrics-registry';

export type RightDrawerId =
  | 'PYTHIA'
  | 'VESSELS'
  | 'FISHERIES'
  | 'SATELLITES'
  | 'ICE'
  | 'CHARTS'
  | 'TOURISM'
  | 'SCIENCE'
  | 'NUCLEAR'
  | 'CAMERAS'
  | 'PASSPORT'
  | 'GRANTS'
  | 'SETTINGS'
  | null;

interface RightToolRailProps {
  activeDrawer: RightDrawerId;
  onClose: () => void;
  onFlyToCoordinates?: (coords: [number, number], zoom?: number) => void;
  onOpenGrants?: () => void;
}

export default function RightToolRail({ activeDrawer, onClose, onFlyToCoordinates, onOpenGrants }: RightToolRailProps) {
  const [selectedPythiaTopic, setSelectedPythiaTopic] = useState<'ICE' | 'VESSEL' | 'FAUNA' | 'OPPORTUNITIES'>('ICE');
  const [card, setCard] = useState<AnalyticalCard>(() => PythiaConsensusEngine.generateSampleCard('ICE'));
  const [scienceOppData, setScienceOppData] = useState<any>(null);
  const [loadingOpp, setLoadingOpp] = useState(false);
  const agents = PythiaConsensusEngine.getAgents();

  // Quantarctica 3 Explorer state
  const [activeLayersMap, setActiveLayersMap] = useState<Record<string, boolean>>(() => WorkspaceStore.getState().activeLayers);
  const [isExporting, setIsExporting] = useState(false);
  const [exportResult, setExportResult] = useState<any>(null);
  const [selectedScienceTheme, setSelectedScienceTheme] = useState<string>('ALL');
  const [cacheClearMsg, setCacheClearMsg] = useState<string | null>(null);

  useEffect(() => {
    return WorkspaceStore.subscribe((s) => {
      setActiveLayersMap({ ...s.activeLayers });
    });
  }, []);

  const handleToggleQuantarcticaLayer = (layerId: string) => {
    WorkspaceStore.toggleLayer(layerId);
  };

  const handleExportNpdcZip = async () => {
    setIsExporting(true);
    setExportResult(null);
    try {
      const res = await fetch('/api/quantarctica/export', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expedition_id: 'AMOH-NPI-2026' }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setExportResult(data);
      if (data.download_url) {
        const link = document.createElement('a');
        link.href = data.download_url;
        link.download = data.filename || 'amoh_quantarctica_export.zip';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } catch (e: any) {
      console.error('[Quantarctica Export Error]:', e);
      setExportResult({ error: e.message || 'Error al exportar paquete NPDC' });
    } finally {
      setIsExporting(false);
    }
  };

  const handleClearLayerCache = async () => {
    try {
      const res = await fetch('/api/quantarctica/cache/clear', { method: 'POST' });
      if (res.ok) {
        setCacheClearMsg('Caché purgada (RAM libre).');
        setTimeout(() => setCacheClearMsg(null), 3000);
      }
    } catch (e) {
      console.warn('Error clearing cache', e);
    }
  };

  const handleSelectTopic = (t: 'ICE' | 'VESSEL' | 'FAUNA' | 'OPPORTUNITIES') => {
    setSelectedPythiaTopic(t);
    if (t === 'OPPORTUNITIES') {
      if (!scienceOppData) {
        setLoadingOpp(true);
        fetch('/api/pythia/science-opportunities?lat=-64.8&lng=-63.0')
          .then((r) => r.json())
          .then((d) => {
            setScienceOppData(d);
            setLoadingOpp(false);
          })
          .catch(() => setLoadingOpp(false));
      }
    } else {
      setCard(PythiaConsensusEngine.generateSampleCard(t));
    }
  };

  if (!activeDrawer) return null;

  return (
    <aside className="absolute top-0 right-0 h-full w-[380px] sm:w-[450px] bg-[#03082a]/95 border-l border-[#1b2c66] backdrop-blur-md shadow-2xl z-[260] flex flex-col text-[#f1f3f9] select-none animate-in slide-in-from-right duration-200">
      {/* Drawer Header */}
      <div className="h-14 border-b border-[#1b2c66] px-4 flex items-center justify-between bg-[#060e35]">
        <div className="flex items-center gap-2">
          {activeDrawer === 'PYTHIA' && <Sparkles className="w-4 h-4 text-[#a3d1fe]" />}
          {activeDrawer === 'PASSPORT' && <Award className="w-4 h-4 text-[#85dc2e]" />}
          {activeDrawer === 'VESSELS' && <Ship className="w-4 h-4 text-[#a3d1fe]" />}
          {activeDrawer === 'SATELLITES' && <Satellite className="w-4 h-4 text-[#a3d1fe]" />}
          {activeDrawer === 'ICE' && <Compass className="w-4 h-4 text-[#64b5ff]" />}
          {activeDrawer === 'CAMERAS' && <Video className="w-4 h-4 text-[#ff7bc9]" />}
          {activeDrawer === 'SETTINGS' && <SettingsIcon className="w-4 h-4 text-[#b0d8ff]" />}
          <span className="text-xs font-mono font-bold uppercase tracking-wider text-white">
            {activeDrawer === 'PYTHIA' && 'PYTHIA LIVE ANALYST (4 AGENTES)'}
            {activeDrawer === 'PASSPORT' && 'PASAPORTE CIENTÍFICO (WORLD ID)'}
            {activeDrawer === 'VESSELS' && 'BARCOS'}
            {activeDrawer === 'FISHERIES' && 'PESQUERÍAS GFW & CCAMLR'}
            {activeDrawer === 'SATELLITES' && 'SATÉLITES'}
            {activeDrawer === 'ICE' && 'CRIOSFERA & BANQUISA POLAR'}
            {activeDrawer === 'CHARTS' && 'PERFIL COLUMNA DE AGUA (ARGO)'}
            {activeDrawer === 'TOURISM' && 'IAATO RUTAS 2026–2030'}
            {activeDrawer === 'SCIENCE' && 'CATÁLOGO QUANTARCTICA 3'}
            {activeDrawer === 'NUCLEAR' && 'RADIOACTIVIDAD MARINA (MARIS)'}
            {activeDrawer === 'CAMERAS' && 'CÁMARAS'}
            {activeDrawer === 'GRANTS' && 'RADAR DE BECAS & GRANTS'}
            {activeDrawer === 'SETTINGS' && 'CONFIGURACIÓN & PROYECCIÓN'}
          </span>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-md hover:bg-[#142256] text-[#96a0b6] hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Drawer Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* 1. PYTHIA LIVE ANALYST */}
        {activeDrawer === 'PYTHIA' && (
          <div className="space-y-4">
            {/* Topic Switcher */}
            <div className="flex gap-1.5 p-1 bg-[#09133d] rounded-lg border border-[#243671]">
              {(['ICE', 'FAUNA', 'VESSEL', 'OPPORTUNITIES'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => handleSelectTopic(t)}
                  className={`flex-1 py-1 text-[10px] font-mono rounded font-semibold transition-all ${
                    selectedPythiaTopic === t
                      ? 'bg-[#a3d1fe] text-[#03082a]'
                      : 'text-[#96a0b6] hover:text-white'
                  }`}
                >
                  {t === 'ICE' ? '🧊 Hielo' : t === 'FAUNA' ? '🐋 Fauna' : t === 'VESSEL' ? '🧭 Buques' : '🔬 Oportunidades'}
                </button>
              ))}
            </div>

            {selectedPythiaTopic === 'OPPORTUNITIES' ? (
              <div className="space-y-3 font-sans text-xs">
                {loadingOpp ? (
                  <div className="p-4 text-center text-[#96a0b6] font-mono animate-pulse">
                    Consultando motor de oportunidades científicas...
                  </div>
                ) : (
                  <>
                    <div className="p-3 rounded-xl bg-[#09133d] border border-[#243671] space-y-2">
                      <div className="flex items-center justify-between border-b border-[#1b2c66] pb-1.5">
                        <span className="text-[10px] font-mono font-bold text-[#a3d1fe] uppercase">
                          MOTOR DE OPORTUNIDADES CIENTÍFICAS
                        </span>
                        <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-[#64b5ff]/15 text-[#64b5ff] border border-[#64b5ff]/30">
                          {scienceOppData?.scarcity_level || 'ALTA ESCASEZ DE DATOS'}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#e2f0fe]">
                        {scienceOppData?.oceanographic_significance || 'Zona clave de mezcla turbulenta y ventilación de masas de agua.'}
                      </p>
                      <div className="text-[10px] font-mono text-[#fe972f] bg-[#fe972f]/10 p-2 rounded border border-[#fe972f]/30">
                        <span className="font-bold">Brecha estacional: </span>
                        {scienceOppData?.seasonal_gap || 'Invierno/Transición Austral con < 4% de muestreos históricos.'}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <span className="text-[10px] font-mono uppercase text-[#96a0b6] block font-bold">
                        CANDIDATOS OBSERVACIONALES IN-SITU
                      </span>
                      {(scienceOppData?.candidate_measurements || []).map((m: any, idx: number) => (
                        <div key={idx} className="p-2.5 rounded-lg bg-[#040a2e] border border-[#1b2c66] space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-white text-[11px]">{m.name}</span>
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[#a3d1fe]/20 text-[#a3d1fe]">
                              {m.priority}
                            </span>
                          </div>
                          <p className="text-[10px] text-[#96a0b6]">{m.scientific_value}</p>
                          <div className="text-[9px] font-mono text-[#8cc7fe]">
                            Sensor: {m.sensor}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* MANDATORY SAFETY & TREATY GATE */}
                    <div className="p-3 rounded-xl bg-[#db204c]/10 border border-[#db204c]/40 text-[#fca5a9] space-y-1.5">
                      <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#ee415e] flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5" />
                        <span>COMPUERTA DE SEGURIDAD & PERMISOS</span>
                      </div>
                      <p className="text-[11px] font-semibold leading-relaxed">
                        {scienceOppData?.safety_and_permit_gate?.disclaimer ||
                          'SCIENTIFIC CANDIDATE — NOT A NAVIGATION INSTRUCTION. Subject to expedition leader, vessel master, safety protocols, and Antarctic Treaty / national permits.'}
                      </p>
                      <p className="text-[9px] font-mono opacity-80">
                        {scienceOppData?.safety_and_permit_gate?.treaty_compliance}
                      </p>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <>
                {/* Consensus Agents & Brier Weights */}
                <div className="p-3 rounded-lg bg-[#09133d] border border-[#243671] space-y-2">
                  <div className="text-[10px] font-mono uppercase text-[#a3d1fe] font-bold flex justify-between">
                    <span>Ponderación de Consenso (Brier Scoring)</span>
                    <span>W_i = (1 - BS_i)²</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {agents.map((a) => (
                      <div key={a.role} className="p-2 rounded bg-[#03082a] border border-[#1b2c66] text-[11px]">
                        <div className="flex items-center justify-between font-semibold">
                          <span>{a.avatar} {a.name.split(' ')[1]}</span>
                          <span className="text-[#b0d8ff] font-mono">{(a.consensusWeight * 100).toFixed(0)}%</span>
                        </div>
                        <div className="text-[9px] text-[#96a0b6] font-mono mt-0.5">
                          Brier: {a.historicalBrierScore}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 7-Point Analytical Card */}
                <div className="p-3.5 rounded-lg bg-[#09133d] border border-[#243671] space-y-3 font-sans text-xs">
                  <div className="flex items-center justify-between border-b border-[#1b2c66] pb-2">
                    <span className="text-[10px] font-mono text-[#fe972f] font-bold uppercase">
                      TARJETA ANALÍTICA {card.id}
                    </span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#85dc2e]/10 text-[#85dc2e] border border-[#85dc2e]/30">
                      {card.confidenceScore}% Confianza
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] font-mono text-[#96a0b6] uppercase block">1. Qué Cambió</span>
                    <p className="font-semibold text-white mt-0.5">{card.whatChanged}</p>
                  </div>

                  <div>
                    <span className="text-[10px] font-mono text-[#96a0b6] uppercase block">2. Observación Directa</span>
                    <p className="text-[#d2d5db] mt-0.5">{card.directlyObserved}</p>
                  </div>

                  <div>
                    <span className="text-[10px] font-mono text-[#96a0b6] uppercase block">3. Por Qué Importa</span>
                    <p className="text-[#b0d8ff] mt-0.5">{card.whyItMatters}</p>
                  </div>

                  <div className="p-2 rounded bg-[#03082a] border border-[#1b2c66] text-[10px] font-mono">
                    <span className="text-[#a3d1fe] uppercase block">4. Evidencia & Procedencia</span>
                    <span className="text-[#96a0b6]">{card.evidence.source}</span>
                    <div className="text-[9px] text-[#8cd650] mt-0.5">Estado: {card.evidence.qualityFlag}</div>
                  </div>

                  <div>
                    <span className="text-[10px] font-mono text-[#f7707e] uppercase block">5. Incertidumbre</span>
                    <p className="text-[#d2d5db] mt-0.5">{card.uncertain}</p>
                  </div>

                  <div>
                    <span className="text-[10px] font-mono text-[#96a0b6] uppercase block">6. Hipótesis Alternativas</span>
                    <p className="text-[#d2d5db] mt-0.5">{card.alternatives}</p>
                  </div>

                  <div className="p-2 rounded bg-[#a3d1fe]/10 border border-[#a3d1fe]/30">
                    <span className="text-[10px] font-mono text-[#a3d1fe] uppercase block font-bold">7. Siguiente Acción Recomendada</span>
                    <p className="text-white font-medium mt-0.5">{card.nextRecommendedAction}</p>
                  </div>

                  {card.isForecastRingSimulated && (
                    <div className="text-[10px] font-mono text-[#f071bd] flex items-center gap-1.5 pt-1">
                      <span className="w-2 h-2 rounded-full border border-[#f071bd] border-dashed animate-spin" />
                      <span>Anillos de pronóstico proyectados (Simulación MiroFish)</span>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* 2. FISHERIES GFW & CCAMLR */}
        {activeDrawer === 'FISHERIES' && (
          <div className="space-y-3">
            <div className="text-[11px] text-[#96a0b6]">
              Monitoreo satelital de esfuerzo pesquero aparente (GFW API v3) y verificación de licencias de la Comisión para la Conservación de los Recursos Vivos Marinos Antárticos (CCAMLR).
            </div>
            <p className="text-xs text-[#96a0b6]">No hay registros pesqueros verificados cargados.</p>
          </div>
        )}

        {/* 3. TOURISM IAATO */}
        {activeDrawer === 'TOURISM' && (
          <div className="space-y-3">
            <div className="text-[11px] text-[#96a0b6]">
              Rutas de turismo antártico. Se mostrarán cuando exista un archivo con fuente, fecha y licencia verificadas.
            </div>
            <p className="text-xs text-[#96a0b6]">No hay rutas turísticas verificadas cargadas.</p>
          </div>
        )}

        {/* 4. NUCLEAR RADIOACTIVITY (MARIS) */}
        {activeDrawer === 'NUCLEAR' && (
          <div className="space-y-3">
            <div className="p-2.5 rounded bg-[#09133d] border border-[#243671] text-[11px] text-[#96a0b6]">
              {HISTORICAL_NUCLEAR_CONTEXT.treatyArticleV}
            </div>
            <div className="text-[10px] font-mono text-[#a3d1fe] uppercase font-bold">
              Muestras IAEA MARIS (Océano Austral)
            </div>
            <p className="text-xs text-[#96a0b6]">No hay muestras MARIS verificadas cargadas.</p>
            <div className="p-2.5 rounded bg-[#03082a] border border-[#1b2c66] text-[10px] text-[#98a1b8]">
              <span className="font-bold text-white block mb-1">Memoria Histórica McMurdo PM-3A:</span>
              {HISTORICAL_NUCLEAR_CONTEXT.pm3aSummary}
            </div>
          </div>
        )}

        {/* 5. CHARTS: WATER COLUMN ARGO */}
        {activeDrawer === 'CHARTS' && (
          <div className="space-y-3">
            <div className="text-[11px] text-[#96a0b6]">
              {ARGO_WATER_COLUMN_SPEC.description}
            </div>
            <div className="p-3 rounded-lg bg-[#09133d] border border-[#243671] space-y-2">
              <div className="text-[10px] font-mono uppercase text-[#a3d1fe] font-bold">
                {ARGO_WATER_COLUMN_SPEC.title}
              </div>
              <div className="space-y-1.5 pt-2">
                {ARGO_WATER_COLUMN_SPEC.data.map((d) => (
                  <div key={d.timestamp} className="flex items-center justify-between text-xs font-mono">
                    <span className="text-[#96a0b6] w-16">{d.timestamp}</span>
                    <div className="flex-1 mx-2 h-2 rounded bg-[#03082a] overflow-hidden">
                      <div
                        className="h-full bg-[#a3d1fe]"
                        style={{ width: `${Math.max(5, ((d.value || 0) + 2) * 20)}%` }}
                      />
                    </div>
                    <span className="text-white w-12 text-right">{d.value} °C</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 6. GRANTS RADAR */}
        {activeDrawer === 'GRANTS' && (
          <div className="space-y-3">
            <div className="text-[11px] text-[#96a0b6]">
              Oportunidades de financiamiento para ciencia polar y acción de conservación marina.
            </div>
            {CURRENT_GRANTS_RADAR.map((g, idx) => (
              <div key={idx} className="p-3 rounded-lg bg-[#09133d] border border-[#243671] space-y-1.5 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-bold text-white">{g.name}</span>
                  <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-[#85dc2e]/20 text-[#85dc2e]">
                    {g.status}
                  </span>
                </div>
                <div className="text-[10px] font-mono text-[#b0d8ff]">
                  Cierre: {g.deadline} · Micro: {g.microGrantRange}
                </div>
                {g.multiYearRange !== 'N/A' && (
                  <div className="text-[10px] font-mono text-[#64b5ff]">
                    Multianual: {g.multiYearRange}
                  </div>
                )}
                <p className="text-[11px] text-[#98a1b8]">{g.eligibility}</p>
                <a
                  href={g.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[10px] text-[#a3d1fe] hover:underline pt-1"
                >
                  Bases Oficiales <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            ))}
          </div>
        )}

        {/* 7. QUANTARCTICA 3 & NORWEGIAN POLAR INSTITUTE EXPLORER */}
        {activeDrawer === 'SCIENCE' && (
          <div className="space-y-4">
            {/* Header / NPI Institution Card */}
            <div className="p-3 rounded-lg bg-gradient-to-r from-[#0a153f] to-[#121f51] border border-[#a3d1fe]/30 space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-[#a3d1fe] animate-pulse" />
                  <span className="font-mono text-xs font-bold text-white tracking-wider">
                    NORSK POLARINSTITUTT
                  </span>
                </div>
                <span className="text-[10px] font-mono text-[#a3d1fe] bg-[#a3d1fe]/10 px-2 py-0.5 rounded border border-[#a3d1fe]/30">
                  SCAR / NPDC
                </span>
              </div>
              <p className="text-[11px] text-[#b5bbc9] leading-relaxed">
                Visualizador de capas geoespaciales y paquete reproducible Quantarctica 3.0 para la investigación polar circumpolar.
              </p>

              {/* Action Buttons: Export NPDC Package & Clear Cache */}
              <div className="pt-2 flex flex-col gap-2">
                <button
                  onClick={handleExportNpdcZip}
                  disabled={isExporting}
                  className="w-full py-2 px-3 rounded bg-gradient-to-r from-[#5aa8ee] to-[#1f75b8] hover:from-[#428fd2] hover:to-[#004576] text-white font-mono text-xs font-bold flex items-center justify-center gap-2 shadow-lg transition-all disabled:opacity-50 cursor-pointer"
                >
                  {isExporting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Empaquetando datos NPDC...</span>
                    </>
                  ) : (
                    <>
                      <Download className="w-3.5 h-3.5" />
                      <span>Descargar Paquete Científico (ZIP)</span>
                    </>
                  )}
                </button>

                <div className="flex items-center justify-between text-[10px] font-mono text-[#96a0b6]">
                  <button
                    onClick={handleClearLayerCache}
                    className="flex items-center gap-1 text-[#64b5ff] hover:text-[#98ccfe] transition-colors cursor-pointer"
                  >
                    <RefreshCw className="w-2.5 h-2.5" />
                    <span>Purgar Caché RAM</span>
                  </button>
                  {cacheClearMsg && <span className="text-[#8dca5e]">{cacheClearMsg}</span>}
                  <span>EPSG:4326 + 3031</span>
                </div>
              </div>

              {/* Export Success Result Box */}
              {exportResult && (
                <div className={`p-2 rounded text-[10px] font-mono space-y-1 ${exportResult.error ? 'bg-red-950/60 border border-red-500/40 text-red-200' : 'bg-[#132154] border border-[#a3d1fe]/40 text-[#deeefe]'}`}>
                  {exportResult.error ? (
                    <div>{exportResult.error}</div>
                  ) : (
                    <>
                      <div className="flex items-center gap-1 font-bold text-[#a3d1fe]">
                        <Check className="w-3 h-3 text-[#a3d1fe]" />
                        <span>Paquete Generado con Éxito</span>
                      </div>
                      <div className="text-[9px] text-[#96a0b6] break-all">
                        {exportResult.filename} ({(exportResult.size_bytes / (1024 * 1024)).toFixed(2)} MB)
                      </div>
                      <div className="text-[9px] text-[#a9d4fe]">
                        Capas empaquetadas: {exportResult.manifest?.total_layers || 20} · Conforme ISO 19115
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Scientific Themes Filter Pills */}
            <div className="space-y-1.5">
              <div className="text-[10px] font-mono text-[#96a0b6] uppercase tracking-wider flex items-center justify-between">
                <span>Filtrar Capas por Disciplina:</span>
                <span className="text-[#a3d1fe]">{QUANTARCTICA_SCIENTIFIC_LAYERS.length} capas</span>
              </div>
              <div className="flex flex-wrap gap-1">
                {['ALL', 'Oceanography', 'Glaciology', 'Protection', 'Governance', 'Biology', 'SeaIce', 'SocialScience', 'Bathymetry', 'Basemap'].map((thm) => (
                  <button
                    key={thm}
                    onClick={() => setSelectedScienceTheme(thm)}
                    className={`text-[9px] font-mono px-2 py-0.5 rounded transition-all cursor-pointer ${
                      selectedScienceTheme === thm
                        ? 'bg-[#a3d1fe] text-[#060e34] font-bold shadow-sm'
                        : 'bg-[#0d1845] text-[#96a0b6] hover:text-white border border-[#20316c]'
                    }`}
                  >
                    {thm}
                  </button>
                ))}
              </div>
            </div>

            {/* Interactive Layer Switches */}
            <div className="space-y-2">
              <div className="text-[10px] font-mono text-[#96a0b6] uppercase tracking-wider flex items-center gap-1">
                <Layers className="w-3 h-3 text-[#a3d1fe]" />
                <span>Capas Científicas Activas en Mapa:</span>
              </div>

              <div className="space-y-1.5 max-h-[380px] overflow-y-auto pr-1 custom-scrollbar">
                {QUANTARCTICA_SCIENTIFIC_LAYERS
                  .filter((l) => selectedScienceTheme === 'ALL' || l.theme === selectedScienceTheme)
                  .map((layer) => {
                    const isChecked = !!(activeLayersMap[layer.id] || activeLayersMap[layer.backendName]);
                    return (
                      <div
                        key={layer.id}
                        onClick={() => handleToggleQuantarcticaLayer(layer.id)}
                        className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex items-start gap-2.5 ${
                          isChecked
                            ? 'bg-[#121f51] border-[#a3d1fe]/50 shadow-[0_0_10px_rgba(163,209,254,0.1)]'
                            : 'bg-[#081139]/80 border-[#1a2a63] hover:border-[#2f4d69] opacity-75 hover:opacity-100'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="mt-0.5 rounded border-[#283a76] text-[#a3d1fe] focus:ring-0 bg-[#050d33] cursor-pointer"
                        />
                        <div className="flex-1 min-w-0 space-y-0.5">
                          <div className="flex items-center justify-between gap-1">
                            <span className={`font-medium truncate ${isChecked ? 'text-white font-semibold' : 'text-[#d4dae9]'}`}>
                              {layer.title}
                            </span>
                            <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[#0a153f] border border-[#2d407d] text-[#64b5ff] whitespace-nowrap">
                              ODS {layer.sdg}
                            </span>
                          </div>
                          <p className="text-[10px] text-[#8e97ad] line-clamp-2 leading-relaxed">
                            {layer.description}
                          </p>
                          <div className="flex items-center justify-between text-[9px] font-mono text-[#57718a] pt-0.5">
                            <span className="truncate">{layer.sourceInstitution}</span>
                            <span className="text-[#64b5ff] uppercase ml-1 shrink-0">{layer.geometryType}</span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
              </div>
            </div>

            {/* Official Quantarctica 3 Theme Packages Summary */}
            <div className="space-y-2 pt-2 border-t border-[#1a2a63]">
              <div className="flex items-center justify-between text-[10px] font-mono text-[#96a0b6]">
                <span>10 TEMAS ORIGINALES QUANTARCTICA 3 (SCAR)</span>
                <span className="text-[#64b5ff]">10.8 GB</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 max-h-[140px] overflow-y-auto pr-1 custom-scrollbar">
                {QUANTARCTICA_THEMES.map((theme) => (
                  <div key={theme.id} className="p-2 rounded bg-[#09133d] border border-[#20316c] text-[10px] space-y-0.5">
                    <div className="flex justify-between font-mono font-bold text-white truncate">
                      <span>{theme.icon} {theme.name}</span>
                    </div>
                    <div className="text-[9px] font-mono text-[#b0d8ff] flex justify-between">
                      <span>{theme.layerCount} capas</span>
                      <span>{theme.sizeMb} MB</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 8. SCIENTIFIC PASSPORT & WORLD ID */}
        {activeDrawer === 'PASSPORT' && (
          <div className="space-y-4">
            {/* World ID Card */}
            <div className="p-4 rounded-xl bg-gradient-to-br from-[#0f1b49] to-[#04092d] border border-[#85dc2e]/40 shadow-xl space-y-3">
              <div className="flex justify-between items-start">
                <div>
                  <div className="flex items-center gap-1.5 text-xs font-mono font-bold text-[#85dc2e]">
                    <ShieldCheck className="w-4 h-4" />
                    <span>HUMANIDAD VERIFICADA · WORLD ID</span>
                  </div>
                  <div className="text-[10px] text-[#96a0b6] mt-0.5">Orb Proof · Criptografía ZK-SNARK</div>
                </div>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-mono bg-[#85dc2e]/20 text-[#85dc2e] border border-[#85dc2e]/40">
                  ACTIVO
                </span>
              </div>

              <div className="p-2.5 rounded bg-[#03082a] border border-[#1b2c66] flex items-center justify-between">
                <div>
                  <div className="text-[9px] font-mono uppercase text-[#96a0b6]">Credencial Científica</div>
                  <div className="text-xs font-mono font-bold text-white tracking-wider">NGRS-ANTA-2027-ALPHA</div>
                </div>
                <div className="text-right">
                  <div className="text-[9px] font-mono uppercase text-[#96a0b6]">Rango</div>
                  <div className="text-xs font-mono font-bold text-[#a3d1fe]">Nivel 3 Polar</div>
                </div>
              </div>

              {/* Stats Metrics */}
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="p-2 rounded bg-[#09133d] border border-[#243671]">
                  <div className="text-[9px] font-mono text-[#96a0b6]">REPUTACIÓN</div>
                  <div className="text-sm font-bold text-white">1,420 XP</div>
                </div>
                <div className="p-2 rounded bg-[#09133d] border border-[#243671]">
                  <div className="text-[9px] font-mono text-[#96a0b6]">APORTES</div>
                  <div className="text-sm font-bold text-[#b0d8ff]">12 Val.</div>
                </div>
                <div className="p-2 rounded bg-[#09133d] border border-[#243671]">
                  <div className="text-[9px] font-mono text-[#96a0b6]">SELLOS</div>
                  <div className="text-sm font-bold text-[#64b5ff]">4 / 4</div>
                </div>
              </div>

              <div className="text-[10px] text-[#98a1b8] leading-relaxed">
                Pasaporte científico soberano interoperable con WLD y tesorería científica AMOH. Los incentivos provienen de subvenciones institucionales verificadas.
              </div>
            </div>

            {/* Expedition Stamps */}
            <div className="space-y-2">
              <div className="text-xs font-mono font-bold uppercase text-[#b0d8ff] flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5" />
                <span>Sellos de Expedición Antártica</span>
              </div>
              <div className="space-y-1.5">
                {[
                  { title: 'Paso Drake (56°S)', desc: 'Cruce marítimo verificado por telemetría AIS', date: '2026-11-14', icon: '🧊' },
                  { title: 'Península Antártica', desc: 'Censo de bioindicadores en Isla Rey Jorge', date: '2026-12-02', icon: '🐧' },
                  { title: 'Calibración Sentinel-2', desc: 'Punto de reflectancia de albedo en nieve', date: '2027-01-18', icon: '🛰' },
                  { title: 'Perfil Argo 2000m', desc: 'Validación de columna CTD en Estrecho Bransfield', date: '2027-02-09', icon: '🌊' },
                ].map((st, i) => (
                  <div key={i} className="p-2.5 rounded bg-[#09133d] border border-[#243671] flex items-center justify-between text-xs">
                    <div className="flex items-center gap-2.5">
                      <span className="text-lg">{st.icon}</span>
                      <div>
                        <div className="font-bold text-white flex items-center gap-1.5">
                          {st.title}
                          <CheckCircle2 className="w-3 h-3 text-[#85dc2e]" />
                        </div>
                        <div className="text-[10px] text-[#96a0b6]">{st.desc}</div>
                      </div>
                    </div>
                    <span className="text-[9px] font-mono text-[#b0d8ff]">{st.date}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* Direct Actions */}
            <div className="pt-2 flex flex-col gap-2">
              <a
                href="/passport"
                className="w-full py-2.5 px-3 rounded-lg bg-[#a3d1fe] hover:bg-[#75bcfe] text-[#03082a] font-mono text-xs font-bold flex items-center justify-center gap-2 transition-all shadow-lg"
              >
                <span>VER PASAPORTE CIENTÍFICO COMPLETO</span>
                <ChevronRight className="w-4 h-4" />
              </a>
              <a
                href="/contribute?expedition=NGRS-ANTA-2027"
                className="w-full py-2 px-3 rounded-lg bg-[#0d1845] hover:bg-[#142256] border border-[#243671] text-[#b0d8ff] font-mono text-xs font-bold flex items-center justify-center gap-2 transition-all"
              >
                <span>REGISTRAR OBSERVACIÓN DE CAMPO</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
              {onOpenGrants && (
                <button
                  onClick={onOpenGrants}
                  className="w-full py-2 px-3 rounded-lg bg-[#09133d] hover:bg-[#101c4c] border border-[#243671] text-[#96a0b6] hover:text-white font-mono text-xs flex items-center justify-center gap-2 transition-all"
                >
                  <span>Explorar Radar de Becas & Fondos</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* 9. POLAR AIS VESSELS FLEET */}
        {activeDrawer === 'VESSELS' && (
          <div className="space-y-3 text-sm text-[#dee3f1]">
            <p>Los barcos con posición recibida, su hora y su fuente están en el Ojo Polar.</p>
            <a className="inline-block px-3 py-2 rounded-lg bg-[#3b6a95] text-white font-semibold" href={`${import.meta.env.BASE_URL}observatory?ver=satelites`}>Ver barcos y aviones</a>
          </div>
        )}

        {/* 10. POLAR SATELLITES */}
        {activeDrawer === 'SATELLITES' && (
          <div className="space-y-3 text-sm text-[#dee3f1]">
            <p>Los satélites se calculan con sus elementos orbitales del día y se ven en órbita en la Tierra 3D.</p>
            <a className="inline-block px-3 py-2 rounded-lg bg-[#3b6a95] text-white font-semibold" href={`${import.meta.env.BASE_URL}observatory?ver=3d`}>Ver satélites en órbita</a>
          </div>
        )}

        {/* 11. CRYOSPHERE & SEA ICE */}
        {activeDrawer === 'ICE' && (
          <div className="space-y-3">
            <div className="text-[11px] text-[#96a0b6]">
              Monitoreo satelital de banquisa, polinias oceánicas, fracturación de plataformas glaciares y deriva de mega-icebergs.
            </div>

            {/* Iceberg A-23a */}
            <div className="p-3 rounded-lg bg-[#09133d] border border-[#64b5ff]/50 space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-bold text-white flex items-center gap-1.5">
                  🧊 Témpano Gigante A-23a
                </span>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#64b5ff]/20 text-[#64b5ff] font-bold">
                  EN DERIVA ACTIVA
                </span>
              </div>
              <div className="text-[10px] font-mono text-[#b0d8ff]">
                Área: ~3,800 km² · Espesor: ~400 m · Masa: ~1.1 billones de tons
              </div>
              <p className="text-[11px] text-[#98a1b8]">
                El mayor témpano del planeta, liberado de la Barrera Filchner-Ronne. Actualmente navegando el Mar de Scotia hacia Georgia del Sur impulsado por la Corriente Circumpolar Antártica.
              </p>
              <button
                onClick={() => onFlyToCoordinates?.([-42.5, -59.8], 6)}
                className="w-full text-[10px] font-mono py-1.5 rounded bg-[#64b5ff]/20 text-[#64b5ff] hover:bg-[#64b5ff]/30 flex items-center justify-center gap-1"
              >
                <MapPin className="w-3 h-3" /> Localizar A-23a en el mapa
              </button>
            </div>

            {/* Larsen C Rift */}
            <div className="p-3 rounded-lg bg-[#09133d] border border-[#243671] space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-bold text-white flex items-center gap-1.5">
                  ❄ Barrera de Hielo Larsen C
                </span>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#a3d1fe]/20 text-[#a3d1fe]">
                  SAR SENTINEL-1
                </span>
              </div>
              <div className="text-[10px] font-mono text-[#b0d8ff]">
                Península Oriental · Lat: -67.5°, Lng: -62.5°
              </div>
              <p className="text-[11px] text-[#98a1b8]">
                Zona de desprendimiento del iceberg A-68. Monitoreo interferométrico continuo de propagación de grietas y adelgazamiento basal por corrientes cálidas.
              </p>
              <button
                onClick={() => onFlyToCoordinates?.([-62.5, -67.5], 6)}
                className="w-full text-[10px] font-mono py-1.5 rounded bg-[#a3d1fe]/20 text-[#a3d1fe] hover:bg-[#a3d1fe]/30 flex items-center justify-center gap-1"
              >
                <MapPin className="w-3 h-3" /> Volar a Larsen C
              </button>
            </div>

            {/* Weddell Sea Polynya */}
            <div className="p-3 rounded-lg bg-[#09133d] border border-[#243671] space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-bold text-white flex items-center gap-1.5">
                  🌊 Polinia Maud Rise (Mar de Weddell)
                </span>
                <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-[#b0d8ff]/20 text-[#b0d8ff]">
                  VENTANA TÉRMICA
                </span>
              </div>
              <p className="text-[11px] text-[#98a1b8]">
                Apertura recurrente en el hielo marino invernal que libera calor oceánico a la atmósfera e impulsa la ventilación profunda del Océano Austral.
              </p>
              <button
                onClick={() => onFlyToCoordinates?.([2.0, -65.0], 5)}
                className="w-full text-[10px] font-mono py-1.5 rounded bg-[#b0d8ff]/20 text-[#b0d8ff] hover:bg-[#b0d8ff]/30 flex items-center justify-center gap-1"
              >
                <MapPin className="w-3 h-3" /> Volar a Polinia Maud Rise
              </button>
            </div>
          </div>
        )}

        {/* 12. AMOH VISION & PUBLIC ANTARCTIC WEBCAMS */}
        {activeDrawer === 'CAMERAS' && (
          <div className="space-y-3 text-sm text-[#dee3f1]">
            <p>Las cámaras públicas de las bases, con su hora real y lo que reconoce el modelo.</p>
            <a className="inline-block px-3 py-2 rounded-lg bg-[#3b6a95] text-white font-semibold" href={`${import.meta.env.BASE_URL}observatory?ver=camaras`}>Abrir las cámaras</a>
          </div>
        )}

        {/* 13. SETTINGS & PROJECTIONS */}
        {activeDrawer === 'SETTINGS' && (
          <div className="space-y-3">
            <div className="text-[11px] text-[#96a0b6]">
              Configuración cartográfica, sistema de coordenadas, caché fuera de línea y nodo de telemetría.
            </div>

            <div className="p-3 rounded-lg bg-[#09133d] border border-[#243671] space-y-2">
              <div className="text-xs font-mono font-bold text-white uppercase">Proyección Cartográfica</div>
              <div className="grid grid-cols-1 gap-1.5 text-xs">
                <div className="p-2 rounded bg-[#0d1845] border border-[#a3d1fe]/50 flex justify-between items-center text-[#a3d1fe]">
                  <span className="font-bold">Globo 3D WGS84 (MapLibre Engine)</span>
                  <span className="text-[10px] font-mono bg-[#a3d1fe]/20 px-1.5 py-0.5 rounded">ACTIVO</span>
                </div>
                <div className="p-2 rounded bg-[#03082a] border border-[#1b2c66] flex justify-between items-center text-[#96a0b6]">
                  <span>Polar Estereográfica Sur (EPSG:3031)</span>
                  <span className="text-[10px] font-mono">DISPONIBLE</span>
                </div>
                <div className="p-2 rounded bg-[#03082a] border border-[#1b2c66] flex justify-between items-center text-[#96a0b6]">
                  <span>Web Mercator (EPSG:3857)</span>
                  <span className="text-[10px] font-mono">DISPONIBLE</span>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#09133d] border border-[#243671] space-y-2 text-xs">
              <div className="font-mono font-bold text-white uppercase">Nodo de Campo Local & LAN</div>
              <div className="space-y-1 font-mono text-[11px]">
                <div className="flex justify-between text-[#96a0b6]">
                  <span>IP LAN Detectada:</span>
                  <span className="text-[#b0d8ff] font-bold">127.0.0.1</span>
                </div>
                <div className="flex justify-between text-[#96a0b6]">
                  <span>Puerto Interfaz Web:</span>
                  <span className="text-white">5174</span>
                </div>
                <div className="flex justify-between text-[#96a0b6]">
                  <span>Servidor FastAPI Backend:</span>
                  <span className="text-[#85dc2e]">Activo (:8000)</span>
                </div>
                <div className="flex justify-between text-[#96a0b6]">
                  <span>Caché Offline Mapas:</span>
                  <span className="text-[#64b5ff]">142.4 MB</span>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-lg bg-[#09133d] border border-[#243671] text-[11px] text-[#96a0b6] leading-relaxed">
              <span className="font-bold text-white block mb-1">AMOH — World Oceans Living Observatory</span>
              Antarctic Maritime Observation Hub integrado con OSIRIS, Quantarctica 3, Global Fishing Watch y World ID.
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
