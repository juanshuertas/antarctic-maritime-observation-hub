// SPDX-License-Identifier: AGPL-3.0-or-later
// Fotos abiertas cerca de un punto: iNaturalist v1 y Wikimedia Commons. Sin claves. Una consulta por
// punto y fuente, guardada en memoria; las consultas van en fila, con más de un segundo entre ellas.
export interface MediaItem { id: string; title: string; image: string; url: string; author: string; license: string; date: string; km?: number }

const cache = new Map<string, Promise<MediaItem[]>>();
let line: Promise<unknown> = Promise.resolve();
const get = (url: string) => {
  const job = line.then(() => fetch(url, { signal: AbortSignal.timeout(15_000) })).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
  line = job.catch(() => {}).then(() => new Promise(done => setTimeout(done, 1100)));
  return job;
};
const once = (key: string, load: () => Promise<MediaItem[]>) => {
  let saved = cache.get(key);
  if (!saved) { saved = load(); cache.set(key, saved); saved.catch(() => cache.delete(key)); }
  return saved;
};
const text = (html: unknown) => new DOMParser().parseFromString(String(html ?? ''), 'text/html').body.textContent?.trim() ?? '';

/** Observaciones con foto de licencia abierta, de la más reciente a la más antigua. */
export const recentWildlife = (lat: number, lon: number, radius = 30) => once(`i${lat.toFixed(2)},${lon.toFixed(2)}`, async () => {
  const q = new URLSearchParams({ lat: lat.toFixed(4), lng: lon.toFixed(4), radius: String(radius), order_by: 'observed_on', order: 'desc', per_page: '24', photos: 'true', photo_license: 'cc0,cc-by,cc-by-sa,cc-by-nc,cc-by-nc-sa,cc-by-nd,cc-by-nc-nd' });
  const { results } = await get(`https://api.inaturalist.org/v1/observations?${q}`) as { results: Record<string, never>[] };
  return results.flatMap((r: Record<string, unknown>) => {
    const photo = (r.photos as { url: string; attribution: string; license_code: string | null }[]).find(p => p.license_code);
    if (!photo) return [];
    const taxon = r.taxon as { name?: string; preferred_common_name?: string } | null, when = r.time_observed_at ? new Date(String(r.time_observed_at)).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : String(r.observed_on ?? '');
    return [{ id: String(r.id), title: taxon?.name ?? String(r.species_guess ?? '—'), image: photo.url.replace('/square.', '/medium.'), url: String(r.uri), author: photo.attribution.replace(/^\(c\)\s*|,\s*(some|no) rights reserved.*$/g, ''), license: photo.license_code!.toUpperCase(), date: when }];
  });
});

/** Fotos libres a menos de 10 km (el máximo que admite la API). */
export const freePhotos = (lat: number, lon: number) => once(`c${lat.toFixed(2)},${lon.toFixed(2)}`, async () => {
  const q = new URLSearchParams({ action: 'query', format: 'json', origin: '*', generator: 'geosearch', ggscoord: `${lat.toFixed(5)}|${lon.toFixed(5)}`, ggsradius: '10000', ggslimit: '24', ggsnamespace: '6', prop: 'imageinfo', iiprop: 'url|extmetadata|mime', iiurlwidth: '330', iiextmetadatafilter: 'Artist|LicenseShortName|DateTimeOriginal' });
  const doc = await get(`https://commons.wikimedia.org/w/api.php?${q}`) as { query?: { pages: Record<string, { pageid: number; title: string; imageinfo?: { thumburl: string; descriptionurl: string; mime: string; extmetadata: Record<string, { value: string }> }[] }> } };
  return Object.values(doc.query?.pages ?? {}).flatMap(p => {
    const info = p.imageinfo?.[0]; if (!info?.mime.startsWith('image/') || !info.thumburl) return [];
    const m = info.extmetadata;
    return [{ id: String(p.pageid), title: p.title.slice(5).replace(/\.\w+$/, ''), image: info.thumburl, url: info.descriptionurl, author: text(m.Artist?.value) || '—', license: m.LicenseShortName?.value ?? '—', date: text(m.DateTimeOriginal?.value).slice(0, 16) }];
  });
});
