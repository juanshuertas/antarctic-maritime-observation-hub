// SPDX-License-Identifier: AGPL-3.0-or-later
// Reglas del pasaporte científico de campo. Un sello sale de un registro con posición GPS del propio
// aparato; escribir coordenadas a mano no sella. La firma demuestra que el archivo no cambió desde
// que lo firmó una llave de este navegador: no demuestra quién es la persona.
import type { LocalRecord } from '../components/ObservationModal';

export interface Station { name: string; country: string; lon: number; lat: number }
export interface Stamp { id: string; place: string; detail: string; date: string; lat: number; lon: number; record: string; accuracy: number | null }
export interface Holder { name: string; orcid: string; campaign: string; country?: string; from?: string; craft?: string; vows?: string[]; note?: string }
export const VOWS = ['Dejar cada lugar como lo encontré', 'Guardar la distancia con los animales', 'Decir de dónde sale cada dato', 'Compartir lo que aprenda', 'Usar menos plástico', 'Contar también lo que no sé'];
export interface Passport { format: 'olea-pasaporte/1'; notice: string; holder: Holder; stamps: Stamp[]; records: LocalRecord[]; issued: string }
export interface Signed { passport: Passport; algorithm: 'ECDSA P-256 / SHA-256'; public_key: JsonWebKey; signature: string }

export const NOTICE = 'Credencial de un proyecto científico. No es un documento de viaje, no acredita identidad, cargo ni institución y no da acceso a ninguna base ni buque.';
const NEAR_KM = 5, RAD = Math.PI / 180;

export const distanceKm = (a: { lon: number; lat: number }, b: { lon: number; lat: number }) => {
  const h = Math.sin((b.lat - a.lat) * RAD / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin((b.lon - a.lon) * RAD / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(h)));
};

/** Un sello por lugar y día. */
export function stampsFrom(records: LocalRecord[], stations: Station[]): Stamp[] {
  const out = new Map<string, Stamp>();
  for (const r of [...records].sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))) {
    if (r.location_source !== 'browser' || r.latitude === null || r.longitude === null || (r.accuracy_m ?? Infinity) > NEAR_KM * 1000) continue;
    const here = { lon: r.longitude, lat: r.latitude }, date = r.recorded_at.slice(0, 10);
    const add = (place: string, detail: string) => { const id = `${place}|${date}`; if (!out.has(id)) out.set(id, { id, place, detail, date, lat: here.lat, lon: here.lon, record: r.id, accuracy: r.accuracy_m ?? null }); };
    const best = stations.map(s => ({ s, d: distanceKm(here, s) })).sort((a, b) => a.d - b.d)[0];
    if (best && best.d <= NEAR_KM) add(best.s.name, `${best.s.country} · a ${best.d.toFixed(1).replace('.', ',')} km`);
    if (here.lat <= -60) add('Al sur de 60° S', 'Área del Tratado Antártico');
    if (here.lat <= -66.5622) add('Círculo Polar Antártico', '66° 33′ S');
  }
  return [...out.values()];
}

/** Dígito de control de ORCID (ISO 7064 MOD 11-2). Que sea válido no prueba que sea de quien lo escribe. */
export function validOrcid(value: string): boolean {
  if (!/^\d{4}-\d{4}-\d{4}-\d{3}[\dX]$/.test(value)) return false;
  const digits = value.replace(/-/g, ''); let total = 0;
  for (const c of digits.slice(0, 15)) total = (total + Number(c)) * 2;
  const check = (12 - total % 11) % 11;
  return digits[15] === (check === 10 ? 'X' : String(check));
}

/** Texto único para un mismo contenido, sin depender del orden de las claves. */
export const canonical = (v: unknown): string => Array.isArray(v) ? `[${v.map(canonical).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => a < b ? -1 : 1).map(([k, x]) => `${JSON.stringify(k)}:${canonical(x)}`).join(',')}}` : JSON.stringify(v);

const ALGORITHM = { name: 'ECDSA', namedCurve: 'P-256' } as const, HASH = { name: 'ECDSA', hash: 'SHA-256' } as const;
const toText = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b)));
const toBytes = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

export const newKey = () => crypto.subtle.generateKey(ALGORITHM, false, ['sign', 'verify']) as Promise<CryptoKeyPair>;

export async function sign(passport: Passport, keys: CryptoKeyPair): Promise<Signed> {
  const signature = await crypto.subtle.sign(HASH, keys.privateKey, new TextEncoder().encode(canonical(passport)));
  const { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', keys.publicKey);
  return { passport, algorithm: 'ECDSA P-256 / SHA-256', public_key: { kty, crv, x, y }, signature: toText(signature) };
}

/** Huella corta de la llave, para comparar dos archivos del mismo aparato. */
export async function fingerprint(key: JsonWebKey): Promise<string> {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${key.x}.${key.y}`)));
  return Array.from(d.slice(0, 6), b => b.toString(16).padStart(2, '0')).join(' ').toUpperCase();
}

export async function verify(value: unknown): Promise<{ ok: boolean; passport?: Passport; key?: string }> {
  try {
    const s = value as Signed; if (s.passport?.format !== 'olea-pasaporte/1' || !Array.isArray(s.passport.stamps)) return { ok: false };
    const key = await crypto.subtle.importKey('jwk', { ...s.public_key, ext: true, key_ops: ['verify'] }, ALGORITHM, false, ['verify']);
    const ok = await crypto.subtle.verify(HASH, key, toBytes(s.signature), new TextEncoder().encode(canonical(s.passport)));
    return { ok, passport: s.passport, key: await fingerprint(s.public_key) };
  } catch { return { ok: false }; }
}

/** La llave privada no se puede copiar ni exportar: vive en IndexedDB de este navegador. */
export function deviceKey(reset = false): Promise<CryptoKeyPair> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('olea-pasaporte', 1);
    open.onupgradeneeded = () => { open.result.createObjectStore('keys'); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, read = db.transaction('keys').objectStore('keys').get('device');
      read.onerror = () => reject(read.error);
      read.onsuccess = async () => {
        if (read.result && !reset) { resolve(read.result as CryptoKeyPair); return; }
        try { const pair = await newKey(), tx = db.transaction('keys', 'readwrite'); tx.objectStore('keys').put(pair, 'device'); tx.oncomplete = () => resolve(pair); tx.onerror = () => reject(tx.error); } catch (e) { reject(e as Error); }
      };
    };
  });
}
