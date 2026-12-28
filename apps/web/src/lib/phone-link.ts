// SPDX-License-Identifier: AGPL-3.0-or-later
// Enlace directo teléfono–computador. El canal solo ve texto cifrado: la llave va en la parte del
// enlace que ningún servidor recibe (después de #), y se pierde al cerrar la página.
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './olea-cloud';
import { toUrl64 } from './credential';
import type { LocalRecord } from '../components/ObservationModal';

export type Message = { kind: 'hola' } | { kind: 'posicion'; lat: number; lon: number; accuracy: number; at: string } | { kind: 'registros'; list: LocalRecord[] } | { kind: 'foto'; record: LocalRecord; image: string } | { kind: 'listo'; count: number };
const from64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const newRoom = () => ({ id: toUrl64(crypto.getRandomValues(new Uint8Array(15))), secret: toUrl64(crypto.getRandomValues(new Uint8Array(32))) });
export const readRoom = (hash: string) => { const m = /^#([\w-]{20})\.([\w-]{43})$/.exec(hash); return m ? { id: m[1], secret: m[2] } : null; };

export async function cipher(secret: string) {
  const key = await crypto.subtle.importKey('raw', from64(secret), 'AES-GCM', false, ['encrypt', 'decrypt']);
  return {
    async close(m: Message) { const iv = crypto.getRandomValues(new Uint8Array(12)), data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(m)))); let s = ''; for (let i = 0; i < data.length; i += 8192) s += String.fromCharCode(...data.subarray(i, i + 8192)); return `${toUrl64(iv)}.${btoa(s)}`; },
    async open(text: string): Promise<Message | null> { try { const [iv, data] = text.split('.'); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: from64(iv) }, key, Uint8Array.from(atob(data), c => c.charCodeAt(0))))) as Message; } catch { return null; } },
  };
}
export async function connect(room: { id: string; secret: string }, on: (m: Message) => void, status: (up: boolean) => void) {
  const box = await cipher(room.secret), topic = `realtime:olea-${room.id}`; let ws: WebSocket | null = null, ref = 0, joined = false, over = false, wait = 1000, beat = 0; const queue: string[] = [];
  const raw = (event: string, payload: unknown, t = topic) => ws!.send(JSON.stringify({ topic: t, event, payload, ref: String(++ref), join_ref: '1' }));
  const push = (data: string) => raw('broadcast', { type: 'broadcast', event: 'm', payload: { data } });
  const start = () => {
    ws = new WebSocket(`${SUPABASE_URL.replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(SUPABASE_ANON_KEY)}&vsn=1.0.0`);
    ws.onopen = () => { raw('phx_join', { config: { broadcast: { self: false, ack: false }, presence: { key: '' }, private: false } }); beat = window.setInterval(() => { if (ws?.readyState === 1) raw('heartbeat', {}, 'phoenix'); }, 25_000); };
    ws.onmessage = e => { const m = JSON.parse(String(e.data)); if (m.topic !== topic) return; if (m.event === 'phx_reply' && !joined && m.payload?.status === 'ok') { joined = true; wait = 1000; status(true); queue.splice(0).forEach(push); } else if (m.event === 'broadcast') void box.open(String(m.payload?.payload?.data ?? '')).then(x => { if (x) on(x); }); };
    ws.onclose = () => { clearInterval(beat); joined = false; if (over) return; status(false); setTimeout(() => { if (!over) start(); }, wait); wait = Math.min(20_000, wait * 2); };
  };
  start();
  return { send: async (m: Message) => { const data = await box.close(m); if (joined && ws?.readyState === 1) push(data); else if (queue.length < 50) queue.push(data); }, stop: () => { over = true; clearInterval(beat); ws?.close(); } };
}
const text = (v: unknown, n: number) => typeof v === 'string' ? v.slice(0, n) : '', num = (v: unknown, max: number) => typeof v === 'number' && Math.abs(v) <= max ? v : null;
/** Lo que llega del otro aparato se revisa campo por campo antes de guardarlo. */
export function cleanRecord(r: Partial<LocalRecord>): LocalRecord | null { if (!r || typeof r.id !== 'string' || !/^[\w-]{4,40}$/.test(r.id) || Number.isNaN(Date.parse(String(r.recorded_at)))) return null; return { id: r.id, type: text(r.type, 80) || 'Observación', notes: text(r.notes, 2000), recorded_at: new Date(String(r.recorded_at)).toISOString(), latitude: num(r.latitude, 90), longitude: num(r.longitude, 180), accuracy_m: num(r.accuracy_m, 1e6), location_source: r.location_source === 'browser' || r.location_source === 'manual' ? r.location_source : 'none', status: text(r.status, 40) || 'PENDING_REVIEW', photo_count: num(r.photo_count, 50) ?? 0, ai_summary: r.ai_summary ? text(r.ai_summary, 2000) : null, cloud_status: r.cloud_status === 'sent' ? 'sent' : 'local_only' }; }
