import { useState, type ReactNode } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Wrench,
  CheckSquare,
  Square,
  BatteryCharging,
  Cpu,
  Layers,
  ArrowLeft,
  CheckCircle2,
} from 'lucide-react';
import {
  SEED_PAC_EQUIPMENT,
  SEED_PAC_PERSONAL_EQUIPMENT,
  type EquipmentItem,
  type PersonalEquipmentItem,
  getExpedition,
} from './expeditions-data';

export default function ExpeditionEquipment(): ReactNode {
  const { expeditionId = 'exp-pac-13' } = useParams();
  const expedition = getExpedition(expeditionId);
  const [scientificEquip] = useState<EquipmentItem[]>(SEED_PAC_EQUIPMENT);
  const [personalEquip, setPersonalEquip] = useState<PersonalEquipmentItem[]>(SEED_PAC_PERSONAL_EQUIPMENT);
  const [activeTab, setActiveTab] = useState<'SCIENTIFIC' | 'PERSONAL'>('SCIENTIFIC');

  const togglePacked = (id: string) => {
    setPersonalEquip((prev) =>
      prev.map((item) => (item.itemId === id ? { ...item, packed: !item.packed } : item))
    );
  };

  const toggleInspected = (id: string) => {
    setPersonalEquip((prev) =>
      prev.map((item) => (item.itemId === id ? { ...item, inspected: !item.inspected } : item))
    );
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-[#0a143f] border border-[#1b2c66]">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#008ce5]/15 text-[#008ce5] border border-[#008ce5]/30 flex items-center gap-1">
              <Wrench className="w-3 h-3" />
              <span>GESTIÓN DE EQUIPOS & CALIBRACIÓN POLAR</span>
            </span>
            <span className="text-[#9ba5bc] text-xs">
              Expedición: {expedition.title}
            </span>
          </div>
          <h2 className="text-xl font-bold text-white font-sans">
            Inventario de Sensores Científicos e Indumentaria Técnica
          </h2>
          <p className="text-xs text-[#9ba5bc] max-w-3xl mt-1">
            Control de calibración, chequeos pre/post uso de instrumentación oceanográfica y lista de chequeo de vestuario polar de 3 capas exigido por el STA.
          </p>
        </div>

        <Link
          to={`/expeditions/${expeditionId}/readiness`}
          className="px-3.5 py-2 rounded-xl bg-[#0f1c4b] border border-[#21326d] hover:border-[#a3d1fe]/50 text-xs text-[#dfe4f1] flex items-center gap-2 self-start md:self-auto transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#a3d1fe]" />
          <span>Volver a Matriz</span>
        </Link>
      </div>

      {/* Mode Selector Tabs */}
      <div className="flex items-center gap-3 border-b border-[#1b2c66] pb-2 text-xs">
        <button
          onClick={() => setActiveTab('SCIENTIFIC')}
          className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-2 ${
            activeTab === 'SCIENTIFIC'
              ? 'bg-[#a3d1fe] text-[#03082a]'
              : 'bg-[#0b1743] text-[#9ba5bc] hover:text-white'
          }`}
        >
          <Cpu className="w-4 h-4" />
          <span>Equipos Científicos & Sensores ({scientificEquip.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('PERSONAL')}
          className={`px-4 py-2 rounded-xl font-bold transition-all flex items-center gap-2 ${
            activeTab === 'PERSONAL'
              ? 'bg-[#a3d1fe] text-[#03082a]'
              : 'bg-[#0b1743] text-[#9ba5bc] hover:text-white'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>Checklist Vestuario Polar 3 Capas ({personalEquip.length})</span>
        </button>
      </div>

      {/* Scientific Equipment View */}
      {activeTab === 'SCIENTIFIC' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {scientificEquip.map((eq) => (
            <div
              key={eq.equipmentId}
              className="p-5 rounded-2xl bg-[#08113a] border border-[#18285f] hover:border-[#293b77] transition-all space-y-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] font-mono text-[#a3d1fe] font-bold">
                      {eq.category}
                    </span>
                    <span className="text-xs text-[#536c84]">· {eq.serialOrAssetRef}</span>
                  </div>
                  <h3 className="text-sm font-bold text-white font-sans">{eq.name}</h3>
                </div>

                <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-[#76b049]/15 text-[#76b049] border border-[#76b049]/30">
                  {eq.condition}
                </span>
              </div>

              <p className="text-xs text-[#9ba5bc] leading-relaxed">{eq.notes}</p>

              <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-[#03092b] border border-[#0f1c4b] text-[11px] text-[#7892ab]">
                <div>
                  Ubicación: <strong className="text-white">{eq.storageLocation}</strong>
                </div>
                <div>
                  Custodio: <strong className="text-white">{eq.assignedTo.split(' ')[0]}</strong>
                </div>
                {eq.calibrationDate && (
                  <div>
                    Calibrado: <strong className="text-[#a3d1fe]">{eq.calibrationDate}</strong>
                  </div>
                )}
                {eq.batteryHealthPct && (
                  <div className="flex items-center gap-1">
                    <BatteryCharging className="w-3.5 h-3.5 text-[#76b049]" />
                    <span>Batería: <strong className="text-[#76b049]">{eq.batteryHealthPct}%</strong></span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between text-xs pt-1 border-t border-[#122052]">
                <span className="flex items-center gap-1.5 text-[#76b049] text-[11px]">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Chequeo Pre-Uso Verificado</span>
                </span>
                <span className="text-[10px] text-[#698199] font-mono">
                  Propiedad: {eq.owner}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Personal Equipment & 3 Layers Checklist */}
      {activeTab === 'PERSONAL' && (
        <div className="p-5 rounded-2xl bg-[#08113a] border border-[#18285f] space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-sm font-bold text-white font-sans">
                Checklist de Indumentaria y Equipo Personal de Terreno
              </h3>
              <p className="text-xs text-[#9ba5bc]">
                Regla STA: Toda prenda debe ser aspirada e inspeccionada en Punta Arenas para evitar introducción de propágulos invasores.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5">
            {personalEquip.map((item) => (
              <div
                key={item.itemId}
                className="p-3.5 rounded-xl bg-[#0a143f] border border-[#1a2a63] hover:border-[#293b77] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded text-[10px] bg-[#101c4c] text-[#a3d1fe] border border-[#22346f] font-mono">
                      {item.layer}
                    </span>
                    <span className="font-bold text-white font-sans">{item.name}</span>
                  </div>
                  <p className="text-[11px] text-[#9ba5bc]">{item.notes}</p>
                </div>

                <div className="flex items-center gap-4 shrink-0">
                  <button
                    onClick={() => togglePacked(item.itemId)}
                    className="flex items-center gap-1.5 text-xs text-[#9ba5bc] hover:text-white transition-colors"
                  >
                    {item.packed ? (
                      <CheckSquare className="w-4 h-4 text-[#76b049]" />
                    ) : (
                      <Square className="w-4 h-4 text-[#576f87]" />
                    )}
                    <span>{item.packed ? 'Empacado' : 'Pendiente'}</span>
                  </button>

                  <button
                    onClick={() => toggleInspected(item.itemId)}
                    className="flex items-center gap-1.5 text-xs text-[#9ba5bc] hover:text-white transition-colors"
                  >
                    {item.inspected ? (
                      <CheckCircle2 className="w-4 h-4 text-[#a3d1fe]" />
                    ) : (
                      <Square className="w-4 h-4 text-[#576f87]" />
                    )}
                    <span>{item.inspected ? 'Inspeccionado' : 'Sin Bio-inspección'}</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
