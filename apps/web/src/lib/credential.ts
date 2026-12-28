// SPDX-License-Identifier: AGPL-3.0-or-later
// Credenciales cortas y firmadas que caben en un QR o en una etiqueta NFC (NTAG215 o mayor).
// La tarjeta lleva un número al azar, la fecha y la llave pública; nunca nombre, foto ni registros.
// El reporte lleva su huella SHA-256, la fecha y el ORCID que declara el autor.
const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' } as const, HASH = { name: 'ECDSA', hash: 'SHA-256' } as const;
export const toUrl64 = (b: ArrayBuffer | Uint8Array) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const from64 = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
export const newId = () => { const a = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ', r = crypto.getRandomValues(new Uint8Array(10)); return Array.from(r, b => a[b % 32]).join('').replace(/^(.{5})/, '$1-'); };

/** Lo que el titular decide mostrar, y hasta cuándo sirve (segundos desde 1970). */
export type Shown = Partial<Record<'nombre' | 'orcid' | 'viaje' | 'registros' | 'sellos' | 'sur60', string>>;
export type Token = { kind: 'muestra'; id: string; date: string; until: number; shown: Shown } | { kind: 'tarjeta'; id: string; date: string; base?: string } | { kind: 'reporte'; sha256: string; date: string; orcid: string };
const body = (t: Token) => t.kind === 'muestra' ? ['s1', t.id, t.date.replace(/-/g, ''), t.until.toString(36), toUrl64(new TextEncoder().encode(JSON.stringify(t.shown)))] : t.kind === 'tarjeta' ? t.base ? ['p2', t.id, t.date.replace(/-/g, ''), toUrl64(new TextEncoder().encode(t.base.slice(0, 48)))] : ['p1', t.id, t.date.replace(/-/g, '')] : ['r1', toUrl64(Uint8Array.from(t.sha256.match(/../g)!, h => parseInt(h, 16))), t.date.replace(/-/g, ''), t.orcid.replace(/-/g, '') || '0'];

export async function seal(t: Token, keys: CryptoKeyPair): Promise<string> {
  const text = [...body(t), toUrl64(await crypto.subtle.exportKey('raw', keys.publicKey))].join('.');
  return `${text}.${toUrl64(await crypto.subtle.sign(HASH, keys.privateKey, new TextEncoder().encode(text)))}`;
}
export async function unseal(code: string): Promise<{ token: Token; key: string } | null> {
  try {
    const p = code.split('.'), text = p.slice(0, -1).join('.'), pub = from64(p[p.length - 2]), key = await crypto.subtle.importKey('raw', pub, ALGORITHM, false, ['verify']);
    if (!await crypto.subtle.verify(HASH, key, from64(p[p.length - 1]), new TextEncoder().encode(text))) return null;
    const date = p[2].replace(/^(\d{4})(\d\d)(\d\d)$/, '$1-$2-$3'), mark = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', pub)).slice(0, 6), b => b.toString(16).padStart(2, '0')).join(' ').toUpperCase();
    if (p[0] === 'p1' && p.length === 5) return { token: { kind: 'tarjeta', id: p[1], date }, key: mark };
    if (p[0] === 'p2' && p.length === 6) return { token: { kind: 'tarjeta', id: p[1], date, base: new TextDecoder().decode(from64(p[3])).slice(0, 60) }, key: mark };
    if (p[0] === 's1' && p.length === 7) { const raw = JSON.parse(new TextDecoder().decode(from64(p[4]))) as Record<string, unknown>, shown: Shown = {}; for (const k of ['nombre', 'orcid', 'viaje', 'registros', 'sellos', 'sur60'] as const) if (typeof raw[k] === 'string') shown[k] = (raw[k] as string).slice(0, 80); return { token: { kind: 'muestra', id: p[1], date, until: parseInt(p[3], 36), shown }, key: mark }; }
    if (p[0] === 'r1' && p.length === 6) return { token: { kind: 'reporte', sha256: Array.from(from64(p[1]), b => b.toString(16).padStart(2, '0')).join(''), date, orcid: p[3] === '0' ? '' : p[3].replace(/(.{4})(?=.)/g, '$1-') }, key: mark };
    return null;
  } catch { return null; }
}
export const verifyUrl = (code: string) => `${location.origin}${import.meta.env.BASE_URL}verificar#${code}`;
export const sha256 = async (data: ArrayBuffer | string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', typeof data === 'string' ? new TextEncoder().encode(data) : data)), b => b.toString(16).padStart(2, '0')).join('');

// --- NFC: la app de OLEA (iPhone o Android) o Chrome en Android
interface Native { postMessage: (m: unknown) => void }
interface Reader { write: (m: { records: { recordType: string; data: string }[] }, o?: { signal?: AbortSignal }) => Promise<void>; scan: (o?: { signal?: AbortSignal }) => Promise<void>; onreading: ((e: { message: { records: { recordType: string; data: DataView }[] } }) => void) | null }
type NfcWindow = Window & { webkit?: { messageHandlers?: { olea?: Native } }; OleaNative?: { nfc: (action: string, url: string) => void }; NDEFReader?: new () => Reader; oleaNfcResult?: (ok: boolean, text: string) => void };
export const nfcWay = (): 'app' | 'chrome' | '' => { const w = window as NfcWindow; return w.webkit?.messageHandlers?.olea || w.OleaNative ? 'app' : w.NDEFReader ? 'chrome' : ''; };
const viaApp = (action: 'write' | 'read', url: string) => new Promise<string>((ok, fail) => { const w = window as NfcWindow; w.oleaNfcResult = (good, text) => { if (good) ok(text); else fail(new Error(text)); }; if (w.OleaNative) w.OleaNative.nfc(action, url); else w.webkit!.messageHandlers!.olea!.postMessage({ type: 'nfc', action, url }); });
export async function nfcWrite(url: string, signal: AbortSignal) { if (nfcWay() === 'app') { await viaApp('write', url); return; } await new (window as NfcWindow).NDEFReader!().write({ records: [{ recordType: 'url', data: url }] }, { signal }); }
export async function nfcRead(signal: AbortSignal): Promise<string> {
  if (nfcWay() === 'app') return viaApp('read', '');
  const reader = new (window as NfcWindow).NDEFReader!(); await reader.scan({ signal });
  return new Promise((ok, fail) => { signal.addEventListener('abort', () => fail(new Error('cancelado'))); reader.onreading = e => { const r = e.message.records.find(x => x.recordType === 'url'); if (r) ok(new TextDecoder().decode(r.data)); else fail(new Error('La etiqueta no tiene una credencial de OLEA.')); }; });
}
