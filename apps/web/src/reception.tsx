import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, failureOf, useTask } from './api.js';
import { ScanEntry } from './entry-scan.js';
import ReceptionCash from './reception-cash.js';
import { MemberPanel, RegisterMember, type Member } from './reception-member.js';
import './reception.css';

type Access = 'checking' | 'unreachable' | 'signedOut' | 'mustChange' | 'denied' | 'ready';

// Reading the trainer list is allowed to exactly the roles that work at the desk.
async function readAccess(): Promise<Access> {
  try { await api('GET', '/trainers'); return 'ready'; }
  catch (error) {
    const failure = failureOf(error);
    if (failure?.status === 401) return 'signedOut';
    if (failure?.code === 'password_change_required') return 'mustChange';
    return failure?.status === 403 ? 'denied' : 'unreachable';
  }
}

function SignIn({ notice, onDone }: { notice: string; onDone: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, error, run } = useTask('signIn');
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      try { await api('POST', '/sessions/staff', { email, password }); } finally { setPassword(''); }
      await onDone();
    });
  };
  return <form className="rx-panel rx-narrow" onSubmit={submit}>
    <h1>Sign in to reception</h1>
    {notice && <p className="notice" role="status">{notice}</p>}
    <label>Email<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label>
    <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
    {error && <p className="alert" role="alert">{error}</p>}
    <button disabled={busy}>Sign in</button>
  </form>;
}

function ChangePassword({ onDone, onSignedOut }: { onDone: () => void; onSignedOut: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { busy, error, run } = useTask('changePassword', onSignedOut);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => { await api('PATCH', '/me/password', { currentPassword: current, newPassword: next }); onDone(); });
  };
  return <form className="rx-panel rx-narrow" onSubmit={submit}>
    <h1>Choose your own password</h1>
    <p>Replace the temporary password before you start. Use at least 15 characters; a short phrase is easy to remember.</p>
    <label>Temporary password<input type="password" autoComplete="current-password" required value={current} onChange={e => setCurrent(e.target.value)} /></label>
    <label>New password<input type="password" autoComplete="new-password" required minLength={15} maxLength={128} value={next} onChange={e => setNext(e.target.value)} /></label>
    {error && <p className="alert" role="alert">{error}</p>}
    <button disabled={busy}>Change password</button>
  </form>;
}

function Desk({ onSignedOut }: { onSignedOut: () => void }) {
  const [dni, setDni] = useState('');
  const [member, setMember] = useState<Member | null>(null);
  const [unknownDni, setUnknownDni] = useState('');
  const [scanning, setScanning] = useState(false);
  const { busy, error, run } = useTask('find', onSignedOut);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => input.current?.focus(), []);

  const clear = () => { setMember(null); setUnknownDni(''); setScanning(false); };
  const find = (event: FormEvent) => {
    event.preventDefault();
    clear();
    void run(async () => {
      try { setMember(await api<Member>('POST', '/members/lookups', { dni })); }
      catch (caught) {
        if (failureOf(caught)?.status !== 404) throw caught;
        setUnknownDni(dni);
      }
    });
  };
  return <>
    <form className="rx-find" onSubmit={find}>
      <label htmlFor="rx-dni">Member DNI</label>
      <div>
        <input id="rx-dni" ref={input} inputMode="numeric" autoComplete="off" required pattern="[0-9]{8}" maxLength={8}
          title="8 digits" placeholder="8 digits" readOnly={busy} value={dni}
          onChange={e => { setDni(e.target.value.replace(/\D/g, '')); clear(); }} />
        <button disabled={busy}>Find member</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => { clear(); setDni(''); setScanning(true); }}>Scan QR</button>
      </div>
    </form>
    {error && <p className="alert" role="alert">{error}</p>}
    {scanning && <ScanEntry onClose={() => setScanning(false)} onSignedOut={onSignedOut} />}
    {unknownDni && <RegisterMember key={unknownDni} dni={unknownDni} onSignedOut={onSignedOut}
      onRegistered={created => { setUnknownDni(''); setMember(created); }} />}
    {member && <MemberPanel key={member.id} member={member} onSignedOut={onSignedOut} />}
    <ReceptionCash onSignedOut={onSignedOut} />
  </>;
}

export default function Reception() {
  const [access, setAccess] = useState<Access>('checking');
  const [notice, setNotice] = useState('');
  const [offline, setOffline] = useState(!navigator.onLine);
  const leave = useTask('load');
  const check = async () => setAccess(await readAccess());
  const signedOut = (message: string) => { setNotice(message); setAccess('signedOut'); };
  useEffect(() => {
    document.title = 'Gym | Reception';
    void check();
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('offline', update);
    window.addEventListener('online', update);
    return () => { window.removeEventListener('offline', update); window.removeEventListener('online', update); };
  }, []);
  const expired = () => signedOut('Your session ended. Sign in again.');
  const inside = access === 'ready' || access === 'mustChange' || access === 'denied';
  return <>
    <header>
      <div className="header-inner rx-header">
        <strong>Gym reception</strong>
        {inside && <nav>
          <a href="/staff">Dashboards</a>
          <button type="button" disabled={leave.busy} onClick={() => void leave.run(async () => {
            await api('DELETE', '/sessions/current');
            signedOut('Signed out.');
          })}>Sign out</button>
        </nav>}
      </div>
    </header>
    <main className="rx-main">
      {offline && <p className="banner" role="status"><strong>You are offline.</strong> Nothing can be registered, sold or charged until the connection returns.</p>}
      {leave.error && <p className="alert" role="alert">Sign-out was not confirmed. {leave.error}</p>}
      {/* Disabling the whole desk keeps typed details in place while offline. */}
      <fieldset className="rx-desk" disabled={offline}>
        {access === 'checking' && <p role="status">Loading reception…</p>}
        {access === 'unreachable' && <div className="rx-panel rx-narrow"><h1>Reception is not available</h1>
          <p>The server did not answer. Check the connection.</p><button type="button" onClick={() => void check()}>Try again</button></div>}
        {access === 'signedOut' && <SignIn notice={notice} onDone={async () => { setNotice(''); await check(); }} />}
        {access === 'mustChange' && <ChangePassword onSignedOut={expired}
          onDone={() => signedOut('Password changed. Sign in with the new one.')} />}
        {access === 'denied' && <div className="rx-panel rx-narrow"><h1>This page is for reception</h1>
          <p>Your account does not work at the front desk. Sign out to use another account.</p></div>}
        {access === 'ready' && <Desk onSignedOut={expired} />}
      </fieldset>
    </main>
  </>;
}
