// SPDX-License-Identifier: AGPL-3.0-or-later
// El estante de fotos: las de Unsplash de public/revista/fotos/ y las que ya eran de OLEA (relieve propio y fotos del
// fondo del mar de Weddell, CC BY 4.0). Rutas desde la raíz pública.
import type { Photo } from './edition-kit';
interface Site { id: string; name: string; citation: string; url: string; shots: { image: string; depth_m: number }[] }
export function photoShelf(index: Photo[], seabed: { sites: Site[] }): Photo[] {
  const own: Photo = { archivo: 'data/science/antartida_sin_hielo.webp', tema: 'fondo', autor: 'OLEA, con datos de IBCSO v2 y BedMachine', enlace: 'https://doi.org/10.1594/PANGAEA.937574', leyenda: 'El continente sin hielo y el mar sin agua', pre: 'Relieve' };
  const deep = [[2, 11], [0, 12], [1, 3]].flatMap(([s, i]) => { const q = seabed.sites[s], x = q?.shots[i]; return x ? [{ archivo: `data/science/seabed/${q.id}/${x.image}`, tema: 'fondo', autor: 'Purser et al. 2021, PANGAEA, CC BY 4.0', enlace: q.url, leyenda: `Mar de Weddell, a ${Math.round(x.depth_m)} metros` } as Photo] : []; });
  const hidden: Photo = { ...own, tema: 'hallazgos', leyenda: 'La Antártida sin su hielo: lo que ve el radar', pre: 'Relieve' };
  return [...index.map(p => ({ ...p, archivo: `revista/fotos/${p.archivo}` })), own, hidden, ...deep].sort((a, b) => Number(b === own) - Number(a === own));
}
