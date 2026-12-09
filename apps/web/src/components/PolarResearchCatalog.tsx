import { findPolarRepositories, polarBaseline } from '../lib/polar-research-layers';

const number = new Intl.NumberFormat('es', { maximumFractionDigits: 2 });

export default function PolarResearchCatalog({ query }: { query: string }) {
  const repositories = findPolarRepositories(query);
  if (!repositories.length) return null;

  return (
    <details open={query ? true : undefined} className="rounded-lg border border-sky-400/20 bg-[#071721] text-[#b9ccd3]">
      <summary className="cursor-pointer px-2.5 py-2 text-xs font-semibold">Modelos y herramientas polares</summary>
      <div className="space-y-2 px-2.5 pb-2.5 text-xs">
        <ul className="space-y-2">
          {repositories.map(({ name, url, role, status }) => (
            <li key={name}>
              <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-sky-300 hover:underline">
                {name}
              </a>
              <span> · {role}</span>
              <p>{status}</p>
            </li>
          ))}
        </ul>
        {!query && (
          <details className="border-t border-sky-400/20 pt-2">
            <summary className="cursor-pointer font-semibold">Referencia OSI-438 · {polarBaseline.source.date}</summary>
            <p className="my-1">Persistencia retrospectiva. El MAE se expresa en puntos porcentuales. IoU del hielo con concentración ≥15 %.</p>
            <ul>
              {polarBaseline.scores.map((score) => (
                <li key={score.lead_days}>
                  +{score.lead_days} d · {number.format(score.paired_cells)} celdas · MAE {number.format(score.mae_percentage_points)}
                  {' · IoU '}{score.ice_iou == null ? '—' : number.format(score.ice_iou)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </details>
  );
}
