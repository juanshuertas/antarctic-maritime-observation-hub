// SPDX-License-Identifier: AGPL-3.0-or-later
// Registros de campo guardados en este navegador. Los escribe «Observar» y los lee el pasaporte.
import type { LocalRecord } from '../components/ObservationModal';

const KEY = 'olea:field-records:v1';

export function readRecords(): LocalRecord[] {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(list) ? list.filter(r => r && typeof r.id === 'string' && typeof r.recorded_at === 'string') : [];
  } catch { return []; }
}
export function writeRecords(list: LocalRecord[]): boolean {
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 2000))); return true; } catch { return false; }
}
export const addRecord = (r: LocalRecord) => writeRecords([{ ...r, id: `OBS-${r.recorded_at.replace(/\D/g, '').slice(0, 17)}` }, ...readRecords()]);
