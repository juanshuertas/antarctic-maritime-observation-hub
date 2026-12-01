import { useState } from 'react';
import { IDKitRequestWidget, orbLegacy, type RpContext } from '@worldcoin/idkit';
import { extractNullifier } from '../../lib/identity-binding';

type Challenge = { app_id: `app_${string}`; action: string; signal: string; rp_context: RpContext };
const gateway = import.meta.env.VITE_WORLD_ID_GATEWAY?.replace(/\/+$/, '');
export default function WorldPersonhood({ onVerified }: { onVerified?: (nullifier: string | null) => void } = {}) {
  const [challenge, setChallenge] = useState<Challenge>();
  const [busy, setBusy] = useState(false);
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState('');
  const enabled = gateway?.startsWith('https://');
  async function start() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(gateway + '/challenge', {method:'POST', credentials:'include', cache:'no-store'});
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!data.app_id?.startsWith('app_') || !data.signal || !data.action || !data.rp_context?.signature) throw new Error();
      setChallenge(data);
    } catch { setError('No se pudo iniciar la verificación.'); }
    finally { setBusy(false); }
  }
  return <section className="rounded-xl border border-[#315f78]/20 bg-white/70 p-3">
    <strong>World ID · Prueba de persona</strong>
    <p aria-live="polite">{verified ? 'Persona verificada en esta sesión' : error || (enabled ? 'Pendiente de verificación' : 'Verificación temporalmente no disponible')}</p>
    {enabled && !verified && <button type="button" disabled={busy} onClick={start}>Verificar con World App</button>}
    {challenge && <IDKitRequestWidget open onOpenChange={open => { if (!open) setChallenge(undefined); }}
      app_id={challenge.app_id} action={challenge.action} rp_context={challenge.rp_context}
      allow_legacy_proofs={false} preset={orbLegacy({signal: challenge.signal})}
      handleVerify={async result => {
        const response = await fetch(gateway + '/verify', {method:'POST', credentials:'include',
          headers:{'Content-Type':'application/json'}, body:JSON.stringify(result)});
        if (!response.ok || (await response.json()).verified !== true) throw new Error('Verificación fallida');
        // Only a gateway-accepted proof yields a nullifier for the binding.
        onVerified?.(extractNullifier(result));
      }}
      onError={() => setError('La prueba no pudo verificarse.')}
      onSuccess={() => { setVerified(true); setChallenge(undefined); }} />}
  </section>;
}

