import { useEffect, useRef, useState } from 'react';
import {
  bindingHash, nfcSupported, orcidChecksumValid, orcidPublicRecord, readNfcSerial, type FactorState,
} from '../../lib/identity-binding';

const LABELS: Record<FactorState, string> = {
  unavailable: 'No disponible', pending: 'Pendiente', verified: 'Verificado', failed: 'Falló',
};

export default function IdentityBinding({ orcid, nullifier }: { orcid: string; nullifier: string | null }) {
  const [online, setOnline] = useState(() => navigator.onLine);
  const [orcidInput, setOrcidInput] = useState(orcid);
  const [orcidState, setOrcidState] = useState<FactorState>('pending');
  const [orcidName, setOrcidName] = useState<string | null>(null);
  const [nfcState, setNfcState] = useState<FactorState>(() => (nfcSupported() ? 'pending' : 'unavailable'));
  const [serial, setSerial] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);
  const scan = useRef<AbortController | null>(null);

  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update); window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); scan.current?.abort(); };
  }, []);

  useEffect(() => {
    const value = orcidInput.trim();
    setOrcidName(null);
    if (!value) { setOrcidState('pending'); return; }
    if (!orcidChecksumValid(value)) { setOrcidState('failed'); return; }
    if (!online) { setOrcidState('pending'); return; }
    let cancelled = false;
    orcidPublicRecord(value).then(name => {
      if (cancelled) return;
      setOrcidName(name); setOrcidState(name ? 'verified' : 'failed');
    }).catch(() => { if (!cancelled) setOrcidState('pending'); });
    return () => { cancelled = true; };
  }, [orcidInput, online]);

  useEffect(() => {
    setHash(null);
    const value = orcidInput.trim();
    if (nullifier && orcidState === 'verified' && value && serial) void bindingHash(nullifier, value, serial).then(setHash);
  }, [nullifier, orcidInput, orcidState, serial]);

  async function readCard() {
    scan.current?.abort();
    scan.current = new AbortController();
    setNfcState('pending');
    try { setSerial(await readNfcSerial(scan.current.signal)); setNfcState('verified'); }
    catch { setNfcState('failed'); }
  }

  const worldState: FactorState = nullifier ? 'verified' : 'pending';
  return (
    <section className="rounded-xl border border-[#315f78]/20 bg-white/70 p-3 text-[11px] space-y-1" data-testid="identity-binding">
      <strong>Vinculación World ID ↔ ORCID ↔ NFC</strong>
      {!online && <p>Sin conexión: World ID y la consulta ORCID requieren red; el enlace no se calcula hasta recuperarla.</p>}
      <p>World ID: {LABELS[worldState]}{nullifier ? ` · nullifier ${nullifier.slice(0, 10)}…` : ''}</p>
      <p>
        ORCID:{' '}
        <input
          type="text"
          inputMode="text"
          placeholder="0000-0000-0000-0000"
          aria-label="ORCID"
          value={orcidInput}
          onChange={e => setOrcidInput(e.target.value)}
          style={{ width: '11em' }}
        />{' '}
        {orcidInput.trim() ? LABELS[orcidState] : 'Pendiente de vinculación real'}
        {orcidName ? ` · ${orcidName}` : ''}
        {orcidState === 'failed' && orcidInput.trim() && !orcidChecksumValid(orcidInput.trim()) ? ' · dígito de control inválido' : ''}
      </p>
      <p>Tarjeta NFC: {LABELS[nfcState]}{serial ? ` · serie ${serial}` : ''}{nfcState === 'unavailable' ? ' · Web NFC solo en Chrome para Android' : ''}</p>
      {nfcState !== 'unavailable' && <button type="button" onClick={readCard}>Acercar tarjeta OLEA</button>}
      <p>{hash ? <>Enlace SHA-256: <code className="break-all">{hash}</code></> : 'Enlace: se calcula solo con los tres factores verificados en esta sesión.'}</p>
    </section>
  );
}
