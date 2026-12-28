// SPDX-License-Identifier: AGPL-3.0-or-later
// Contratación pública del mar en Colombia. La copia la hace scripts/collect_tenders.py una vez al día.
export interface Tender { id: string; who: string; what: string; published: string; closes: string; money: number; url: string; theme: string; live: boolean; open: boolean }
export const THEMES: [string, string][] = [['rov', 'Robots y buceo'], ['fondo', 'Fondo y mapas'], ['seguridad', 'Seguridad en el mar'], ['oceano', 'Océano y costa']];
export async function loadTenders(signal?: AbortSignal): Promise<{ checked: string; rows: Tender[] }> {
  const get = (p: string) => fetch(`${import.meta.env.BASE_URL}data/${p}`, { signal, cache: 'no-cache' }).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }), d = await get('live/tenders.json').catch(e => { if (signal?.aborted) throw e; return get('science/tenders.json'); }) as { checked_utc: string; rows: Tender[] }, today = new Date().toISOString().slice(0, 10);
  const plain = (s: string) => s.replace(/[^\p{Ll}]/gu, '').length < s.length * .3 ? s[0] + s.slice(1).toLowerCase() : s;
  return { checked: d.checked_utc, rows: d.rows.map(r => ({ ...r, what: plain(r.what), open: r.live && r.closes >= today })).sort((a, b) => Number(b.open) - Number(a.open) || (a.open ? a.closes.localeCompare(b.closes) : b.published.localeCompare(a.published))) };
}
