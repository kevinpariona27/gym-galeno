import { useEffect, useState, type FormEvent } from 'react';
import { Field, Notice, Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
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
  return <Panel role="region" aria-labelledby="entry-title">
    <h2 id="entry-title" className="text-3xl">Entra al gym</h2>
    {token ? <>
      <svg viewBox={`0 0 ${side} ${side}`} role="img" aria-label="Código QR de ingreso" className="w-full max-w-85 rounded-lg border" shapeRendering="crispEdges">
        <rect width={side} height={side} fill="#fff" />
        <path d={modules.flatMap((row, y) => row.map((dark, x) => dark ? `M${x + quiet} ${y + quiet}h1v1h-1z` : '')).join('')} fill="#000" />
      </svg>
      <p>Muéstralo en recepción. Sirve una sola vez y se renueva solo.</p>
      <Button type="button" variant="outline" onClick={() => setToken('')}>Ocultar QR</Button>
    </> : <>
      <p>Recepción escanea tu QR y compara tu foto.</p>
      <Button type="button" size="lg" disabled={busy || offline} onClick={() => void renew()}>Mostrar mi QR</Button>
    </>}
    {error && <Notice kind="destructive">{error}</Notice>}
  </Panel>;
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
  return <form onSubmit={submit} className="grid gap-5">
    <p>Recepción te da un código de 8 caracteres la primera vez.</p>
    <Field label="DNI"><Input autoComplete="username" inputMode="numeric" pattern="[0-9]{8}" title="8 dígitos" required value={dni} onChange={e => setDni(e.target.value)} /></Field>
    <Field label="Código de acceso"><Input autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} pattern="\s*\S{8}\s*" title="8 caracteres, con las mismas mayúsculas" required value={code} onChange={e => setCode(e.target.value)} /></Field>
    <Field label="Contraseña nueva (15 caracteres como mínimo)"><Input type="password" autoComplete="new-password" minLength={15} maxLength={128} required value={password} onChange={e => setPassword(e.target.value)} /></Field>
    {error && <Notice kind="destructive">{error}</Notice>}
    <Button size="lg" disabled={busy || offline}>Crear contraseña</Button>
  </form>;
}
