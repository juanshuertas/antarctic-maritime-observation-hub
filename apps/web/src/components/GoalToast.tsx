// SPDX-License-Identifier: AGPL-3.0-or-later
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Goal } from '../lib/achievements';
import { Badge } from './GoalBadge';

/** Aviso de logro: aparece arriba, dura unos segundos y no tapa lo que estabas haciendo. */
export default function GoalToast() {
  const [queue, setQueue] = useState<Goal[]>([]), now = queue[0];
  useEffect(() => { const add = (e: Event) => setQueue(q => [...q, (e as CustomEvent<Goal>).detail]); window.addEventListener('olea:logro', add); return () => window.removeEventListener('olea:logro', add); }, []);
  useEffect(() => { if (!now) return; const id = setTimeout(() => setQueue(q => q.slice(1)), 5200); return () => clearTimeout(id); }, [now]);
  return <div className="toast-area" role="status">{now && <Link key={now.id} to="/logros" className="toast" onClick={() => setQueue([])}><Badge goal={now} won /><span><small>Logro desbloqueado</small><b>{now.name}</b></span><em>+{now.points}</em></Link>}</div>;
}
