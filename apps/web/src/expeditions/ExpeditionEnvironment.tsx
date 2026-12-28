import { useState, type ReactNode } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  TreePine,
  CheckCircle2,
  Plane,
  Eye,
  MapPin,
  ArrowLeft,
  XCircle,
  HelpCircle,
} from 'lucide-react';
import {
  SEED_PAC_ENVIRONMENTAL,
  type EnvironmentalCompliance,
  getExpedition,
} from './expeditions-data';

export default function ExpeditionEnvironment(): ReactNode {
  const { expeditionId = 'exp-pac-13' } = useParams();
  const expedition = getExpedition(expeditionId);
  const [envData] = useState<EnvironmentalCompliance>(SEED_PAC_ENVIRONMENTAL);

  const getDroneStatusBadge = (status: EnvironmentalCompliance['droneFlightAuthorization']) => {
    switch (status) {
      case 'APPROVED':
        return (
          <span className="px-3 py-1 rounded-xl bg-[#76b049]/20 text-[#76b049] border border-[#76b049]/40 text-xs font-bold flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            <span>SOBREVUELO AUTORIZADO</span>
          </span>
        );
      case 'PENDING':
        return (
          <span className="px-3 py-1 rounded-xl bg-[#fe972f]/20 text-[#fe972f] border border-[#fe972f]/40 text-xs font-bold flex items-center gap-1.5">
            <HelpCircle className="w-4 h-4" />
            <span>SOLICITUD EN TRÁMITE AMBIENTAL</span>
          </span>
        );
      case 'NOT_AUTHORIZED':
        return (
          <span className="px-3 py-1 rounded-xl bg-[#ee415e]/20 text-[#ee415e] border border-[#ee415e]/40 text-xs font-bold flex items-center gap-1.5">
            <XCircle className="w-4 h-4" />
            <span>VUELO ESTRICTAMENTE PROHIBIDO</span>
          </span>
        );
      case 'NOT_REQUIRED':
      default:
        return (
          <span className="px-3 py-1 rounded-xl bg-[#9ba5bc]/20 text-[#9ba5bc] text-xs font-bold">
            NO REQUERIDO
          </span>
        );
    }
  };

  const biosecurityItems: { key: keyof EnvironmentalCompliance['biosecurityChecklist']; label: string; desc: string }[] = [
    { key: 'boots', label: 'Botas de Desembarco Polar', desc: 'Aspirado de ranuras, lavado en virkon S al 1% y secado.' },
    { key: 'clothing', label: 'Vestuario Técnico y Velcros', desc: 'Inspección de semillas, esporas y restos orgánicos en bolsillos.' },
    { key: 'gearBags', label: 'Mochilas y Maletines Estancos', desc: 'Desinfección de bases y cintas de sujeción exterior.' },
    { key: 'droneCases', label: 'Estuches Peli de Dron y Sensores', desc: 'Limpieza de ruedas, cierres y precinto de bioseguridad.' },
  ];

  const standardDistances = [
    { species: 'Pingüinos en tránsito o descanso costero', min: 5, rule: 'Nunca interponerse entre el animal y la línea de costa o mar abierto.' },
    { species: 'Colonias y pingüineras activas con nidos', min: 15, rule: 'Prohibido acercamiento cercano en época de cría o muda.' },
    { species: 'Focas de Weddell, cangrejeras y elefantes marinos', min: 15, rule: 'Observación en silencio; evitar despertar animales en témpanos.' },
    { species: 'Leopardos marinos y lobos marinos antárticos', min: 50, rule: 'Comportamiento potencialmente reactivo; mantener distancia prudencial.' },
    { species: 'Cetáceos (ballenas jorobadas, rorcuales, orcas)', min: 100, rule: 'Embarcación a velocidad reducida; no cortar derrotas de nado.' },
  ];

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-[#0a143f] border border-[#1b2c66]">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#76b049]/15 text-[#76b049] border border-[#76b049]/30 flex items-center gap-1">
              <TreePine className="w-3 h-3" />
              <span>PROTOCOLO DE MADRID & CUMPLIMIENTO AMBIENTAL</span>
            </span>
            <span className="text-[#9ba5bc] text-xs">
              Expedición: {expedition.title}
            </span>
          </div>
          <h2 className="text-xl font-bold text-white font-sans">
            Gobernanza Ambiental, Áreas Protegidas y Bioseguridad
          </h2>
          <p className="text-xs text-[#9ba5bc] max-w-3xl mt-1">
            Gestión rigurosa de impacto ecológico conforme al Anexo V del Tratado Antártico. Autorizaciones de vuelo de dron, distancias mínimas a megafauna y desinfección cuádruple de instrumental.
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

      {/* Drone Authorization Card */}
      <div className="p-5 rounded-2xl bg-[#08113a] border border-[#18285f] space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <span className="text-xs text-[#9ba5bc] uppercase tracking-wider">
              Control Aéreo Polar
            </span>
            <h3 className="text-base font-bold text-white font-sans flex items-center gap-2">
              <Plane className="w-4 h-4 text-[#a3d1fe]" />
              <span>Autorización de Vuelo para Vehículos Aéreos No Tripulados (UAV / Dron)</span>
            </h3>
          </div>

          <div className="shrink-0">
            {getDroneStatusBadge(envData.droneFlightAuthorization)}
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#03092b] border border-[#101d4d] text-xs text-[#9ba5bc] leading-relaxed">
          <strong className="text-white">REGLA UX AMOH:</strong> El sistema cuenta con soporte para registro de datos de dron (<em>DRONE DATA CAPABLE</em>), pero
          <strong> NINGÚN VUELO PUEDE EJECUTARSE</strong> sin la confirmación oficial del permiso ambiental de la CCO y la anuencia del Capitán del buque. El software bloquea el inicio de misiones aéreas si el estado no es <code>APPROVED</code>.
        </div>
      </div>

      {/* Wildlife Approach Distances & ASPA Areas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Wildlife Distances */}
        <div className="p-5 rounded-2xl bg-[#08113a] border border-[#18285f] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white font-sans flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#71bd25]" />
              <span>Distancias Mínimas Obligatorias a Fauna Silvestre</span>
            </h3>
            <span className="text-[10px] text-[#71bd25] font-bold">CÓDIGO DE ÉTICA SCAR</span>
          </div>

          <div className="space-y-2.5 text-xs">
            {standardDistances.map((item, idx) => (
              <div
                key={idx}
                className="p-3 rounded-xl bg-[#0a143f] border border-[#1a2a63] flex items-center justify-between gap-3"
              >
                <div>
                  <div className="font-bold text-white">{item.species}</div>
                  <div className="text-[11px] text-[#9ba5bc]">{item.rule}</div>
                </div>
                <div className="px-2.5 py-1 rounded-lg bg-[#a3d1fe]/15 text-[#a3d1fe] font-mono font-bold text-xs shrink-0">
                  {item.min} m
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Protected Areas ASPA / ASMA */}
        <div className="p-5 rounded-2xl bg-[#08113a] border border-[#18285f] space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-white font-sans flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#fe972f]" />
              <span>Zonas Antárticas Especialmente Protegidas (ASPA / ASMA)</span>
            </h3>
            <span className="text-[10px] text-[#fe972f] font-bold">PROHIBIDO EL INGRESO SIN PERMISO</span>
          </div>

          <div className="space-y-2.5 text-xs">
            {envData.aspaReferences.map((ref, idx) => (
              <div
                key={idx}
                className="p-3.5 rounded-xl bg-[#0a143f] border border-[#1a2a63] space-y-1.5"
              >
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#fe972f]/15 text-[#fe972f] border border-[#fe972f]/30">
                    PROTEGIDO
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#76b049]/20 text-[#76b049]">
                    CONSULTADO EN MATRIZ
                  </span>
                </div>
                <div className="font-bold text-white">{ref}</div>
                <div className="text-[11px] text-[#9ba5bc]">
                  Revisión obligatoria de coordenadas geográficas en el DuckDB Spatial local antes de desembarco.
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Biosecurity 4-Step Checklist */}
      <div className="p-5 rounded-2xl bg-[#08113a] border border-[#18285f] space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white font-sans flex items-center gap-2">
            <TreePine className="w-4 h-4 text-[#a3d1fe]" />
            <span>Protocolo de Bioseguridad Cuádruple (CLEAN · DISINFECT · INSPECT · CONFIRMED)</span>
          </h3>
          <span className="text-xs text-[#9ba5bc]">
            Responsable: Coordinador Ambiental PAC
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {biosecurityItems.map((item) => (
            <div
              key={item.key}
              className="p-3.5 rounded-xl bg-[#0a143f] border border-[#1a2a63] flex items-center justify-between gap-3"
            >
              <div>
                <div className="font-bold text-white">{item.label}</div>
                <div className="text-[11px] text-[#7892ab]">{item.desc}</div>
              </div>

              <span className="px-2.5 py-1 rounded-lg bg-[#76b049]/15 text-[#76b049] border border-[#76b049]/30 font-mono font-bold text-xs shrink-0 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>{envData.biosecurityChecklist[item.key]}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
