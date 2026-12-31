// SPDX-License-Identifier: AGPL-3.0-or-later
// La misma etiqueta en todas partes: si algo es de ahora, viejo, de respaldo o calculado.
import { TAGS, type FeedState } from '../lib/living/feed-state';
import './feed-tag.css';
export default function FeedTag({ state, english }: { state: FeedState; english: boolean }) {
  const q = TAGS[state.tag], a = state.ageS, old = a === null || state.tag === 'FIXED' || state.tag === 'PROPAGATED' ? '' : a < 90 ? `${a} s` : a < 5400 ? `${Math.round(a / 60)} min` : a < 172_800 ? `${Math.round(a / 3600)} h` : `${Math.round(a / 86_400)} ${english ? 'days' : 'días'}`;
  return <b className="feed-tag" data-tag={state.tag} title={q[english ? 3 : 2]}>{q[english ? 1 : 0]}{old && <small> {old}</small>}</b>;
}
