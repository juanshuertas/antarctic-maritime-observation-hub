// SPDX-License-Identifier: AGPL-3.0-or-later
import { LOOP_SECONDS, PALETTES } from './scene.js';
const safe = v => JSON.stringify(v).replaceAll('<', '\\u003c'), tag = (id, v) => `<script id="${id}" type="application/json">${safe(v)}</script>`;
/** Obra autónoma en un solo HTML: receta, datos y código, sin red. */
export const pieceHtml = (template, code, recipe, data, exp) => template.replace('<!--CONTROLS-->', '').replace('<!--DATA-->', () => tag('recipe', recipe) + tag('data-' + recipe.region, data) + (exp ? tag('exp-data', exp) : '')).replace('/*BUNDLE*/', () => code);
export const sourcesOf = (data, exp) => [...data.sources.filter(s => !exp?.wind || !/Viento|Corriente/.test(s.layer)), ...(exp?.wind ? [{ ...exp.wind_source, time: `${exp.wind[0].time} a ${exp.wind.at(-1).time}` }] : [])];
export function metadata(r, data, exp, extra = {}) {
  const trait = (trait_type, value) => ({ trait_type, value }), s = data.stats, title = exp ? `${exp.name}${exp.season ? ` · ${exp.season}` : ''}` : data.name;
  return { name: `${title} · ${PALETTES[r.palette].name}`, description: `Obra generativa 4D hecha con datos reales. Una vuelta dura ${LOOP_SECONDS} segundos. No es un mapa para navegar.${exp ? ' Obra independiente: no es un producto oficial del Programa Antártico Colombiano.' : ''}`, image: 'cover.png', animation_url: 'piece.html',
    attributes: [trait('Región', data.name), trait('Paleta', PALETTES[r.palette].name), trait('Semilla', r.seed), trait('Trazos', r.splat_count), trait('Anisotropía', r.anisotropy), trait('Disolución', r.dissolve_amount), trait('Punto más hondo (m)', s.min_relief_m), trait('Exageración vertical', `${data.vertical_exaggeration}×`),
      ...(exp ? [trait('Expedición', exp.name), exp.season && trait('Temporada', exp.season), exp.ship && trait('Buque', exp.ship), exp.projects && trait('Proyectos', exp.projects), exp.researchers && trait('Investigadores', exp.researchers), exp.stations?.length && trait('Estaciones con coordenada', exp.stations.length), exp.wind && trait('Viento máximo ERA5 (m/s)', Math.max(...exp.wind.map(w => w.max_ms)))].filter(Boolean) : [trait('Semana', r.week_iso), trait('Corriente media (m/s)', s.mean_current_ms), trait('Viento máximo (m/s)', s.max_wind_ms)])],
    properties: { recipe: r, standard: 'ERC-721 / ERC-1155', sources: sourcesOf(data, exp), ...(exp ? { expedition_sources: exp.sources } : {}), video_to_mp4: 'ffmpeg -i loop.webm -c:v libx264 -crf 17 -pix_fmt yuv420p -movflags +faststart loop.mp4', ...extra } };
}
/** Placa de sala: título y datos en la esquina, dibujados sobre una copia de la imagen. */
export function plaque(source, title, lines, ink) {
  const c = document.createElement('canvas'), w = c.width = source.width, h = c.height = source.height, x = c.getContext('2d'), u = Math.min(w, h) / 1000, m = 62 * u; x.drawImage(source, 0, 0); x.fillStyle = ink; x.textBaseline = 'alphabetic';
  const rows = lines.length; x.font = `600 ${30 * u}px system-ui, sans-serif`; x.fillText(title, m, h - m - rows * 26 * u - 8 * u, w - 2 * m); x.font = `${18.5 * u}px system-ui, sans-serif`; x.globalAlpha = .78; lines.forEach((l, i) => x.fillText(l, m, h - m - (rows - 1 - i) * 26 * u, w - 2 * m)); return c;
}
