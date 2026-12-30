// SPDX-License-Identifier: AGPL-3.0-or-later
// Aviones ahora mismo, para el Ojo Polar. adsb.fi no responde a páginas web directamente: esta función pregunta por ellas.
// Sin claves, sin base de datos y sin guardar quién pregunta. adsb.fi: uso personal no comercial, 1 consulta por segundo, hay que citarlo.
//   ?lat=-53&lon=-71   aviones a 250 millas náuticas o menos, al sur de 20° S
//   ?hex=e8027d        un avión, esté donde esté
const SITES = ["https://juanshuertas.github.io", "http://127.0.0.1:4180", "http://localhost:5173"];
const API = "https://opendata.adsb.fi/api", FRESH = 9_000, KEEP = 90_000, GAP = 1_150, MOST = 60;
type Answer = { at: number; body: string };
const saved = new Map<string, Answer>(), asking = new Map<string, Promise<Answer>>();
let turn: Promise<unknown> = Promise.resolve(), waiting = 0, closedUntil = 0, refused = 0;

const number = (v: unknown) => typeof v === "number" && Number.isFinite(v) ? v : null;
/** Solo lo que el proveedor observó, con su hora. Nada se calcula ni se rellena. */
export function tidy(doc: Record<string, unknown>) {
  const now = number(doc.now) ?? Date.now(), base = now > 1e11 ? now : now * 1000;
  const rows = (doc.ac ?? doc.aircraft ?? []) as Record<string, unknown>[];
  return { source: "adsb.fi", source_url: "https://adsb.fi/", license: "uso personal no comercial", at: new Date(base).toISOString(), aircraft: rows.flatMap((a) => {
    const lat = number(a.lat), lon = number(a.lon), age = number(a.seen_pos), hex = String(a.hex ?? "").toLowerCase();
    if (lat === null || lon === null || age === null || age > 300 || !/^[0-9a-f]{6}$/.test(hex)) return [];
    const ground = a.alt_baro === "ground";
    return [{ icao24: hex, callsign: String(a.flight ?? "").trim() || null, registration: a.r ?? null, aircraft_type: a.t ?? null, lat, lon, on_ground: ground,
      altitude_ft: ground ? 0 : number(a.alt_baro) ?? number(a.alt_geom), speed_kts: number(a.gs), heading: number(a.track), climb_fpm: number(a.baro_rate) ?? number(a.geom_rate), observed_at: new Date(base - age * 1000).toISOString() }];
  }) };
}
/** La pregunta se ajusta a una cuadrícula: quienes miran la misma zona comparten la respuesta. */
export function route(q: URLSearchParams): string | null {
  const hex = q.get("hex"); if (hex !== null) return /^[0-9a-f]{6}$/i.test(hex) ? `/v2/hex/${hex.toLowerCase()}` : null;
  if (!q.get("lat") || !q.get("lon")) return null; const lat = Number(q.get("lat")), lon = Number(q.get("lon"));
  if (!(lat >= -90 && lat <= -20 && lon >= -180 && lon <= 180)) return null;
  return `/v3/lat/${Math.max(-89, Math.round(lat))}/lon/${Math.round(lon / 2) * 2}/dist/250`;
}
async function ask(path: string): Promise<Answer> {
  const mine = turn.then(() => new Promise((r) => setTimeout(r, GAP))); waiting++; turn = mine.catch(() => {});
  try {
    await mine; if (Date.now() < closedUntil) throw new Error("pausa");
    const r = await fetch(API + path, { headers: { "User-Agent": "OLEA-observatory/1.0 (+https://juanshuertas.github.io/antarctic-maritime-observation-hub/olea/)" }, signal: AbortSignal.timeout(12_000) });
    if (!r.ok) { await r.body?.cancel(); if (r.status < 500) closedUntil = Date.now() + Math.min(900_000, 30_000 * 2 ** refused++); throw new Error(`HTTP ${r.status}`); } // insistir alarga el castigo
    refused = 0; const answer = { at: Date.now(), body: JSON.stringify(tidy(await r.json())) }; saved.set(path, answer); while (saved.size > MOST) saved.delete(saved.keys().next().value!); return answer;
  } finally { waiting--; }
}
export async function handle(req: Request): Promise<Response> {
  const origin = req.headers.get("origin") ?? "", known = SITES.includes(origin);
  const head: Record<string, string> = { "Content-Type": "application/json; charset=utf-8", Vary: "Origin", "Cache-Control": "no-store", ...(known ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET", "Access-Control-Max-Age": "86400" } : {}) };
  const say = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: head });
  if (!known) return say(403, "Solo para el Ojo Polar de OLEA"); if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: head }); if (req.method !== "GET") return say(405, "Solo GET");
  const path = route(new URL(req.url).searchParams); if (!path) return say(400, "Usa lat y lon al sur de 20° S, o hex");
  const old = saved.get(path); if (old && Date.now() - old.at < FRESH) return new Response(old.body, { headers: head });
  try { if (waiting > 6 && !asking.has(path)) throw new Error("fila llena"); if (!asking.has(path)) asking.set(path, ask(path).finally(() => asking.delete(path))); return new Response((await asking.get(path)!).body, { headers: head }); }
  catch { return old && Date.now() - old.at < KEEP ? new Response(old.body, { headers: head }) : say(503, "adsb.fi no responde ahora"); }
}
// deno-lint-ignore no-explicit-any
const D = (globalThis as any).Deno; if (D?.serve) D.serve(handle);
