// SPDX-License-Identifier: AGPL-3.0-or-later
// Editor sobre la propia hoja: se escribe donde va impreso, se firma con el dedo y se marcan compromisos.
import { useEffect, useRef } from 'react';
import { FIELDS } from './PassportArt';
import { VOWS, type Holder } from '../lib/passport';

const X = (v: number) => `${v / 4.4}%`, Y = (v: number) => `${v / 6.25}%`;
interface Tools { holder: Holder; put: (p: Partial<Holder>) => void; bad: boolean; photo: (f?: File) => void; signature: string; sign: (url: string) => void }
export function EditData({ holder, put, bad, photo, signature, sign }: Tools) {
  const pad = useRef<HTMLCanvasElement>(null), pen = useRef<[number, number] | null>(null);
  useEffect(() => { const c = pad.current!; c.width = 720; c.height = 176; if (signature) { const i = new Image(); i.onload = () => c.getContext('2d')!.drawImage(i, 0, 0); i.src = signature; } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const at = (e: React.PointerEvent): [number, number] => { const r = pad.current!.getBoundingClientRect(); return [(e.clientX - r.left) / r.width * 720, (e.clientY - r.top) / r.height * 176]; };
  const end = () => { if (pen.current) { pen.current = null; sign(pad.current!.toDataURL('image/png')); } };
  return <div className="edit" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>{FIELDS.map(([k, label, blank, y]) => <input key={k} aria-label={label} placeholder={blank} maxLength={k === 'orcid' ? 19 : 40} value={holder[k] ?? ''} aria-invalid={k === 'orcid' && bad} style={{ left: X(200), top: Y(y + 2.5), width: X(210), height: Y(22) }} onChange={e => put({ [k]: k === 'orcid' ? e.target.value.toUpperCase() : e.target.value })} />)}
    <label className="edit-photo" style={{ left: X(34), top: Y(104), width: X(150), height: Y(194) }}><span>Tu foto</span><input type="file" accept="image/*" onChange={e => { photo(e.target.files?.[0]); e.target.value = ''; }} /></label>
    <canvas ref={pad} aria-label="Firma aquí con el dedo o el ratón" style={{ left: X(34), top: Y(540), width: X(180), height: Y(44) }} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); pen.current = at(e); }} onPointerMove={e => { if (!pen.current) return; const g = pad.current!.getContext('2d')!, p = at(e); g.strokeStyle = '#000078'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(...pen.current); g.lineTo(...p); g.stroke(); pen.current = p; }} onPointerUp={end} onPointerCancel={end} />
    {signature && <button type="button" style={{ left: X(166), top: Y(588) }} onClick={() => { pad.current!.getContext('2d')!.clearRect(0, 0, 720, 176); sign(''); }}>Borrar</button>}</div>;
}
export const EditCountry = ({ holder, put, list }: Pick<Tools, 'holder' | 'put'> & { list: string[] }) => <div className="edit" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}><select aria-label="País desde donde investigas" value={holder.country ?? ''} style={{ left: X(70), top: Y(300), width: X(300), height: Y(34) }} onChange={e => put({ country: e.target.value })}><option value="">País desde donde investigas</option>{list.map(c => <option key={c}>{c}</option>)}</select></div>;
export const EditVows = ({ holder, put }: Pick<Tools, 'holder' | 'put'>) => <div className="edit" onClick={e => e.stopPropagation()}>{VOWS.map((v, i) => { const on = !!holder.vows?.includes(v); return <button key={v} type="button" className="edit-vow" aria-pressed={on} aria-label={v} style={{ left: X(34), top: Y(96 + i * 68), width: X(372), height: Y(48) }} onClick={() => put({ vows: on ? holder.vows!.filter(q => q !== v) : [...holder.vows ?? [], v] })} />; })}</div>;
export const EditNote = ({ holder, put }: Pick<Tools, 'holder' | 'put'>) => <div className="edit" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}><textarea aria-label="Notas" maxLength={420} placeholder="Escribe lo que quieras recordar" value={holder.note ?? ''} style={{ left: X(40), top: Y(96), width: X(360), height: Y(480) }} onChange={e => put({ note: e.target.value })} /></div>;
