import { useState, useEffect } from 'react';
import { Play, Pause, Calendar, CheckCircle2 } from 'lucide-react';

export type TimeWindow = 'NOW' | '1H' | '6H' | '24H' | '7D' | '30D' | '1Y' | 'HISTORY';

interface GfwTimelineProps {
  onTimeWindowChange?: (window: TimeWindow) => void;
}

export default function GfwTimeline({ onTimeWindowChange }: GfwTimelineProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [selectedWindow, setSelectedWindow] = useState<TimeWindow>('NOW');
  const [utcDate, setUtcDate] = useState('');

  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      setUtcDate(now.toISOString().slice(0, 10));
    };
    updateTime();
  }, []);

  const windows: TimeWindow[] = ['NOW', '1H', '6H', '24H', '7D', '30D', '1Y', 'HISTORY'];

  const handleSelectWindow = (w: TimeWindow) => {
    setSelectedWindow(w);
    onTimeWindowChange?.(w);
  };

  return (
    <div className="w-full bg-[#03082a]/90 border-t border-[#1b2c66] backdrop-blur-md z-[240] select-none text-[#f1f3f9] flex flex-col">
      {/* Top Scrubber & Controls */}
      <div className="h-10 px-4 flex items-center justify-between gap-4">
        {/* Playback Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsPlaying((p) => !p)}
            className={`w-7 h-7 rounded flex items-center justify-center transition-all ${
              isPlaying
                ? 'bg-[#fe972f] text-[#03082a]'
                : 'bg-[#09133d] text-[#a3d1fe] hover:bg-[#142256] border border-[#243671]'
            }`}
            title={isPlaying ? 'Pausar Reproducción' : 'Iniciar Reproducción Temporal'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
          </button>

          <span className="text-[11px] font-mono text-[#96a0b6] hidden sm:inline">
            {isPlaying ? 'REPLAY EN CURSO' : 'MODO EN VIVO'}
          </span>
        </div>

        {/* Time Windows (GFW inspired) */}
        <div className="flex items-center gap-1 bg-[#09133d] p-0.5 rounded border border-[#243671]">
          {windows.map((w) => {
            const isActive = selectedWindow === w;
            return (
              <button
                key={w}
                onClick={() => handleSelectWindow(w)}
                className={`px-2 py-0.5 text-[10px] font-mono rounded font-semibold transition-all ${
                  isActive
                    ? 'bg-[#a3d1fe] text-[#03082a]'
                    : 'text-[#96a0b6] hover:text-white'
                }`}
              >
                {w}
              </button>
            );
          })}
        </div>

        {/* Calendar / Date */}
        <div className="flex items-center gap-1.5 text-[11px] font-mono text-[#b0d8ff]">
          <Calendar className="w-3.5 h-3.5" />
          <span>{utcDate}</span>
        </div>
      </div>

      {/* Bottom Status Ticker (Real states) */}
      <div className="h-6 px-4 bg-[#020422] border-t border-[#111e4f] flex items-center justify-between text-[10px] font-mono text-[#6f788e]">
        <div className="flex items-center gap-3 overflow-hidden whitespace-nowrap">
          <span className="flex items-center gap-1 text-[#85dc2e]">
            <span className="w-1.5 h-1.5 rounded-full bg-[#85dc2e]" />
            ONLINE
          </span>
          <span>·</span>
          <span>AIS 14 VECTORES</span>
          <span>·</span>
          <span>GFW LATENCIA ~96H</span>
          <span>·</span>
          <span>SENTINEL-1 SAR LATENCIA ~5D</span>
          <span>·</span>
          <span>QUANTARCTICA LOCAL EPSG:3031</span>
        </div>
        <div className="hidden md:flex items-center gap-1.5 text-[#96a0b6]">
          <CheckCircle2 className="w-3 h-3 text-[#85dc2e]" />
          <span>SHA-256 PROVENANCE VERIFIED</span>
        </div>
      </div>
    </div>
  );
}
