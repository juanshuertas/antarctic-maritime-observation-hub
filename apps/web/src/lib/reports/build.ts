// SPDX-License-Identifier: AGPL-3.0-or-later
// Reportes de una zona a partir de lo que está cargado en el mapa. Nada se estima ni se completa:
// un dato que falta aparece como hueco. Sin servidor ni dependencias externas.
import { toPolar } from '../polar-smoc-field';
import { GLYPHS, rampCss, type Catalog, type CatalogLayer } from '../living/catalog';
import { distanceToShape, showKey, showValue, type Loaded, type Props } from '../living/store';
import { geodesic, sha256 } from './geodesy';

export type LonLat = [number, number];
export type ReportKind = 'operational' | 'audit' | 'data';
export interface Area { id: string; name: string; ring: LonLat[] }
export interface Condition { name: string; value: string; source: string }
export interface Track { layer: CatalogLayer; title: string; props: Props; lon: number; lat: number }
export interface Scene {
  kind: ReportKind; area: Area; institution: string; author: string; catalog: Catalog; on: string[]; loaded: Map<string, Loaded>; times: Record<string, string>; status: Record<string, string>;
  crs?: string; tracks: Track[]; feeds: { name: string; status: string }[]; conditions: Condition[]; image: string; query: string; layerId: string;
}
export const NOTICE = 'No apto para navegación directa ni para decisiones de seguridad. Incluye datos modelados, archivados y de baja resolución. Consulte cartas y avisos oficiales.';

/** Rectángulo en grados con los paralelos partidos cada 2°, para que el borde siga la curva real. */
const box = (w: number, e: number, s: number, n: number): LonLat[] => {
  const k = Math.ceil((e - w) / 2), row = (lat: number) => Array.from({ length: k + 1 }, (_, i): LonLat => [w + (e - w) * i / k, lat]);
  return [...row(n), ...row(s).reverse()];
};
export const AREAS: Area[] = [
  { id: 'peninsula', name: 'Península Antártica y Livingston', ring: box(-76, -50, -69.5, -60) },
  { id: 'ross', name: 'Mar de Ross', ring: box(160, 210, -78.6, -66) },
  { id: 'weddell', name: 'Mar de Weddell', ring: box(-60, -10, -78, -62) },
  { id: 'treaty', name: 'Todo al sur de 60° S', ring: box(-180, 180, -90, -60).slice(0, 180) },
];

const plane = (ring: LonLat[]) => ring.map(q => toPolar(q[0], q[1]));
/** ¿Está el punto (plano EPSG:3031) dentro del polígono? */
const within = (p: [number, number][], x: number, y: number) => {
  let hit = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
  return hit;
};
export const inside = (ring: LonLat[], lon: number, lat: number) => within(plane(ring), ...toPolar(lon, lat));

export interface LayerSummary { id: string; name: string; kind: string; feed: string; freshness: string; scale: string; source?: string; license?: string; time?: string; unit?: string; count: number | null; min?: number; max?: number; mean?: number; sha256?: string; file?: string; gap?: string; domain: string; vertical_exaggeration: string; loaded: boolean }
export interface Report {
  schema: 'olea-report-1'; kind: ReportKind; generated_utc: string; institution: string; author?: string; area: { name: string; ring_wgs84: LonLat[]; north_south_km: number | null; east_west_km: number | null };
  geodesy: string; map_projection: string; vertical_exaggeration: string; notice: string; conditions: Condition[]; feeds: { name: string; status: string }[]; layers: LayerSummary[];
  tracks: { name: string; type: string; lat: number; lon: number; time?: string; source: string; nearest_station?: string; nearest_station_km?: number }[]; records?: { layer: string; count: number; fields: string[] }; attribution: string[];
}

export const rowsIn = (l: Loaded, ring: LonLat[]) => {
  const p = plane(ring);
  if (!l.shapes.length) return l.rows.filter(r => within(p, r.x, r.y));
  const xs = p.map(q => q[0]), ys = p.map(q => q[1]), [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  // Una línea o un área cuenta si algún vértice cae dentro o si el borde de la zona la toca.
  return l.shapes.filter(s => !(s.box[2] < x0 || s.box[0] > x1 || s.box[3] < y0 || s.box[1] > y1)
    && (s.rings.some(r => { for (let i = 0; i < r.length; i += 2) if (within(p, r[i], r[i + 1])) return true; return false; }) || p.some(q => distanceToShape(s, q[0], q[1], 1000) < 1000))).map(s => l.rows[s.row]);
};

export function buildReport(s: Scene): { report: Report; rows: Loaded['rows']; layer?: CatalogLayer } {
  const now = new Date().toISOString().slice(0, 19) + 'Z', ring = s.area.ring, lats = ring.map(p => p[1]), lons = ring.map(p => p[0]);
  const [south, north, west, east] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)], mid = (south + north) / 2, km = (v: number) => Number.isFinite(v) ? Math.round(v / 100) / 10 : null;
  const round = inside(ring, 0, -89.99); // la zona rodea el polo: norte y sur no dan un ancho
  const list = s.kind === 'operational' ? s.catalog.layers.filter(l => s.on.includes(l.id)) : s.kind === 'audit' ? s.catalog.layers : s.catalog.layers.filter(l => l.id === s.layerId);
  const layers = list.map((l): LayerSummary => {
    const data = s.loaded.get(l.id), rows = data ? rowsIn(data, ring) : null, values = rows && l.value ? rows.map(r => r.props[l.value!]).filter((v): v is number => typeof v === 'number') : [], time = s.times[l.id] || l.time;
    const moving = ['vessels', 'aircraft'].includes(l.id), count = moving ? s.tracks.filter(t => t.layer.id === l.id).length : rows ? rows.length : null;
    return { id: l.id, name: l.es, kind: l.kind, feed: l.feed ?? '', scale: l.scale ?? '', freshness: l.feed === 'en vivo' ? (time ? `en vivo, dato del ${time}` : 'en vivo') : 'copia con fecha', source: l.source, license: l.license, time, unit: l.unit, count,
      ...(values.length ? { min: Math.min(...values), max: Math.max(...values), mean: Number((values.reduce((a, b) => a + b, 0) / values.length).toPrecision(5)) } : {}),
      sha256: l.sha256, file: l.file || undefined, domain: 'al sur de 50° S', vertical_exaggeration: 'ninguna', loaded: !!data || moving,
      ...(count === 0 ? { gap: 'Sin registros en esta zona. No significa que no exista el fenómeno.' } : count === null ? { gap: data === undefined && !['tracer', 'animals', 'satellites'].includes(l.how) && l.id !== 'wind_arrows' ? 'Capa no cargada en esta sesión.' : ['animals', 'satellites'].includes(l.how) ? 'Se mueve en el mapa: no se cuenta por zona.' : 'Campo continuo: ver las condiciones.' } : {}) };
  });
  const stations = s.loaded.get('bases')?.rows ?? [];
  const tracks = s.tracks.filter(t => inside(ring, t.lon, t.lat)).map(t => {
    const near = stations.map(b => [geodesic([t.lon, t.lat], [b.lon, b.lat]), String(b.props.base)] as const).filter(d => Number.isFinite(d[0])).sort((a, b) => a[0] - b[0])[0];
    return { name: t.title, type: t.layer.id === 'aircraft' ? 'avión' : 'barco', lat: Number(t.lat.toFixed(4)), lon: Number(t.lon.toFixed(4)), time: String(t.props.timestamp_utc ?? t.props.timestamp ?? '') || undefined, source: String(t.props.source ?? t.layer.source), ...(near ? { nearest_station: near[1], nearest_station_km: Math.round(near[0] / 100) / 10 } : {}) };
  });
  for (const l of layers) if (l.id === 'vessels' || l.id === 'aircraft') { l.count = tracks.filter(t => (t.type === 'avión') === (l.id === 'aircraft')).length; if (!l.count) l.gap = 'Sin detecciones. Con tan pocos receptores, no significa que no hubiera tráfico.'; else delete l.gap; }
  const layer = s.kind === 'data' ? s.catalog.layers.find(l => l.id === s.layerId) : undefined, data = layer && s.loaded.get(layer.id), q = plain(s.query);
  const rows = data ? rowsIn(data, ring).filter(r => !q || plain(Object.values(r.props).join(' ')).includes(q)) : [];
  return { rows, layer, report: {
    schema: 'olea-report-1', kind: s.kind, generated_utc: now, institution: s.institution, author: s.author || undefined,
    area: { name: s.area.id === 'vista' && round ? 'Antártida' : s.area.name, ring_wgs84: ring.map(p => [Number((((p[0] + 540) % 360) - 180).toFixed(4)), Number(p[1].toFixed(4))]), north_south_km: round ? null : km(geodesic([(west + east) / 2, south], [(west + east) / 2, north])), east_west_km: round ? null : km(geodesic([west, mid], [east, mid])) },
    geodesy: 'WGS84, distancia geodésica (Vincenty)', map_projection: s.crs ?? 'EPSG:3031', vertical_exaggeration: 'ninguna (mapa plano)', notice: NOTICE, conditions: s.kind === 'data' ? [] : s.conditions, feeds: s.feeds, layers, tracks: s.kind === 'data' ? [] : tracks,
    ...(layer ? { records: { layer: layer.es, count: rows.length, fields: [...new Set(rows.slice(0, 500).flatMap(r => Object.keys(r.props)))].filter(f => !f.startsWith('_')) } } : {}),
    attribution: [...new Set([...layers.map(l => [l.source, l.license].filter(Boolean).join(' · ')).filter(Boolean), 'Data delivered by BarentsWatch · NLOD 2.0, Norwegian Coastal Administration'])],
  } };
}
const plain = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** El JSON lleva la huella de su propio contenido (sin el campo checksum). */
export function reportJson(report: Report): string {
  const body = JSON.stringify(report, null, 1);
  return JSON.stringify({ ...report, checksum: { algorithm: 'SHA-256', scope: 'JSON.stringify(reporte sin checksum, null, 1), UTF-8', value: sha256(body) } }, null, 1);
}

const ALL = (s: Scene, built: ReturnType<typeof buildReport>) => s.kind === 'data' ? (built.layer ? [{ layer: built.layer, rows: built.rows, shapes: s.loaded.get(built.layer.id)?.shapes ?? [] }] : [])
  : built.report.layers.flatMap(l => { const d = s.loaded.get(l.id); return d ? [{ layer: d.layer, rows: rowsIn(d, s.area.ring), shapes: d.shapes }] : []; });

export async function reportGeoJson(s: Scene, built: ReturnType<typeof buildReport>, dataUrl: string): Promise<string> {
  const features: unknown[] = built.report.tracks.map(t => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [t.lon, t.lat] }, properties: { capa: t.type, ...t } }));
  for (const { layer, rows, shapes } of ALL(s, built)) {
    if (!shapes.length) { for (const r of rows) features.push({ type: 'Feature', geometry: { type: 'Point', coordinates: [r.lon, r.lat] }, properties: { capa: layer.es, ...r.props } }); continue; }
    // Líneas y áreas: se copian del archivo original, sin volver de la proyección del mapa.
    const wanted = new Set(rows.map(r => JSON.stringify(r.props))), doc = await fetch(dataUrl + layer.file).then(r => r.json()).catch(() => null);
    for (const f of (doc?.features ?? []) as { geometry: unknown; properties: Props }[]) if (wanted.has(JSON.stringify(f.properties ?? {}))) features.push({ type: 'Feature', geometry: f.geometry, properties: { capa: layer.es, ...f.properties } });
  }
  return JSON.stringify({ type: 'FeatureCollection', name: `OLEA ${built.report.area.name}`, metadata: { generated_utc: built.report.generated_utc, notice: NOTICE, attribution: built.report.attribution }, features });
}

const cell = (v: unknown) => { const t = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); const safe = typeof v === 'string' && /^[=+@\t]|^-(?!\d)/.test(t) ? `'${t}` : t; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
export function reportCsv(s: Scene, built: ReturnType<typeof buildReport>): string {
  const lines: unknown[][] = [];
  if (s.kind === 'data') {
    const f = built.report.records?.fields ?? []; lines.push(['capa', 'lat', 'lon', ...f]);
    for (const r of built.rows) lines.push([built.layer!.es, r.lat, r.lon, ...f.map(k => r.props[k])]);
  } else {
    lines.push(['capa', 'tipo', 'en_vivo_o_copia', 'fecha_dato_utc', 'escala', 'registros_en_zona', 'minimo', 'maximo', 'media', 'unidad', 'fuente', 'licencia', 'hueco', 'sha256']);
    for (const l of built.report.layers) lines.push([l.name, l.kind, l.feed, l.time, l.scale, l.count, l.min, l.max, l.mean, l.unit, l.source, l.license, l.gap, l.sha256]);
    for (const t of built.report.tracks) lines.push([t.name, t.type, 'en vivo', t.time, 'posiciones individuales', 1, '', '', '', '', t.source, '', '', '']);
  }
  return '\ufeff' + lines.map(l => l.map(cell).join(',')).join('\n') + '\n';
}

const KIND: Record<ReportKind, string> = { operational: 'Reporte operacional', audit: 'Reporte de trazabilidad y auditoría', data: 'Inventario de datos' };
export function reportHtml(s: Scene, built: ReturnType<typeof buildReport>, checksum: string, rights = ''): string {
  const r = built.report, e = (v: unknown) => String(v ?? '—').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!), n = (v?: number) => v === undefined ? '—' : v.toLocaleString('es-CO', { maximumSignificantDigits: 6 });
  const time = (t?: string) => t ? e(t.replace(/T(\d\d:\d\d).*/, ' $1')) : '—';
  const table = (head: string[], rows: string[][]) => `<table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(q => `<tr>${q.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  const legend = s.catalog.layers.filter(l => s.on.includes(l.id)).map(l => `<span>${l.ramp || l.how === 'heat' ? `<i style="background:${rampCss(l.how === 'heat' ? 'heat' : l.ramp!)}"></i>` : l.how === 'line' || l.how === 'area' ? `<i style="background:${l.color};height:4px"></i>` : l.how === 'tracer' || l.how === 'arrow' ? '<i style="background:#4fbfd4;height:3px"></i>' : `<svg viewBox="-1.6 -1.6 3.2 3.2"><path d="${GLYPHS[l.glyph ?? 'circle']}" fill="${l.color ?? '#64748b'}" fill-rule="evenodd" stroke="#12242e" stroke-width=".15"/></svg>`}${e(l.es)}${l.min !== undefined ? ` <small>${n(l.lo)} a ${n(l.hi)} ${e(l.unit ?? '')}</small>` : ''}</span>`).join('');
  const f = r.records?.fields.slice(0, 9) ?? [];
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${KIND[r.kind]} · ${e(r.area.name)}</title><style>
body{margin:0 auto;max-width:1040px;padding:26px 22px 50px;color:#12242e;background:#fff;font:14px/1.5 Jost,system-ui,sans-serif;font-variant-numeric:tabular-nums}h1{font-size:34px;line-height:1.05;font-weight:800;text-transform:uppercase;color:#0a1550;margin:4px 0}h2{font-size:21px;font-weight:800;color:#0a1550;margin:30px 0 8px}header{border-bottom:2px solid #12242e;padding-bottom:12px;display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap}small{color:#556b77;font-size:12px}.n{border:1px solid #b91c1c;padding:9px 13px;border-radius:6px;margin:16px 0;font-weight:600}table{border-collapse:collapse;width:100%;font-size:12px}th,td{text-align:left;padding:5px 7px;border-bottom:1px solid #d5dfe5;vertical-align:top;overflow-wrap:anywhere}th{background:#eef4f7}img{width:100%;border-radius:6px;display:block}.g{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:10px;font-size:12.5px}.g svg{width:15px;height:15px;vertical-align:-3px;margin-right:6px}.g i{display:inline-block;width:22px;height:9px;border-radius:2px;margin-right:6px}code{font-size:10.5px;overflow-wrap:anywhere}button{padding:7px 14px;border:1px solid #12242e;border-radius:6px;background:#fff;font:inherit}
@media print{@page{size:A4;margin:13mm}body{padding:0;max-width:none;font-size:10pt}button{display:none}table{font-size:7.6pt}thead{display:table-header-group}tr,img{break-inside:avoid}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body>
<header><div><small>${e(r.institution)}</small><h1>${KIND[r.kind]}</h1>${e(r.area.name)}${r.area.north_south_km ? ` · ${n(r.area.north_south_km)} km de norte a sur, ${n(r.area.east_west_km ?? undefined)} km de este a oeste` : ''}</div><div>${time(r.generated_utc)} UTC<br><small>${r.author ? `Elaboró: ${e(r.author)}` : ''}</small><br><button onclick="print()">Imprimir o guardar PDF</button></div></header>
<p class="n">${NOTICE}</p>${s.image && r.kind !== 'data' ? `<h2>Mapa</h2><img src="${s.image}" alt="Captura del mapa en el momento del reporte"><div class="g">${legend}</div><p><small>Proyección ${r.map_projection}, sin exageración vertical.</small></p>` : ''}
${r.conditions.length ? `<h2>Condiciones en el centro de la zona</h2>${table(['Variable', 'Valor', 'Fuente y fecha'], r.conditions.map(c => [e(c.name), e(c.value), e(c.source)]))}` : ''}
${r.kind !== 'data' ? `<h2>Barcos y aviones observados (${r.tracks.length})</h2>${r.tracks.length ? table(['Nombre', 'Tipo', 'Lat', 'Lon', 'Hora (UTC)', 'Base más cercana', 'Fuente'], r.tracks.map(t => [e(t.name), t.type, t.lat.toFixed(3), t.lon.toFixed(3), time(t.time), t.nearest_station ? `${e(t.nearest_station)}, ${n(t.nearest_station_km)} km` : '—', e(t.source)])) : '<p>Sin detecciones. Con la cobertura actual, eso no significa que no hubiera tráfico.</p>'}
<h2>Fuentes externas</h2>${table(['Fuente', 'Estado'], r.feeds.map(q => [e(q.name), e(q.status)]))}` : ''}
<h2>${r.kind === 'audit' ? 'Todas las capas' : r.kind === 'data' ? 'Capa' : 'Capas activas'} (${r.layers.length})</h2>${table(r.kind === 'audit' ? ['Capa', 'Tipo', 'En vivo o copia', 'Fecha del dato (UTC)', 'Escala', 'En la zona', 'Fuente', 'SHA-256'] : ['Capa', 'Tipo', 'En vivo o copia', 'Fecha del dato (UTC)', 'Escala', 'En la zona', 'Mínimo a máximo'], r.layers.map(l => [e(l.name), e(l.kind), e(l.feed), time(l.time), e(l.scale), l.count === null ? `<small>${e(l.gap)}</small>` : `${n(l.count)}${l.gap ? `<br><small>${e(l.gap)}</small>` : ''}`, ...(r.kind === 'audit' ? [e(l.source), l.sha256 ? `<code>${l.sha256}</code>` : '—'] : [l.min !== undefined ? `${n(l.min)} a ${n(l.max)} ${e(l.unit ?? '')}` : '—'])]))}
${r.records ? `<h2>Registros (${n(r.records.count)})</h2>${r.records.count > 300 ? '<p>Se imprimen los primeros 300. El CSV y el GeoJSON los traen todos.</p>' : ''}${table([...f.map(k => e(showKey(k))), 'lat', 'lon'], built.rows.slice(0, 300).map(q => [...f.map(k => e(showValue(k, q.props[k]))), q.lat.toFixed(4), q.lon.toFixed(4)]))}` : ''}
<h2>Método y créditos</h2><p>${r.geodesy}. Los registros de cada capa son los que caen dentro de la zona. ${r.attribution.map(e).join('; ')}.</p><p><small>SHA-256 del reporte en JSON</small><br><code>${checksum}</code></p>${rights}</body></html>`;
}

/** Última barrera antes de descargar: si algo parece una clave, no sale. */
export const looksSecret = (text: string) => /(TOKEN_GFW|AVIATIONSTACK_KEY|API_KEY|CLIENT_SECRET)\s*[=:]\s*["']?[\w.-]{12,}|eyJ[\w-]{20,}\.|AIza[\w-]{30}|gh[pousr]_[A-Za-z0-9]{30}|-----BEGIN [A-Z ]*PRIVATE KEY/.test(text.replace(/;base64,[A-Za-z0-9+/=]+/g, '')); // una foto en base64 puede traer por azar las mismas letras que una clave

/** Cierre con autoría y código, para los reportes técnicos. */
export const rightsBlock = (k: { author: string; orcid: string; licence: string; qr: string; url: string; font: string }) => { const e = (v: string) => v.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!); return `<style>@font-face{font-family:Jost;src:url(${k.font}) format('woff2');font-weight:100 900}.rights{display:flex;gap:22px;align-items:center;background:#0a1550;color:#fff;padding:18px;margin-top:24px;break-inside:avoid}.rights img{width:150px;background:#fff;padding:5px}.rights a{color:#ffd54a}</style><section class="rights">${k.qr ? `<a href="${e(k.url)}"><img src="${k.qr}" alt="Código para verificar este reporte"></a>` : ''}<div><b>${e(k.author || 'Sin nombre declarado')}</b>${k.orcid ? `<br><a href="https://orcid.org/${k.orcid}">https://orcid.org/${k.orcid}</a>` : ''}<br>${e(k.licence)}. Los datos conservan la licencia de cada fuente.<br>El código lleva la huella, la fecha y la firma del autor.</div></section>`; };
