import { useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router-dom';
import {
  Activity,
  Clock,
  MapPin,
  Wind,
  Thermometer,
  Smartphone,
  ChevronRight,
  Plus,
} from 'lucide-react';
import { SEED_EXPEDITION_SESSIONS, type ExpeditionSession } from './expeditions-data';
import SessionRunnerModal from './components/SessionRunnerModal';

export default function ExpeditionSessions(): ReactNode {
  const { expeditionId = 'exp-natgeo-2027' } = useParams();
  const [filter, setFilter] = useState<'ALL' | 'ACTIVE' | 'COMPLETED'>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const expeditionSessions = SEED_EXPEDITION_SESSIONS.filter((s) => s.expeditionId === expeditionId);
  const [selectedSession, setSelectedSession] = useState<ExpeditionSession | null>(
    expeditionSessions[0] ?? null
  );

  useEffect(() => {
    setSelectedSession(expeditionSessions[0] ?? null);
  }, [expeditionId]);

  const filteredSessions = expeditionSessions.filter((s) => {
    if (filter === 'ALL') return true;
    return s.status === filter;
  });

  return (
    <div className="space-y-6 font-mono">
      {/* Header and Quick New Session Trigger */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#1b2c66] pb-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#a3d1fe]" />
            <span>Sesiones Científicas de Campo</span>
          </h2>
          <p className="text-xs text-[#9ba5bc] mt-0.5">
            Actividades acotadas en el tiempo y espacio para muestreo oportunista en aguas polares.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center bg-[#071038] p-1 rounded-xl border border-[#1b2c66] text-xs">
            {(['ALL', 'ACTIVE', 'COMPLETED'] as const).map((mode) => (
              <button
                key={mode}
                onClick={() => setFilter(mode)}
                className={`px-3 py-1.5 rounded-lg font-bold transition-all ${
                  filter === mode
                    ? 'bg-[#a3d1fe] text-[#03082a]'
                    : 'text-[#9ba5bc] hover:text-white'
                }`}
              >
                {mode === 'ALL' ? 'Todas' : mode === 'ACTIVE' ? 'Activas' : 'Completadas'}
              </button>
            ))}
          </div>

          <button
            onClick={() => setModalOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#a3d1fe] text-[#03082a] font-bold text-xs hover:bg-[#64b5ff] transition-all shadow-md active:scale-95"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva Sesión</span>
          </button>
        </div>
      </div>

      {/* Grid: Sessions List (7 Cols) & Detail View (5 Cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-3">
          {filteredSessions.length === 0 && (
            <div className="p-8 rounded-3xl border border-[#1b2c66] bg-[#071139] text-center text-xs text-[#9ba5bc]">
              No real field sessions are registered for this expedition yet.
            </div>
          )}
          {filteredSessions.map((session) => (
            <div
              key={session.sessionId}
              onClick={() => setSelectedSession(session)}
              className={`p-5 rounded-2xl border transition-all cursor-pointer space-y-3 ${
                selectedSession?.sessionId === session.sessionId
                  ? 'bg-[#0c1743] border-[#a3d1fe] shadow-lg shadow-[#a3d1fe]/10'
                  : 'bg-[#071139] border-[#192860] hover:border-[#273a76]'
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#a3d1fe]/15 text-[#a3d1fe] border border-[#a3d1fe]/30">
                    {session.type}
                  </span>
                  <span className="text-xs text-[#9ba5bc]">
                    Líder: <strong className="text-white">{session.leader}</strong>
                  </span>
                </div>

                <span
                  className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                    session.status === 'ACTIVE'
                      ? 'bg-[#a8d887]/20 text-[#a8d887] border border-[#a8d887]/40 animate-pulse'
                      : 'bg-[#1b2c66] text-[#9ba5bc]'
                  }`}
                >
                  {session.status === 'ACTIVE' ? 'EN CURSO' : 'COMPLETADA'}
                </span>
              </div>

              <h3 className="text-sm font-bold text-white font-sans">
                {session.title}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-[#9ba5bc]">
                <div className="flex items-center gap-1.5 truncate">
                  <MapPin className="w-3.5 h-3.5 text-[#64b5ff] flex-shrink-0" />
                  <span className="truncate">{session.locationStart.name}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[#a8d887] flex-shrink-0" />
                  <span>{session.startedAtUtc.slice(0, 16).replace('T', ' ')} UTC</span>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[#132053] text-[11px] text-[#7b849a]">
                <div className="flex items-center gap-2">
                  <Smartphone className="w-3.5 h-3.5 text-[#64b5ff]" />
                  <span>{session.deviceIds.length} Dispositivos</span>
                </div>
                <div className="flex items-center gap-1 text-[#a3d1fe] font-bold">
                  <span>{session.observationsCount} observaciones registradas</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Selected Session Detail Card (5 Cols) */}
        <div className="lg:col-span-5 space-y-4">
          {selectedSession ? (
            <div className="p-6 rounded-3xl border border-[#1b2c66] bg-[#071139] space-y-4 shadow-xl sticky top-24">
              <div className="flex items-center justify-between border-b border-[#132053] pb-3">
                <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#a3d1fe]/15 text-[#a3d1fe] border border-[#a3d1fe]/30">
                  {selectedSession.type}
                </span>
                <span className="text-xs text-[#a8d887] font-bold">
                  {selectedSession.status}
                </span>
              </div>

              <div>
                <h3 className="text-base font-bold text-white font-sans">
                  {selectedSession.title}
                </h3>
                <p className="text-xs text-[#9ba5bc] mt-1 font-sans">
                  {selectedSession.method}
                </p>
              </div>

              {/* Weather & Context Card */}
              <div className="p-4 rounded-2xl bg-[#03092b] border border-[#132053] space-y-2.5 text-xs">
                <div className="text-[10px] uppercase font-bold text-[#9ba5bc] flex items-center gap-1.5">
                  <Wind className="w-3.5 h-3.5 text-[#a3d1fe]" />
                  <span>Condiciones Meteorológicas del Lance</span>
                </div>

                <div className="grid grid-cols-2 gap-2 pt-1 text-[11px]">
                  <div className="flex items-center gap-1.5 text-white">
                    <Thermometer className="w-3.5 h-3.5 text-[#a8d887]" />
                    <span>{selectedSession.weatherContext.tempC}°C</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-white">
                    <Wind className="w-3.5 h-3.5 text-[#64b5ff]" />
                    <span>{selectedSession.weatherContext.windKnots} nudos</span>
                  </div>
                </div>

                <div className="text-[11px] text-[#9ba5bc] border-t border-[#121f51] pt-2">
                  <span>Mar: <strong className="text-white">{selectedSession.weatherContext.seaState}</strong></span>
                  <span className="block mt-0.5">Visibilidad: {selectedSession.weatherContext.visibilityKm} km</span>
                </div>
              </div>

              {/* Notes */}
              <div className="text-xs text-[#bac0cf] font-sans leading-relaxed border-l-2 border-[#22336e] pl-3 py-1">
                {selectedSession.notes}
              </div>

              <div className="pt-2 border-t border-[#132053] space-y-2">
                <span className="text-[10px] uppercase font-bold text-[#9ba5bc] block">
                  Dispositivos de Adquisición
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {selectedSession.deviceIds.map((devId) => (
                    <span
                      key={devId}
                      className="px-2.5 py-1 rounded-xl bg-[#03082a] border border-[#122052] text-[10px] text-[#64b5ff]"
                    >
                      {devId}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="p-8 rounded-3xl border border-[#1b2c66] bg-[#071139] text-center text-xs text-[#9ba5bc]">
              Selecciona una sesión para ver detalles.
            </div>
          )}
        </div>
      </div>

      {modalOpen && (
        <SessionRunnerModal
          expeditionId={expeditionId}
          onClose={() => setModalOpen(false)}
        />
      )}
    </div>
  );
}
