// SPDX-License-Identifier: AGPL-3.0-or-later
// Lo que abre el QR de un reporte o la tarjeta NFC. Todo se comprueba en este equipo.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import './passport.css';
import './plain.css';
import { nfcRead, nfcWay, sha256, unseal } from '../lib/credential';
import LiveCard from '../components/LiveCard';
import { earn } from '../lib/achievements';
import { verify } from '../lib/passport';

export default function VerifyPage() {
  const [found, setFound] = useState<Awaited<ReturnType<typeof unseal>> | 'mal' | null>(null), [file, setFile] = useState(''), [wait, setWait] = useState(false), stop = useRef<AbortController | null>(null);
  const read = useCallback((url: string) => { const code = url.split('#')[1] ?? ''; setFile(''); if (code) void unseal(code).then(r => { setFound(r ?? 'mal'); if (r) earn('verifica'); }); }, []);
  useEffect(() => { document.title = 'OLEA · Verificar'; read(location.href); const change = () => read(location.href); addEventListener('hashchange', change); return () => { removeEventListener('hashchange', change); stop.current?.abort(); }; }, [read]);
  const check = async (f?: File) => {
    if (!f) return; const bytes = await f.arrayBuffer(), hash = await sha256(bytes);
    if (found && found !== 'mal' && found.token.kind === 'reporte') { let own = ''; try { const { checksum: _, ...rest } = JSON.parse(new TextDecoder().decode(bytes)); void _; own = await sha256(JSON.stringify(rest, null, 1)); } catch { /* no es JSON */ } setFile([hash, own].includes(found.token.sha256) ? 'Es el archivo original: su huella coincide.' : 'No coincide: este archivo cambió o es de otro reporte.'); return; }
    try { const p = await verify(JSON.parse(new TextDecoder().decode(bytes))); setFile(!p.passport ? 'No es un archivo de OLEA que se pueda comprobar.' : !p.ok ? 'El pasaporte cambió después de la firma.' : found && found !== 'mal' ? p.key === found.key ? `La tarjeta y el pasaporte los firmó el mismo aparato. Titular declarado: ${p.passport.holder.name || 'sin nombre'}.` : 'El pasaporte es válido, pero lo firmó otro aparato.' : `Pasaporte sin cambios. Titular declarado: ${p.passport.holder.name || 'sin nombre'}. Llave ${p.key}.`); } catch { setFile(`Huella SHA-256: ${hash}`); }
  };
  const tap = async () => { stop.current = new AbortController(); setWait(true); try { read(await nfcRead(stop.current.signal)); } catch (e) { setFile(e instanceof Error ? e.message : ''); } setWait(false); };
  const token = found && found !== 'mal' ? found.token : null;
  return <div className="pass"><nav><Link to="/observatory">Volver al mapa</Link></nav>{!(token?.kind === 'tarjeta' && token.base) && <h1 className="pass-title">Verificar</h1>}
    {!found && <p>Abre esta página con el código QR de un reporte o acercando una tarjeta de OLEA. También puedes elegir un archivo.</p>}
    {found === 'mal' && <p className="pass-bad" role="alert">El código no es válido: está incompleto o alguien lo cambió.</p>}
    {token?.kind === 'muestra' && <section className="pass-proof"><p className={token.until * 1000 > Date.now() ? 'pass-ok' : 'pass-bad'}>{token.until * 1000 > Date.now() ? 'Firma válida' : 'La firma es válida, pero este código ya venció. Pide uno nuevo.'}</p><dl>{([['nombre', 'Nombre'], ['orcid', 'ORCID'], ['viaje', 'Campaña'], ['registros', 'Registros'], ['sellos', 'Sellos'], ['sur60', 'Registró al sur de 60° S']] as const).map(([k, label]) => token.shown[k] && <div key={k}><dt>{label}</dt><dd>{token.shown[k]}</dd></div>)}<div><dt>Llave</dt><dd><code>{(found as { key: string }).key}</code></dd></div></dl><p>El titular eligió estos datos y los firmó con su aparato. Nadie más los ha comprobado. No sirve como identificación.</p></section>}
    {token?.kind === 'tarjeta' && token.base && <LiveCard base={token.base} />}
    {token && token.kind !== 'muestra' && <section className="pass-proof"><p className="pass-ok">Firma válida</p><dl>
      {token.kind === 'tarjeta' ? <><div><dt>Credencial</dt><dd>{token.id}</dd></div><div><dt>Emitida</dt><dd>{token.date}</dd></div></> : <><div><dt>Reporte del</dt><dd>{token.date}</dd></div><div><dt>Autor</dt><dd>{token.orcid ? <a href={`https://orcid.org/${token.orcid}`} target="_blank" rel="noreferrer">orcid.org/{token.orcid}</a> : 'sin ORCID'}</dd></div><div><dt>Huella SHA-256</dt><dd><code>{token.sha256.match(/.{8}/g)!.join(' ')}</code></dd></div></>}
      <div><dt>Llave</dt><dd><code>{(found as { key: string }).key}</code></dd></div></dl>
      <p>{token.kind === 'tarjeta' ? 'La firmó un aparato con esa llave. No dice quién es la persona ni le da acceso a nada. Para saber más, pide su archivo de pasaporte y compruébalo aquí.' : 'La huella y el ORCID no cambiaron desde la firma. La fecha es la del aparato que firmó y el ORCID lo declara el autor: compara la llave con la que él publique. No reemplaza un registro de derechos de autor.'}</p></section>}
    <section><label className="pass-main pass-file">{token?.kind === 'reporte' ? 'Comparar con el archivo de datos' : 'Elegir archivo'}<input type="file" onChange={e => { void check(e.target.files?.[0]); e.target.value = ''; }} /></label>
      {nfcWay() && <button type="button" className="pass-main" onClick={() => void tap()} disabled={wait}>{wait ? 'Acerca la tarjeta…' : 'Leer una tarjeta NFC'}</button>}<p role="status">{file}</p></section></div>;
}
