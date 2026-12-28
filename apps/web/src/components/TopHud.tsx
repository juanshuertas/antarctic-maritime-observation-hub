import { useState, useEffect } from 'react';
import { SpatialCameraStore, type MapMode } from '../lib/spatial-camera-store';
import { Radio, QrCode, ShieldCheck } from 'lucide-react';

interface TopHudProps {
  onOpenQr: () => void;
  onOpenPassport: () => void;
  vesselCount?: number;
  satelliteCount?: number;
  aircraftCount?: number;
  aisStatus?: 'LIVE' | 'CACHED' | 'OFFLINE';
}

export default function TopHud({
  onOpenQr,
  onOpenPassport,
  vesselCount = 12,
  satelliteCount = 23,
  aircraftCount = 6,
  aisStatus = 'CACHED',
}: TopHudProps) {
  const [utcTime, setUtcTime] = useState('');
  const [currentMode, setCurrentMode] = useState<MapMode>(() => SpatialCameraStore.getState().activeMode);
  const [region, setRegion] = useState(SpatialCameraStore.getState().selectedRegion);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setUtcTime(
        now.toISOString().replace('T', ' ').slice(0, 19) + ' UTC'
      );
    };
    tick();
    const interval = setInterval(tick, 1000);
    const unsub = SpatialCameraStore.subscribe((s) => {
      setCurrentMode(s.activeMode);
      setRegion(s.selectedRegion || 'Antártida & Océano Austral');
    });
    return () => {
      clearInterval(interval);
      unsub();
    };
  }, []);

  const handleModeChange = (mode: MapMode) => {
    SpatialCameraStore.setMode(mode);
    setCurrentMode(mode);
  };

  return (
    <header className="relative w-full h-14 bg-[#03082a]/95 border-b border-[#1b2c66] backdrop-blur-md px-4 flex items-center justify-between z-[300] select-none text-[#f1f3f9]">
      {/* Brand & Mission Statement with Official AMOH Emblem */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="w-9 h-9 rounded-xl overflow-hidden bg-[#030728] border border-[#8cc7fe]/60 shadow-[0_0_12px_rgba(140,199,254,0.3)] shrink-0 flex items-center justify-center p-1">
            <img
              src="/brand/amoh-logo.png"
              alt="AMOH"
              className="w-full h-full object-contain"
            />
          </div>
        </div>
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <span className="text-sm font-bold tracking-[0.25em] text-[#8cc7fe] font-mono drop-shadow-[0_0_8px_rgba(140,199,254,0.4)]">
              AMOH
            </span>
            <span className="text-[10px] uppercase tracking-[1.5px] text-[#e2f0fe] font-semibold">
              WORLD OCEANS LIVING OBSERVATORY
            </span>
          </div>
          <div className="text-[10px] text-[#9ba5bc] font-mono flex items-center gap-2">
            <span className="text-[#e2f0fe] font-semibold">{region}</span>
            <span>·</span>
            <span className="text-[#a8d887]">{utcTime}</span>
          </div>
        </div>
      </div>

      {/* Center: Multi-Renderer Mode Switcher (GLOBE | MAP | SAT) */}
      <div className="hidden md:flex items-center gap-1 bg-[#09133d] p-1 rounded-xl border border-[#243671] shadow-inner">
        {(['GLOBE', 'MAP', 'SAT'] as MapMode[]).map((mode) => {
          const isActive = currentMode === mode;
          const activeStyle =
            mode === 'SAT'
              ? 'bg-[#85dc2e]/20 border border-[#85dc2e]/60 text-[#85dc2e] shadow-[0_0_12px_rgba(133,220,46,0.3)]'
              : 'bg-[#8cc7fe]/20 border border-[#8cc7fe]/60 text-[#e2f0fe] shadow-[0_0_12px_rgba(140,199,254,0.3)]';

          return (
            <button
              key={mode}
              onClick={() => handleModeChange(mode)}
              className={`px-3 py-1 text-[10px] font-mono rounded-lg font-semibold tracking-wider transition-all duration-200 ${
                isActive
                  ? activeStyle
                  : 'text-[#96a0b6] hover:text-white hover:bg-[#142256]'
              }`}
            >
              {mode}
            </button>
          );
        })}
      </div>

      {/* Right Telemetry & Quick Action Icons */}
      <div className="flex items-center gap-3">
        {/* Real Honest Live/Cached Counters */}
        <div className="hidden lg:flex items-center gap-2 bg-[#09133d]/80 px-2.5 py-1 rounded border border-[#243671] text-[11px] font-mono">
          <span className={`flex items-center gap-1 ${aisStatus === 'LIVE' ? 'text-[#85dc2e]' : 'text-[#fe972f]'}`}>
            <Radio className="w-3 h-3 animate-pulse" />
            <span>{aisStatus === 'LIVE' ? `${vesselCount} Buques (Live)` : `AIS: CACHED ${vesselCount}`}</span>
          </span>
          <span className="text-[#4c5468]">|</span>
          <span className="text-[#a3d1fe]">🛰 {satelliteCount} Sats</span>
          <span className="text-[#4c5468]">|</span>
          <span className="text-[#64b5ff]">✈ {aircraftCount} Vuelos</span>
        </div>

        {/* Status Pill */}
        <div className="flex items-center gap-1.5 px-2 py-1 rounded bg-[#09133d] border border-[#85dc2e]/30 text-[10px] font-mono text-[#85dc2e]">
          <span className="w-1.5 h-1.5 rounded-full bg-[#85dc2e] animate-ping" />
          <span className="hidden sm:inline">EXPEDITION LAN</span>
        </div>

        {/* Actions */}
        <div className="flex items-center gap-1 border-l border-[#1b2c66] pl-2">
          <button
            onClick={onOpenQr}
            title="Conectar Dispositivo / QR Join"
            className="p-1.5 rounded hover:bg-[#142256] text-[#96a0b6] hover:text-[#a3d1fe] transition-all"
          >
            <QrCode className="w-4 h-4" />
          </button>

          <button
            onClick={onOpenPassport}
            title="Pasaporte Científico AMOH"
            className="p-1.5 rounded hover:bg-[#142256] text-[#96a0b6] hover:text-[#b0d8ff] transition-all flex items-center gap-1"
          >
            <ShieldCheck className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
}
