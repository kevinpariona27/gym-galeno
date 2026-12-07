import { useEffect, useState, type FormEvent } from 'react';
import { api, useTask } from './api.js';
import { qrModules } from './entry-code.js';

/** Codes last 60 seconds. Counting from arrival keeps a wrong device clock harmless. */
const renewAfter = 50_000;
const quiet = 4;

export function EntryQr({ offline, onSignedOut }: { offline: boolean; onSignedOut: () => void }) {
  const [token, setToken] = useState('');
  const { busy, error, run } = useTask('entryQr', onSignedOut);
  const renew = () => run(async () => {
    setToken('');
    setToken((await api<{ token: string }>('POST', '/me/entry-qr')).token);
  });
  useEffect(() => {
    if (!token) return;
    // Stop when nobody is looking; otherwise the phone would keep asking for codes in a pocket.
    const timer = window.setTimeout(() => { if (document.hidden || offline) setToken(''); else void renew(); }, renewAfter);
    return () => window.clearTimeout(timer);
  }, [token, offline]);
  const modules = token ? qrModules(token) : [];
  const side = modules.length + quiet * 2;
  return <section className="card entry-qr" aria-labelledby="entry-title">
    <h2 id="entry-title">Enter the gym</h2>
    {token ? <>
      <svg viewBox={`0 0 ${side} ${side}`} role="img" aria-label="Entry QR code" shapeRendering="crispEdges">
        <rect width={side} height={side} fill="#fff" />
        <path d={modules.flatMap((row, y) => row.map((dark, x) => dark ? `M${x + quiet} ${y + quiet}h1v1h-1z` : '')).join('')} fill="#000" />
      </svg>
      <p>Show this to reception. It works once and renews by itself.</p>
      <button type="button" className="secondary" onClick={() => setToken('')}>Hide QR</button>
    </> : <>
      <p>Reception scans your QR and checks your photo.</p>
      <button type="button" disabled={busy || offline} onClick={() => void renew()}>Show entry QR</button>
    </>}
    {error && <p className="alert" role="alert">{error}</p>}
  </section>;
}

export function UseAccessCode({ offline, onDone }: { offline: boolean; onDone: (dni: string) => void }) {
  const [dni, setDni] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run } = useTask('useCode');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => { await api('POST', '/activation', { dni, code: code.trim(), password }); onDone(dni); });
  };
  return <form onSubmit={submit}>
    <p>Reception gives you an 8-character code the first time.</p>
    <label>DNI<input autoComplete="username" inputMode="numeric" pattern="[0-9]{8}" title="8 digits" required value={dni} onChange={e => setDni(e.target.value)} /></label>
    <label>Access code<input autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} pattern="\s*\S{8}\s*" title="8 characters, with the same capital letters" required value={code} onChange={e => setCode(e.target.value)} /></label>
    <label>New password (at least 15 characters)<input type="password" autoComplete="new-password" minLength={15} maxLength={128} required value={password} onChange={e => setPassword(e.target.value)} /></label>
    {error && <p className="alert" role="alert">{error}</p>}
    <button disabled={busy || offline}>Create password</button>
  </form>;
}
