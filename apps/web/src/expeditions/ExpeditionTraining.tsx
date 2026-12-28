import { useState, type ReactNode } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  Award,
  CheckCircle2,
  BookOpen,
  Building,
  Calendar,
  ArrowLeft,
  Sparkles,
} from 'lucide-react';
import {
  SEED_PAC_COURSE,
  type PreAntarcticCourseRecord,
  getExpedition,
} from './expeditions-data';

export default function ExpeditionTraining(): ReactNode {
  const { expeditionId = 'exp-pac-13' } = useParams();
  const expedition = getExpedition(expeditionId);
  const [course] = useState<PreAntarcticCourseRecord>(SEED_PAC_COURSE);

  const completedHours = course.topics
    .filter((t) => t.completed)
    .reduce((acc, curr) => acc + curr.hours, 0);

  const totalHours = course.topics.reduce((acc, curr) => acc + curr.hours, 0);

  const avgScore =
    course.topics.reduce((acc, curr) => acc + (curr.evaluationScore || 0), 0) /
    course.topics.length;

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-5 rounded-2xl bg-[#0a143f] border border-[#1b2c66]">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#e133a6]/15 text-[#e133a6] border border-[#e133a6]/30 flex items-center gap-1">
              <Award className="w-3 h-3" />
              <span>CAPACITACIÓN CIENTÍFICA POLAR OFICIAL</span>
            </span>
            <span className="text-[#9ba5bc] text-xs">
              Expedición: {expedition.title}
            </span>
          </div>
          <h2 className="text-xl font-bold text-white font-sans">
            Curso Pre-Antártico Nacional (12 Módulos Obligatorios)
          </h2>
          <p className="text-xs text-[#9ba5bc] max-w-3xl mt-1">
            Certificación exigida por el Protocolo al Tratado Antártico y la Comisión Colombiana del Océano.
            Capacitación integral en bioseguridad, supervivencia polar, ética y legislación internacional.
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

      {/* Course Credential Spotlight Card */}
      <div className="p-6 rounded-2xl bg-gradient-to-r from-[#111f50] via-[#0c1845] to-[#060e35] border border-[#e133a6]/40 relative overflow-hidden">
        <div className="absolute right-0 top-0 w-96 h-96 bg-[#e133a6]/5 rounded-full blur-3xl pointer-events-none" />

        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-0.5 rounded-full bg-[#76b049]/20 text-[#76b049] text-xs font-bold border border-[#76b049]/40 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>CERTIFICACIÓN EMITIDA</span>
              </span>
              <span className="text-xs text-[#9ba5bc]">
                Registro Oficial: <strong className="text-white">{course.certificateNumber}</strong>
              </span>
            </div>

            <h3 className="text-lg sm:text-xl font-bold text-white font-sans">
              {course.edition}
            </h3>

            <p className="text-xs text-[#9ba5bc] max-w-2xl leading-relaxed">
              Expedicionario: <strong className="text-white">{course.userName}</strong>. Acreditado formalmente por la Comisión Colombiana del Océano y la Escuela Naval Almirante Padilla tras superar los 12 módulos técnicos y operacionales.
            </p>

            <div className="flex flex-wrap items-center gap-5 text-xs text-[#7892ab] pt-1">
              <span className="flex items-center gap-1.5">
                <Building className="w-3.5 h-3.5 text-[#e133a6]" />
                <span>{course.institution}</span>
              </span>
              <span className="flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#fe972f]" />
                <span>Emitido: 28 de Agosto, 2026</span>
              </span>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-[#060d33] border border-[#1b2c66] flex flex-col items-center justify-center text-center gap-2 shrink-0 min-w-[220px]">
            <div className="text-3xl font-bold text-[#a3d1fe] font-mono">
              {avgScore.toFixed(1)} / 100
            </div>
            <div className="text-[11px] text-[#9ba5bc]">
              Promedio General de Evaluación
            </div>
            <div className="text-[10px] text-[#76b049] font-bold">
              {completedHours} de {totalHours} horas completadas (100%)
            </div>
            <Link
              to="/passport/credentials"
              className="mt-2 w-full px-3 py-1.5 rounded-lg bg-[#e133a6]/20 hover:bg-[#e133a6]/30 border border-[#e133a6]/50 text-xs font-bold text-[#faaad5] transition-colors flex items-center justify-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Ver en Pasaporte AMOH</span>
            </Link>
          </div>
        </div>
      </div>

      {/* 12 Official Topics Grid */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white font-sans flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-[#e133a6]" />
            <span>Módulos de Capacitación y Evaluación ({course.topics.length})</span>
          </h3>
          <span className="text-xs text-[#9ba5bc]">
            Normado por SCAR / Protocolo de Madrid
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {course.topics.map((t, idx) => (
            <div
              key={t.topicId}
              className="p-4 rounded-xl bg-[#0a143f] border border-[#1b2c66] hover:border-[#304b65] transition-colors flex items-start justify-between gap-3"
            >
              <div className="space-y-1 flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-mono text-[#e133a6] font-bold">
                    MÓDULO {String(idx + 1).padStart(2, '0')}
                  </span>
                  <span className="text-xs text-[#526b83]">· {t.hours} horas</span>
                </div>
                <h4 className="text-xs font-bold text-white font-sans leading-snug">
                  {t.title}
                </h4>
                {t.completedAt && (
                  <div className="text-[10px] text-[#7892ab]">
                    Aprobado el {t.completedAt}
                  </div>
                )}
              </div>

              <div className="shrink-0 flex flex-col items-end gap-1">
                <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-[#76b049]/15 text-[#76b049] border border-[#76b049]/30 flex items-center gap-1">
                  <CheckCircle2 className="w-3 h-3" />
                  <span>Aprobado</span>
                </span>
                {t.evaluationScore && (
                  <span className="text-[11px] font-mono text-[#a3d1fe] font-bold">
                    {t.evaluationScore} pts
                  </span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
