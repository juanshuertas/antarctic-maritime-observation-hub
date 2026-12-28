// SPDX-License-Identifier: AGPL-3.0-or-later
import { useState } from 'react';
import { IDKitRequestWidget, proofOfHuman, type RpContext } from '@worldcoin/idkit';

const ACTION = 'pasaporte-olea';
export default function WorldProofWidget({ app, server, signal }: { app: string; server: string; signal: string }) {
  const [context, setContext] = useState<RpContext | null>(null), [open, setOpen] = useState(false), [note, setNote] = useState(() => localStorage.getItem('olea:world-proof') === signal ? 'Persona única comprobada con World ID.' : '');
  const begin = async () => { try { const r = await fetch(`${server}/context`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: ACTION }) }); if (!r.ok) throw new Error(); setContext(await r.json()); setOpen(true); } catch { setNote('World ID no responde ahora.'); } };
  return <div><h2>Persona única (opcional)</h2><p>World ID puede comprobar que eres una sola persona, sin decir quién. No prueba que seas investigador y OLEA no recibe tu rostro ni tu iris.</p>
    <button type="button" onClick={() => void begin()}>Comprobar con World ID</button><p role="status">{note}</p>
    {context && <IDKitRequestWidget open={open} onOpenChange={setOpen} app_id={app as `app_${string}`} action={ACTION} rp_context={context} allow_legacy_proofs={false} preset={proofOfHuman({ signal })}
      handleVerify={async result => { const r = await fetch(`${server}/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ result, signal }) }); if (!r.ok) throw new Error('No se pudo comprobar.'); }} onSuccess={() => { localStorage.setItem('olea:world-proof', signal); setNote('Persona única comprobada con World ID.'); }} />}</div>;
}
