import { X, Globe2, Compass, Fish, ShieldCheck, MapPin } from 'lucide-react';
import { ANTARCTIC_SECTORS, type AntarcticSector } from '../lib/antarctic-bounds';

interface CoveragePanelProps {
  isOpen: boolean;
  onClose: () => void;
  onFlyToSector?: (coords: [number, number], zoom?: number) => void;
}

export default function CoveragePanel({ isOpen, onClose, onFlyToSector }: CoveragePanelProps) {
  if (!isOpen) return null;

  // Calculate overall metrics
  const totalSectors = ANTARCTIC_SECTORS.length;
  const coveredSectors = ANTARCTIC_SECTORS.length; // 100% whole-continent defined in V9
  const coveragePercent = Math.round((coveredSectors / totalSectors) * 100);

  const handleSectorClick = (sector: AntarcticSector) => {
    const centerLon = (sector.lon_min + sector.lon_max) / 2;
    const centerLat = (sector.lat_min + sector.lat_max) / 2;
    onFlyToSector?.([centerLon, centerLat], 4.2);
  };

  return (
    <div
      aria-label="Panel de Cobertura Circumpolar de 18 Sectores"
      className="fixed inset-y-0 right-0 z-[500] w-full sm:w-[480px] bg-[#070f36]/95 border-l border-[#1b2b64] shadow-2xl backdrop-blur-2xl flex flex-col text-[#f1f3f9] select-none animate-in slide-in-from-right duration-200"
      style={{ fontFamily: "'DM Sans', sans-serif" }}
    >
      {/* Header */}
      <div className="px-5 py-4 border-b border-[#1b2b64] flex items-center justify-between bg-[#040a2e]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#8cc7fe]/20 border border-[#8cc7fe]/40 flex items-center justify-center text-[#8cc7fe]">
            <Globe2 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-white flex items-center gap-2">
              <span>Cobertura Continental (18 Sectores)</span>
              <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-[#85dc2e]/20 text-[#85dc2e] border border-[#85dc2e]/30">
                {coveragePercent}% ACTIVO
              </span>
            </h2>
            <p className="text-[10px] font-mono text-[#9ba5bc]">
              Dominio Total Circumpolar [-180, -90, 180, -45]
            </p>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-7 h-7 rounded-lg hover:bg-white/10 text-[#9ba5bc] hover:text-white flex items-center justify-center transition-colors"
          aria-label="Cerrar panel de cobertura"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Global Status Banner */}
      <div className="px-5 py-3 bg-[#0b1743] border-b border-[#1b2b64] flex items-center justify-between text-xs">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#85dc2e]" />
          <span className="text-[#e2f0fe] font-medium">18/18 Sectores con Telemetría & Cache Offline</span>
        </div>
        <span className="text-[10px] font-mono text-[#8cc7fe]">360° Circumpolar</span>
      </div>

      {/* Sector List */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2.5 scrollbar-thin scrollbar-thumb-[#1f306b]">
        {ANTARCTIC_SECTORS.map((sector) => {
          const centerLon = Math.round((sector.lon_min + sector.lon_max) / 2);
          const centerLat = Math.round((sector.lat_min + sector.lat_max) / 2);

          return (
            <div
              key={sector.id}
              onClick={() => handleSectorClick(sector)}
              className="p-3 rounded-xl bg-[#0e1b49]/70 border border-[#1f316c] hover:border-[#8cc7fe]/60 hover:bg-[#142256] transition-all cursor-pointer group"
            >
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-white group-hover:text-[#8cc7fe] transition-colors">
                      {sector.name}
                    </span>
                    <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-[#060e35] text-[#9ba5bc] border border-[#1b2b64]">
                      {sector.id}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-mono text-[#7c859b] mt-0.5">
                    <MapPin className="w-3 h-3 text-[#8cc7fe]" />
                    <span>Centro: {centerLat}°S, {centerLon}°{centerLon >= 0 ? 'E' : 'W'}</span>
                    <span>·</span>
                    <span className="text-[#a8d887]">Lon: [{sector.lon_min}° a {sector.lon_max}°]</span>
                  </div>
                </div>

                <div className="flex items-center gap-1 text-[10px] font-mono text-[#85dc2e] bg-[#85dc2e]/10 px-2 py-0.5 rounded border border-[#85dc2e]/20 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#85dc2e]" />
                  <span>100%</span>
                </div>
              </div>

              {/* Priority & Species */}
              <div className="mt-2 pt-2 border-t border-[#17265d] flex flex-col gap-1 text-[11px]">
                <div className="flex items-center gap-1.5 text-[#e2f0fe]">
                  <Compass className="w-3 h-3 text-[#fec945] shrink-0" />
                  <span className="font-semibold text-[10px] text-[#fec945] uppercase">Prioridad:</span>
                  <span className="text-[#b5bbca] truncate">{sector.scientificPriority}</span>
                </div>

                <div className="flex items-center gap-1.5 text-[#e2f0fe]">
                  <Fish className="w-3 h-3 text-[#64b5ff] shrink-0" />
                  <span className="font-semibold text-[10px] text-[#64b5ff] uppercase">Especies clave:</span>
                  <span className="text-[#b5bbca] truncate">{sector.targetSpecies.join(', ')}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Footer */}
      <div className="p-4 border-t border-[#1b2b64] bg-[#040a2e] text-center text-[10px] font-mono text-[#7c859b]">
        <span>AMOH V9 Circumpolar Architecture · Cobertura Total Garantizada</span>
      </div>
    </div>
  );
}
