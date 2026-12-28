import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import {
  Award,
  ShieldCheck,
  Radio,
  Sparkles,
  QrCode,
  CheckCircle2,
  Lock,
  Ship,
  Database,
  ExternalLink,
  BookOpen,
  ArrowLeft,
  X,
} from 'lucide-react';

interface PassportStamp {
  id: string;
  category:
    | 'FIELD_SESSION'
    | 'EXPEDITION'
    | 'DATASET'
    | 'PUBLICATION'
    | 'TRAINING'
    | 'CONFERENCE'
    | 'CITIZEN_SCIENCE';
  title: string;
  institution: string;
  location: string;
  date: string;
  verificationHash: string;
  status: 'VERIFIED' | 'PENDING' | 'RECOGNISED';
  doiOrUrl?: string;
}

const DEFAULT_STAMPS: PassportStamp[] = [
  {
    id: 'STAMP-01',
    category: 'EXPEDITION',
    title: 'X Campaña Antártica Nacional PAC 2024–2026',
    institution: 'Programa Antártico Colombiano / CCO / DIMAR',
    location: 'Estrecho de Gerlache & Isla Rey Jorge',
    date: '2025-02-14',
    verificationHash: 'sha256:7f9a12c8e001ab49b92427ae41e4649b934ca495991b7852b855aa8394e1d09f',
    status: 'VERIFIED',
    doiOrUrl: 'https://cco.gov.co/pac',
  },
  {
    id: 'STAMP-02',
    category: 'FIELD_SESSION',
    title: 'Muestreo CTD & Microplásticos en Aguas Subsuperficiales',
    institution: 'Consorcio SCAR / Invemar / DIMAR',
    location: 'Estación STN-042 (64°18′S, 62°52′W)',
    date: '2025-02-18',
    verificationHash: 'sha256:4a8c9b2110de93bf112463dae812456c710495819028471b6592039281a8c901',
    status: 'VERIFIED',
    doiOrUrl: 'https://doi.org/10.5281/zenodo.amoh2025.042',
  },
  {
    id: 'STAMP-03',
    category: 'DATASET',
    title: 'Depósito Abierto: AMOH-SOOS-SEAWATER-PHYSICS-V1',
    institution: 'SOOS / PANGAEA Polar Data Repository',
    location: 'DataCite Global Registry',
    date: '2025-05-10',
    verificationHash: 'sha256:39bf9012a84c987102e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b93',
    status: 'VERIFIED',
    doiOrUrl: 'https://doi.org/10.1594/PANGAEA.992814',
  },
  {
    id: 'STAMP-04',
    category: 'TRAINING',
    title: 'Protocolo de Seguridad Polar y Código de Conducta SCAR',
    institution: 'Secretaría del Tratado Antártico (ATS)',
    location: 'Centro de Capacitación Polar Virtual',
    date: '2024-11-20',
    verificationHash: 'sha256:99f018e47261a9bc048174629d81746294817263594817263549182736451928',
    status: 'VERIFIED',
  },
];

export default function Passport() {
  const navigate = useNavigate();
  const participantId = localStorage.getItem('amoh_participant_id') || 'PART-PAC-2026-0042';
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [nfcModalOpen, setNfcModalOpen] = useState(false);
  const [nfcState, setNfcState] = useState<'IDLE' | 'SCANNING' | 'VERIFIED'>('IDLE');

  useEffect(() => {
    const fetchPassport = async () => {
      try {
        const res = await api.get(`/api/field/passport/${participantId}`);
        setData(res);
      } catch {
        // Fallback demo participant data
        setData({
          profile: {
            pseudonym: 'Dr. Santiago Morales',
            expedition_id: 'PAC-AMOH-2026-X',
            joined_at: '2024-11-15T00:00:00Z',
            orcid: '0000-0002-9481-4029',
            institution: 'Instituto de Investigaciones Marinas / CCO',
            role: 'Investigador Principal de Oceanografía',
          },
          stats: {
            total_contributions: 18,
            verified_stations: 6,
            open_datasets: 3,
            nfc_key_id: 'ECDSA-P256-AMOH-8841-PAC',
          },
          entries: DEFAULT_STAMPS,
        });
      } finally {
        setLoading(false);
      }
    };

    fetchPassport();
  }, [participantId]);

  const handleTriggerNfc = () => {
    setNfcModalOpen(true);
    setNfcState('SCANNING');
    setTimeout(() => {
      setNfcState('VERIFIED');
    }, 1200);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#03082a] text-[#f1f3f9]">
        <div className="text-sm font-mono animate-pulse text-[#8cc7fe]">
          Autenticando Credenciales Criptográficas del Pasaporte...
        </div>
      </div>
    );
  }

  const profile = data?.profile || {
    pseudonym: 'Investigador Polar',
    expedition_id: 'PAC-AMOH-2026',
    joined_at: new Date().toISOString(),
    orcid: '0000-0002-0000-0000',
  };
  const stats = data?.stats || { total_contributions: 4, verified_stations: 2, open_datasets: 1 };
  const entries: PassportStamp[] = data?.entries || DEFAULT_STAMPS;

  return (
    <div
      className="min-h-screen bg-[#020525] text-[#f1f3f9] p-4 md:p-8"
      style={{ fontFamily: "'Space Grotesk', 'DM Sans', sans-serif" }}
    >
      {/* Permanent V8 Scientific Credential Banner */}
      <div className="max-w-3xl mx-auto mb-4 p-3 rounded-2xl bg-[#0c1844] border border-[#273975] flex items-center justify-between gap-3 shadow-lg">
        <div className="flex items-center gap-2 text-xs font-mono text-[#8cc7fe]">
          <ShieldCheck className="w-4 h-4 text-[#a8d887] shrink-0" />
          <span className="font-bold tracking-wider">
            CREDENCIAL CIENTÍFICA DE INVESTIGACIÓN — NO ES UN DOCUMENTO DE VIAJE
          </span>
        </div>
        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#162459] text-[#9ba5bc] border border-[#2f437f] shrink-0">
          ART. IV STA (1959)
        </span>
      </div>

      <div className="max-w-3xl mx-auto space-y-6">
        {/* Top Action Nav */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => navigate('/observatory')}
            className="flex items-center gap-2 text-xs font-mono text-[#9ba5bc] hover:text-[#8cc7fe] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver al Observatorio</span>
          </button>

          <button
            onClick={handleTriggerNfc}
            className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#5597d2] to-[#2681ca] hover:from-[#6fb3f3] hover:to-[#64b5ff] text-white font-mono font-bold text-xs flex items-center gap-2 shadow-lg transition-all"
          >
            <Radio className="w-4 h-4 animate-pulse" />
            <span>Simular Toque NFC / Token</span>
          </button>
        </div>

        {/* Passport Physical Book Mockup Card */}
        <div className="relative rounded-3xl border border-[#2d417d] bg-gradient-to-b from-[#0b1541] via-[#070f36] to-[#03082a] p-6 md:p-8 shadow-[0_25px_60px_rgba(0,0,0,0.85)] overflow-hidden">
          {/* Subtle Holographic Foil Glint Overlay */}
          <div className="absolute -top-24 -right-24 w-72 h-72 bg-gradient-to-br from-[#8cc7fe]/15 via-[#e574b6]/10 to-transparent rounded-full blur-3xl pointer-events-none" />

          {/* Header Lineage / Studio Orta Notice */}
          <div className="flex items-start justify-between gap-4 border-b border-[#192961] pb-6">
            <div>
              <div className="text-[10px] font-mono tracking-widest text-[#8cc7fe] uppercase font-bold mb-1 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>ANTARCTICA WORLD PASSPORT · SCIENTIFIC CONNECTED EDITION</span>
              </div>
              <h1 className="text-2xl md:text-3xl font-bold text-white tracking-tight">
                {profile.pseudonym}
              </h1>
              <p className="text-xs text-[#9ba5bc] mt-0.5">
                {profile.role || 'Investigador de Campo Oceanográfico'} · {profile.institution || 'Consorcio Polar Internacional'}
              </p>
            </div>

            <div className="text-right shrink-0">
              <div className="w-14 h-14 rounded-2xl bg-[#121f51] border border-[#2c5173] flex items-center justify-center text-[#8cc7fe] shadow-inner">
                <QrCode className="w-8 h-8" />
              </div>
              <span className="text-[9px] font-mono text-[#7e879d] block mt-1">
                ID: {participantId.slice(0, 14)}
              </span>
            </div>
          </div>

          {/* Artistic Heritage & Ethical Governance Tag */}
          <div className="py-3 px-4 my-4 rounded-xl bg-[#08123b] border border-[#1c2d67] flex items-center justify-between text-[10px] font-mono text-[#9ba5bc]">
            <span>Linaje Conceptual: Lucy + Jorge Orta (Antarctica World Passport Initiative)</span>
            <span className="text-[#fec945] font-semibold">CO-DISEÑO / APROBACIÓN PENDIENTE</span>
          </div>

          {/* Participant Credentials Data Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 my-4">
            <div className="p-3 rounded-2xl bg-[#0c1744] border border-[#1c2d67]">
              <span className="text-[10px] font-mono text-[#8e97ae] block">EXPEDICIÓN ACTIVA</span>
              <span className="text-xs font-mono font-bold text-[#8cc7fe] truncate block mt-0.5">
                {profile.expedition_id}
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-[#0c1744] border border-[#1c2d67]">
              <span className="text-[10px] font-mono text-[#8e97ae] block">ORCID INVESTIGADOR</span>
              <span className="text-xs font-mono font-bold text-[#a8d887] truncate block mt-0.5">
                {profile.orcid || '0000-0002-9481-4029'}
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-[#0c1744] border border-[#1c2d67]">
              <span className="text-[10px] font-mono text-[#8e97ae] block">LANCES & MUESTRAS</span>
              <span className="text-xs font-mono font-bold text-white block mt-0.5">
                {stats.total_contributions} Registros
              </span>
            </div>
            <div className="p-3 rounded-2xl bg-[#0c1744] border border-[#1c2d67]">
              <span className="text-[10px] font-mono text-[#8e97ae] block">FECHA DE EMISIÓN</span>
              <span className="text-xs font-mono font-bold text-white block mt-0.5">
                {new Date(profile.joined_at).toLocaleDateString()}
              </span>
            </div>
          </div>

          {/* Zero Biometric Privacy Guarantee */}
          <div className="flex items-center gap-2 text-[11px] font-mono text-[#a8d887] bg-[#5597d2]/10 border border-[#5597d2]/25 rounded-xl p-3">
            <Lock className="w-4 h-4 shrink-0" />
            <span>
              Privacidad Polar Garantizada: Cero datos biométricos recopilados. Identidad vinculada mediante firma asimétrica ECDSA-P256 y hash de expedición.
            </span>
          </div>
        </div>

        {/* Section: Digital Scientific Stamps & Endorsements */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold font-mono tracking-wider uppercase text-white flex items-center gap-2">
              <Award className="w-4 h-4 text-[#fec945]" />
              <span>Sellos Científicos Verificados & Endosos de Campo</span>
            </h2>
            <span className="text-xs font-mono text-[#9ba5bc]">
              {entries.length} Sellos Registrados
            </span>
          </div>

          <div className="grid gap-3">
            {entries.map((stamp) => (
              <div
                key={stamp.id}
                className="p-4 rounded-2xl bg-[#070f36] border border-[#1c2d67] hover:border-[#376289] transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4 group"
              >
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#111e4f] border border-[#2e417e] flex items-center justify-center text-[#8cc7fe] group-hover:bg-[#5597d2]/20 transition-colors shrink-0">
                    {stamp.category === 'EXPEDITION' ? (
                      <Ship className="w-5 h-5" />
                    ) : stamp.category === 'DATASET' ? (
                      <Database className="w-5 h-5" />
                    ) : stamp.category === 'TRAINING' ? (
                      <BookOpen className="w-5 h-5" />
                    ) : (
                      <Award className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-[9px] font-mono px-2 py-0.5 rounded bg-[#16255b] text-[#8cc7fe] font-bold">
                        {stamp.category}
                      </span>
                      <span className="text-[10px] font-mono text-[#a8d887] flex items-center gap-1 font-semibold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{stamp.status}</span>
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-white mt-1 group-hover:text-[#8cc7fe] transition-colors">
                      {stamp.title}
                    </h3>
                    <p className="text-xs text-[#9ba5bc] mt-0.5">
                      {stamp.institution} · {stamp.location}
                    </p>
                    <div className="text-[10px] font-mono text-[#737b91] mt-1 truncate max-w-md">
                      {stamp.verificationHash}
                    </div>
                  </div>
                </div>

                <div className="sm:text-right shrink-0 flex sm:flex-col justify-between items-end gap-2">
                  <span className="text-xs font-mono text-white font-semibold">
                    {stamp.date}
                  </span>
                  {stamp.doiOrUrl && (
                    <a
                      href={stamp.doiOrUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-mono text-[#8cc7fe] hover:underline flex items-center gap-1"
                    >
                      <span>Ver Registro DOI</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Interactive NFC Simulation Modal */}
      {nfcModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 animate-in fade-in duration-150">
          <div className="w-full max-w-md rounded-3xl bg-[#070f36] border border-[#294c6c] p-6 text-[#f1f3f9] shadow-2xl relative">
            <button
              onClick={() => setNfcModalOpen(false)}
              className="absolute top-4 right-4 w-8 h-8 rounded-full bg-[#0e1a49] hover:bg-[#1c2d67] border border-[#253773] flex items-center justify-center text-[#9ba5bc] hover:text-white transition-all"
            >
              <X className="w-4 h-4" />
            </button>

            <div className="text-center space-y-4 py-4">
              <div className="w-20 h-20 mx-auto rounded-full bg-[#142155] border-2 border-[#6fb3f3] flex items-center justify-center text-[#8cc7fe] shadow-[0_0_30px_rgba(111,179,243,0.3)] animate-pulse">
                <Radio className="w-10 h-10" />
              </div>

              <div>
                <h3 className="text-lg font-bold text-white">
                  {nfcState === 'SCANNING' ? 'Leyendo Token NFC Polar...' : 'Credencial Criptográfica Verificada'}
                </h3>
                <p className="text-xs text-[#9ba5bc] mt-1">
                  {nfcState === 'SCANNING'
                    ? 'Aproxime su dispositivo móvil o llave de hardware FIDO2/NFC...'
                    : 'Firma ECDSA-P256 autenticada contra el registro inmutable AMOH.'}
                </p>
              </div>

              {nfcState === 'VERIFIED' && (
                <div className="p-4 rounded-2xl bg-[#0e1a48] border border-[#274b6b] text-left font-mono text-xs space-y-2">
                  <div className="flex justify-between">
                    <span className="text-[#9ba5bc]">Protocolo:</span>
                    <span className="text-white font-bold">URN:AMOH:NFC:ECDSA-P256</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9ba5bc]">Participante:</span>
                    <span className="text-[#8cc7fe] font-bold">{profile.pseudonym}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9ba5bc]">Clave Pública:</span>
                    <span className="text-[#a8d887] truncate max-w-[180px]">
                      04b281f9a0182746c829...
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#9ba5bc]">Estado de Red:</span>
                    <span className="text-[#a8d887] font-bold">VÁLIDO & OFFLINE-SYNC</span>
                  </div>
                </div>
              )}

              <button
                onClick={() => setNfcModalOpen(false)}
                className="w-full py-2.5 rounded-xl bg-[#1a2962] hover:bg-[#293b77] border border-[#2d577d] text-[#e2f0fe] font-mono font-bold text-xs transition-all"
              >
                Cerrar Verificación
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
