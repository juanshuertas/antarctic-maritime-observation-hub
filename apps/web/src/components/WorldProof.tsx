// SPDX-License-Identifier: AGPL-3.0-or-later
// Prueba opcional de persona única con World ID (IDKit, licencia MIT). Exige que el dueño del sitio
// registre la app en developer.world.org y guarde la llave de firma en un servidor
// (services/supabase/functions/world-id). Mientras eso no exista, no se ofrece.
import { lazy, Suspense } from 'react';

const Widget = lazy(() => import('./WorldProofWidget'));
export const WORLD = { app: import.meta.env.VITE_WORLD_APP_ID as string | undefined, server: import.meta.env.VITE_WORLD_ID_SERVER as string | undefined };
export default function WorldProof({ signal }: { signal: string }) {
  if (!WORLD.app || !WORLD.server) return null;
  return <Suspense fallback={null}><Widget app={WORLD.app} server={WORLD.server} signal={signal} /></Suspense>;
}
