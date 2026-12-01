// Vinculación criptográfica World ID ↔ ORCID ↔ tarjeta NFC OLEA.
//
// binding = SHA-256("olea-binding-v1|world:<nullifier>|orcid:<orcid>|nfc:<serial>")
// Solo se calcula cuando los tres factores provienen de una verificación real en esta sesión:
//   * World ID: nullifier devuelto por IDKit y aceptado por el gateway /verify.
//   * ORCID: dígito de control ISO 7064 MOD 11-2 + registro público en pub.orcid.org.
//   * NFC: serialNumber leído con Web NFC (NDEFReader), disponible en Chrome para Android.
// Nada se persiste: el enlace vive en memoria y se puede copiar para firmarlo fuera de línea.

export type FactorState = 'unavailable' | 'pending' | 'verified' | 'failed';

export function orcidChecksumValid(orcid: string): boolean {
  const digits = orcid.replace(/-/g, '');
  if (!/^\d{15}[\dX]$/.test(digits)) return false;
  let total = 0;
  for (const char of digits.slice(0, 15)) total = (total + Number(char)) * 2;
  const result = (12 - (total % 11)) % 11;
  return digits[15] === (result === 10 ? 'X' : String(result));
}

export async function orcidPublicRecord(orcid: string): Promise<string | null> {
  const response = await fetch(`https://pub.orcid.org/v3.0/${orcid}/person`, {
    headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) return null;
  const body = await response.json();
  const name = body?.name;
  return [name?.['given-names']?.value, name?.['family-name']?.value].filter(Boolean).join(' ') || orcid;
}

/** Finds the nullifier in an IDKit result regardless of SDK version shape. */
export function extractNullifier(result: unknown): string | null {
  const stack: unknown[] = [result];
  while (stack.length) {
    const value = stack.pop();
    if (!value || typeof value !== 'object') continue;
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if ((key === 'nullifier_hash' || key === 'nullifier') && typeof item === 'string' && /^0x[0-9a-f]+$/i.test(item)) return item;
      if (item && typeof item === 'object') stack.push(item);
    }
  }
  return null;
}

export function nfcSupported(): boolean {
  return typeof window !== 'undefined' && 'NDEFReader' in window;
}

export async function readNfcSerial(signal: AbortSignal): Promise<string> {
  const Reader = (window as any).NDEFReader;
  const reader = new Reader();
  await reader.scan({ signal });
  return new Promise((resolve, reject) => {
    reader.onreading = (event: { serialNumber?: string }) => {
      if (event.serialNumber) resolve(event.serialNumber); else reject(new Error('Etiqueta sin número de serie'));
    };
    reader.onreadingerror = () => reject(new Error('No se pudo leer la etiqueta NFC'));
    signal.addEventListener('abort', () => reject(new Error('Lectura cancelada')));
  });
}

export async function bindingHash(nullifier: string, orcid: string, nfcSerial: string): Promise<string> {
  const canonical = `olea-binding-v1|world:${nullifier.toLowerCase()}|orcid:${orcid}|nfc:${nfcSerial.toLowerCase()}`;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
