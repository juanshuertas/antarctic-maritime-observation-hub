import { useState, type ReactNode } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  FileText,
  HeartPulse,
  GraduationCap,
  Truck,
  Wrench,
  Microscope,
  ShieldCheck,
  TreePine,
  Radio,
  CheckCircle2,
  AlertTriangle,
  Clock,
  XCircle,
  AlertCircle,
  Filter,
  ArrowRight,
  ShieldAlert,
} from 'lucide-react';
import {
  SEED_PAC_READINESS,
  type ReadinessCategory,
  type ReadinessState,
  type ReadinessItem,
  getExpedition,
} from './expeditions-data';

const CATEGORY_META: Record<
  ReadinessCategory,
  { label: string; icon: typeof FileText; color: string }
> = {
  DOCUMENTS: { label: 'Documentación & Pasaportes', icon: FileText, color: 'text-[#a3d1fe]' },
  HEALTH: { label: 'Aptitud Médica & Salud', icon: HeartPulse, color: 'text-[#ee415e]' },
  COURSE: { label: 'Curso Pre-Antártico', icon: GraduationCap, color: 'text-[#e133a6]' },
  LOGISTICS: { label: 'Logística & Vuelos', icon: Truck, color: 'text-[#fe972f]' },
  EQUIPMENT: { label: 'Equipos & Calibración', icon: Wrench, color: 'text-[#008ce5]' },
  SCIENCE: { label: 'Plan Científico & DMP', icon: Microscope, color: 'text-[#76b049]' },
  SAFETY: { label: 'Seguridad Operacional', icon: ShieldCheck, color: 'text-[#e98200]' },
  ENVIRONMENT: { label: 'Ambiente & Bioseguridad', icon: TreePine, color: 'text-[#71bd25]' },
  COMMUNICATIONS: { label: 'Comunicaciones & VHF', icon: Radio, color: 'text-[#5da9ed]' },
};

const STATE_META: Record<
  ReadinessState,
  { label: string; icon: typeof CheckCircle2; bg: string; text: string; border: string }
> = {
  COMPLETE: { label: 'Completado', icon: CheckCircle2, bg: 'bg-[#76b049]/15', text: 'text-[#76b049]', border: 'border-[#76b049]/30' },
  PENDING: { label: 'Pendiente', icon: Clock, bg: 'bg-[#fe972f]/15', text: 'text-[#fe972f]', border: 'border-[#fe972f]/30' },
  NOT_REQUIRED: { label: 'No Requerido', icon: AlertCircle, bg: 'bg-[#6a7388]/15', text: 'text-[#98a1b8]', border: 'border-[#6a7388]/30' },
  EXPIRED: { label: 'Expirado', icon: XCircle, bg: 'bg-[#ee415e]/15', text: 'text-[#ee415e]', border: 'border-[#ee415e]/30' },
  REQUIRES_REVIEW: { label: 'Requiere Revisión', icon: AlertTriangle, bg: 'bg-[#e98200]/15', text: 'text-[#e98200]', border: 'border-[#e98200]/30' },
};

export default function ExpeditionReadiness(): ReactNode {
  const { expeditionId = 'exp-pac-13' } = useParams();
  const expedition = getExpedition(expeditionId);
  const [items, setItems] = useState<ReadinessItem[]>(SEED_PAC_READINESS);
  const [selectedCategory, setSelectedCategory] = useState<ReadinessCategory | 'ALL'>('ALL');
  const [selectedState, setSelectedState] = useState<ReadinessState | 'ALL'>('ALL');

  const filteredItems = items.filter((item) => {
    if (selectedCategory !== 'ALL' && item.category !== selectedCategory) return false;
    if (selectedState !== 'ALL' && item.state !== selectedState) return false;
    return true;
  });

  const stateCounts = items.reduce(
    (acc, curr) => {
      acc[curr.state] = (acc[curr.state] || 0) + 1;
      return acc;
    },
    {} as Record<ReadinessState, number>
  );

  return (
    <div className="space-y-6">
      {/* Header & Explicit Rule Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-[#0a143f] border border-[#1b2c66]">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#a3d1fe]/15 text-[#a3d1fe] border border-[#a3d1fe]/30">
              PAC READINESS MATRIX
            </span>
            <span className="text-[#9ba5bc] text-xs">
              Expedición: {expedition.title}
            </span>
          </div>
          <h2 className="text-xl font-bold text-white font-sans">
            Panel de Preparación y Alistamiento Operacional
          </h2>
          <p className="text-xs text-[#9ba5bc] max-w-3xl mt-1">
            Evaluación cualitativa y trazabilidad de los 9 pilares de alistamiento. Por estándar científico AMOH,
            <strong> no se genera un puntaje porcentual artificial global</strong>; cada requerimiento se audita en su estado real independiente.
          </p>
        </div>

        {/* Quick Navigation to specialized subviews */}
        <div className="flex flex-wrap gap-2 shrink-0">
          <Link
            to={`/expeditions/${expeditionId}/documents`}
            className="px-3 py-1.5 rounded-xl bg-[#0f1c4b] border border-[#21326d] hover:border-[#a3d1fe]/50 text-xs text-[#dfe4f1] flex items-center gap-1.5 transition-colors"
          >
            <FileText className="w-3.5 h-3.5 text-[#a3d1fe]" />
            <span>Documentos</span>
            <ArrowRight className="w-3 h-3 text-[#9ba5bc]" />
          </Link>
          <Link
            to={`/expeditions/${expeditionId}/health`}
            className="px-3 py-1.5 rounded-xl bg-[#0f1c4b] border border-[#21326d] hover:border-[#ee415e]/50 text-xs text-[#dfe4f1] flex items-center gap-1.5 transition-colors"
          >
            <HeartPulse className="w-3.5 h-3.5 text-[#ee415e]" />
            <span>Salud Privada</span>
            <ArrowRight className="w-3 h-3 text-[#9ba5bc]" />
          </Link>
          <Link
            to={`/expeditions/${expeditionId}/training`}
            className="px-3 py-1.5 rounded-xl bg-[#0f1c4b] border border-[#21326d] hover:border-[#e133a6]/50 text-xs text-[#dfe4f1] flex items-center gap-1.5 transition-colors"
          >
            <GraduationCap className="w-3.5 h-3.5 text-[#e133a6]" />
            <span>Curso Pre-Antártico</span>
            <ArrowRight className="w-3 h-3 text-[#9ba5bc]" />
          </Link>
        </div>
      </div>

      {/* Real State Distribution Grid (No Fake 87% Score) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {(['COMPLETE', 'PENDING', 'REQUIRES_REVIEW', 'EXPIRED', 'NOT_REQUIRED'] as ReadinessState[]).map(
          (st) => {
            const count = stateCounts[st] || 0;
            const meta = STATE_META[st];
            const Icon = meta.icon;
            const isActive = selectedState === st;
            return (
              <button
                key={st}
                onClick={() => setSelectedState(isActive ? 'ALL' : st)}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  isActive
                    ? `${meta.bg} ${meta.border} ring-1 ring-offset-0 ring-[#a3d1fe]`
                    : 'bg-[#08113a] border-[#142255] hover:border-[#243671]'
                }`}
              >
                <div className="flex items-center justify-between mb-2">
                  <span className={`text-[11px] font-bold ${meta.text}`}>{meta.label}</span>
                  <Icon className={`w-4 h-4 ${meta.text}`} />
                </div>
                <div className="text-2xl font-bold text-white font-mono">{count}</div>
                <div className="text-[10px] text-[#9ba5bc] mt-1">requerimientos auditados</div>
              </button>
            );
          }
        )}
      </div>

      {/* Distinction Reminder: Legal Travel Passport != AMOH Scientific Passport */}
      <div className="p-4 rounded-xl bg-[#a3d1fe]/5 border border-[#a3d1fe]/20 flex items-start gap-3 text-xs text-[#ced4e3]">
        <ShieldAlert className="w-5 h-5 text-[#a3d1fe] shrink-0 mt-0.5" />
        <div>
          <strong className="text-white">Distinción Jurídica y Científica de Pasaportes:</strong> El
          <span className="text-[#a3d1fe] font-bold"> Pasaporte Legal de Viaje</span> (República de Colombia) es el documento migratorio soberano. El
          <span className="text-[#a8d887] font-bold"> Pasaporte Científico Digital AMOH</span> es una credencial de investigación polar interoperable (W3C DID). Ambos son gestionados independientemente con estricta reserva de datos.
        </div>
      </div>

      {/* Category Filter Tabs */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs border-b border-[#1b2c66] no-scrollbar">
        <button
          onClick={() => setSelectedCategory('ALL')}
          className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 ${
            selectedCategory === 'ALL'
              ? 'bg-[#a3d1fe] text-[#03082a] font-bold'
              : 'bg-[#0d1947] text-[#9ba5bc] hover:text-white hover:bg-[#152358]'
          }`}
        >
          <Filter className="w-3.5 h-3.5" />
          <span>Todos los Pilares ({items.length})</span>
        </button>

        {(Object.keys(CATEGORY_META) as ReadinessCategory[]).map((cat) => {
          const meta = CATEGORY_META[cat];
          const Icon = meta.icon;
          const count = items.filter((i) => i.category === cat).length;
          const isSelected = selectedCategory === cat;
          return (
            <button
              key={cat}
              onClick={() => setSelectedCategory(cat)}
              className={`px-3 py-1.5 rounded-lg whitespace-nowrap transition-colors flex items-center gap-1.5 ${
                isSelected
                  ? 'bg-[#a3d1fe] text-[#03082a] font-bold'
                  : 'bg-[#0d1947] text-[#9ba5bc] hover:text-white hover:bg-[#152358]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${isSelected ? 'text-[#03082a]' : meta.color}`} />
              <span>{meta.label}</span>
              <span className="text-[10px] opacity-75">({count})</span>
            </button>
          );
        })}
      </div>

      {/* Readiness Items List */}
      <div className="space-y-3">
        {filteredItems.length === 0 ? (
          <div className="p-8 rounded-xl bg-[#08113a] border border-[#142255] text-center text-[#9ba5bc]">
            No hay requerimientos en esta categoría con el filtro seleccionado.
          </div>
        ) : (
          filteredItems.map((item) => {
            const catMeta = CATEGORY_META[item.category];
            const stateMeta = STATE_META[item.state];
            const CatIcon = catMeta.icon;
            const StateIcon = stateMeta.icon;

            return (
              <div
                key={item.id}
                className="p-4 rounded-xl bg-[#0a143f] border border-[#1b2c66] hover:border-[#2d407c] transition-all flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-1 text-[11px] text-[#9ba5bc]">
                      <CatIcon className={`w-3.5 h-3.5 ${catMeta.color}`} />
                      <span>{catMeta.label}</span>
                    </span>
                    <span className="text-[#4c5468]">·</span>
                    <h3 className="text-sm font-bold text-white font-sans">{item.title}</h3>
                  </div>

                  <p className="text-xs text-[#abb1c0] leading-relaxed">{item.description}</p>

                  <div className="flex flex-wrap items-center gap-3 text-[10px] text-[#7d859c] pt-1">
                    {item.lastVerified && (
                      <span>Verificado: <strong className="text-[#9ba5bc]">{item.lastVerified}</strong></span>
                    )}
                    {item.verifier && (
                      <span>Por: <strong className="text-[#9ba5bc]">{item.verifier}</strong></span>
                    )}
                    {item.expiresAt && (
                      <span>Vence: <strong className="text-[#fe972f]">{item.expiresAt}</strong></span>
                    )}
                  </div>

                  {item.actionRequired && (
                    <div className="mt-2 p-2 rounded-lg bg-[#e98200]/10 border border-[#e98200]/30 text-[11px] text-[#e98200] flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Acción Requerida: <strong>{item.actionRequired}</strong></span>
                    </div>
                  )}

                  {item.notes && !item.actionRequired && (
                    <div className="text-[11px] text-[#849db5] italic">
                      Nota: {item.notes}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div
                    className={`px-3 py-1.5 rounded-lg border text-xs font-bold flex items-center gap-1.5 ${stateMeta.bg} ${stateMeta.text} ${stateMeta.border}`}
                  >
                    <StateIcon className="w-4 h-4" />
                    <span>{stateMeta.label}</span>
                  </div>

                  <select
                    value={item.state}
                    onChange={(e) => {
                      const newState = e.target.value as ReadinessState;
                      setItems((prev) =>
                        prev.map((i) => (i.id === item.id ? { ...i, state: newState } : i))
                      );
                    }}
                    className="bg-[#0c1845] border border-[#21326d] rounded-lg px-2.5 py-1.5 text-xs text-[#9ba5bc] focus:outline-none focus:border-[#a3d1fe]"
                  >
                    <option value="COMPLETE">Completado</option>
                    <option value="PENDING">Pendiente</option>
                    <option value="REQUIRES_REVIEW">Requiere Revisión</option>
                    <option value="EXPIRED">Expirado</option>
                    <option value="NOT_REQUIRED">No Requerido</option>
                  </select>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
