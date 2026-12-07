import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, failureOf, useTask } from './api.js';
import { ScanEntry } from './entry-scan.js';
import ReceptionCash from './reception-cash.js';
import { MemberPanel, RegisterMember, type Member } from './reception-member.js';
import ReceptionPromotions from './reception-promotions.js';
import type { Promotion } from './reception-utils.js';
import './style.css';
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
    <h1>Inicia sesión en Recepción</h1>
    {notice && <p className="notice" role="status">{notice}</p>}
    <label>Correo<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label>
    <label>Contraseña<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
    {error && <p className="alert" role="alert">{error}</p>}
    <button disabled={busy}>Iniciar sesión</button>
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
    <h1>Elige tu contraseña</h1>
    <p>Cambia la contraseña temporal antes de empezar. Usa 15 caracteres como mínimo; una frase corta es fácil de recordar.</p>
    <label>Contraseña temporal<input type="password" autoComplete="current-password" required value={current} onChange={e => setCurrent(e.target.value)} /></label>
    <label>Contraseña nueva<input type="password" autoComplete="new-password" required minLength={15} maxLength={128} value={next} onChange={e => setNext(e.target.value)} /></label>
    {error && <p className="alert" role="alert">{error}</p>}
    <button disabled={busy}>Cambiar contraseña</button>
  </form>;
}

function Desk({ onSignedOut }: { onSignedOut: () => void }) {
  const [dni, setDni] = useState('');
  const [member, setMember] = useState<Member | null>(null);
  const [unknownDni, setUnknownDni] = useState('');
  const [scanning, setScanning] = useState(false);
  const { busy, error, run } = useTask('find', onSignedOut);
  const [offers, setOffers] = useState<{ canManage: boolean; promotions: Promotion[] }>({ canManage: false, promotions: [] });
  const loading = useTask('load', onSignedOut);
  const loadOffers = () => void loading.run(async () => setOffers(await api('GET', '/promotions')));
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); loadOffers(); }, []);

  const clear = () => { setMember(null); setUnknownDni(''); setScanning(false); };
  const find = (event: FormEvent) => {
    event.preventDefault();
    clear();
    loadOffers();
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
      <label htmlFor="rx-dni">DNI del socio</label>
      <div>
        <input id="rx-dni" ref={input} inputMode="numeric" autoComplete="off" required pattern="[0-9]{8}" maxLength={8}
          title="8 dígitos" placeholder="8 dígitos" readOnly={busy} value={dni}
          onChange={e => { setDni(e.target.value.replace(/\D/g, '')); clear(); }} />
        <button disabled={busy}>Buscar socio</button>
          <button type="button" className="secondary" disabled={busy} onClick={() => { clear(); setDni(''); setScanning(true); }}>Escanear QR</button>
      </div>
    </form>
    {error && <p className="alert" role="alert">{error}</p>}
    {loading.error && <p className="alert" role="alert">No se cargaron las promociones. {loading.error} <button type="button" className="secondary" onClick={loadOffers}>Cargar otra vez</button></p>}
    {scanning && <ScanEntry onClose={() => setScanning(false)} onSignedOut={onSignedOut} />}
    {unknownDni && <RegisterMember key={unknownDni} dni={unknownDni} onSignedOut={onSignedOut}
      onRegistered={created => { setUnknownDni(''); setMember(created); }} />}
    {member && <MemberPanel key={member.id} member={member}
      promotions={offers.promotions.filter(item => item.status === 'active')} onSignedOut={onSignedOut} />}
    <ReceptionCash onSignedOut={onSignedOut} />
    {offers.canManage && <ReceptionPromotions promotions={offers.promotions} onChanged={loadOffers} onSignedOut={onSignedOut} />}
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
    document.title = 'Recepción | Gym Galeno';
    void check();
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('offline', update);
    window.addEventListener('online', update);
    return () => { window.removeEventListener('offline', update); window.removeEventListener('online', update); };
  }, []);
  const expired = () => signedOut('Tu sesión terminó. Inicia sesión otra vez.');
  const inside = access === 'ready' || access === 'mustChange' || access === 'denied';
  return <>
    <header>
      <div className="header-inner rx-header">
        <strong>Gym Galeno</strong>
        {inside && <nav>
          <a href="/staff">Paneles</a>
          <button type="button" disabled={leave.busy} onClick={() => void leave.run(async () => {
            await api('DELETE', '/sessions/current');
            signedOut('Cerraste sesión.');
          })}>Cerrar sesión</button>
        </nav>}
      </div>
    </header>
    <main className="rx-main">
      {offline && <p className="banner" role="status"><strong>Sin conexión.</strong> No se puede registrar, vender, cobrar ni dejar entrar hasta que vuelva.</p>}
      {leave.error && <p className="alert" role="alert">No se confirmó el cierre de sesión. {leave.error}</p>}
      {/* Disabling the whole desk keeps typed details in place while offline. */}
      <fieldset className="rx-desk" disabled={offline}>
        {access === 'checking' && <p role="status">Cargando Recepción…</p>}
        {access === 'unreachable' && <div className="rx-panel rx-narrow"><h1>Recepción no está disponible</h1>
          <p>El servidor no respondió. Revisa la conexión.</p><button type="button" onClick={() => void check()}>Intentar otra vez</button></div>}
        {access === 'signedOut' && <SignIn notice={notice} onDone={async () => { setNotice(''); await check(); }} />}
        {access === 'mustChange' && <ChangePassword onSignedOut={expired}
          onDone={() => signedOut('Contraseña cambiada. Inicia sesión con la nueva.')} />}
        {access === 'denied' && <div className="rx-panel rx-narrow"><h1>Esta página es de Recepción</h1>
          <p>Tu cuenta no atiende en recepción. Cierra sesión para usar otra.</p></div>}
        {access === 'ready' && <Desk onSignedOut={expired} />}
      </fieldset>
    </main>
  </>;
}
