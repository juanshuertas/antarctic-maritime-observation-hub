import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Shield, Anchor, Globe } from 'lucide-react';

export default function ContextPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-[#03082a] text-[#f1f3f9] font-sans flex flex-col">
      <header className="h-16 border-b border-[#121f51] bg-[#070f36] px-6 sm:px-8 flex items-center justify-between sticky top-0 z-50">
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/observatory')}
            className="flex items-center gap-2 text-xs font-mono text-[#9ba5bc] hover:text-[#8cc7fe] transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver al Observatorio</span>
          </button>
          <div className="h-4 w-px bg-[#1f306b]" />
          <div className="flex items-center gap-2">
            <span className="font-bold text-base text-white tracking-wide">
              Contexto Estratégico & Marco Polar
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#bdc4d2]/10 text-[#bdc4d2] border border-[#bdc4d2]/30 font-semibold">
              STRATEGIC GOVERNANCE
            </span>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full p-6 sm:p-8 flex flex-col gap-6">
        <div>
          <h1 className="text-2xl font-bold text-white mb-1">
            Gobernanza Polar, Tratado Antártico y Oceanopolítica
          </h1>
          <p className="text-sm text-[#9ba5bc] max-w-2xl leading-relaxed">
            Fundamentos geopolíticos, jurídicos y estratégicos que rigen la observación marítima
            y la investigación científica en el continente blanco y el Océano Austral.
          </p>
        </div>

        <div className="space-y-6">
          <div className="p-6 rounded-2xl bg-[#070f36] border border-[#18275e]">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-8 h-8 rounded-lg bg-[#6fb3f3]/20 text-[#6fb3f3] flex items-center justify-center">
                <Globe className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-white">Sistema del Tratado Antártico (STA)</h2>
            </div>
            <p className="text-xs text-[#9ba5bc] leading-relaxed">
              Firmado en Washington en 1959, el Tratado Antártico consagra el continente exclusivamente
              para fines pacíficos y la libertad de investigación científica, congelando todas las
              reclamaciones de soberanía territorial (Artículo IV). AMOH se alinea con este principio
              garantizando el acceso abierto a la información ambiental.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-[#070f36] border border-[#18275e]">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-8 h-8 rounded-lg bg-[#a8d887]/20 text-[#a8d887] flex items-center justify-center">
                <Shield className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-white">Protocolo de Madrid sobre Protección Ambiental</h2>
            </div>
            <p className="text-xs text-[#9ba5bc] leading-relaxed">
              Designa a la Antártida como «reserva natural consagrada a la paz y a la ciencia» y prohíbe
              de manera indefinida toda actividad relacionada con los recursos minerales, excepto la
              investigación científica. Exige evaluaciones de impacto ambiental (EIA) para todas las
              expediciones y actividades turísticas u operativas.
            </p>
          </div>

          <div className="p-6 rounded-2xl bg-[#070f36] border border-[#18275e]">
            <div className="flex items-center gap-3 mb-3">
              <div className="w-8 h-8 rounded-lg bg-[#fec945]/20 text-[#fec945] flex items-center justify-center">
                <Anchor className="w-4 h-4" />
              </div>
              <h2 className="text-base font-bold text-white">
                Doctrina Oceanopolítica & CODENAL (Colombia en la Antártida)
              </h2>
            </div>
            <p className="text-xs text-[#9ba5bc] leading-relaxed">
              La proyección bioceánica y antártica de Colombia se fundamenta en la conexión oceanográfica
              entre el Pacífico Tropical Oriental y el Océano Austral (El Niño-Oscilación del Sur).
              A través del Programa Antártico Colombiano (PAC) y el Comando General de las Fuerzas Militares /
              CODENAL, se impulsa la soberanía basada en el conocimiento, la hidrografía polar y el monitoreo
              marítimo estratégico con plataformas científicas nacionales.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
