import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AppBar, Field, Notice, Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, failureOf, useTask } from './api.js';
import { ScanEntry } from './entry-scan.js';
import ReceptionCash from './reception-cash.js';
import { MemberPanel, RegisterMember, type Member } from './reception-member.js';
import ReceptionPromotions from './reception-promotions.js';
import type { Promotion } from './reception-utils.js';
import './theme.css';

const narrow = 'mx-auto my-6 w-full max-w-md';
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
  return <form onSubmit={submit}><Panel className={narrow}>
    <h1 className="text-4xl">Inicia sesión en Recepción</h1>
    {notice && <Notice kind="success">{notice}</Notice>}
    <Field label="Correo"><Input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></Field>
    <Field label="Contraseña"><Input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></Field>
    {error && <Notice kind="destructive">{error}</Notice>}
    <Button size="lg" disabled={busy}>Iniciar sesión</Button>
  </Panel></form>;
}

function ChangePassword({ onDone, onSignedOut }: { onDone: () => void; onSignedOut: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { busy, error, run } = useTask('changePassword', onSignedOut);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => { await api('PATCH', '/me/password', { currentPassword: current, newPassword: next }); onDone(); });
  };
  return <form onSubmit={submit}><Panel className={narrow}>
    <h1 className="text-4xl">Elige tu contraseña</h1>
    <p>Cambia la contraseña temporal antes de empezar. Usa 15 caracteres como mínimo; una frase corta es fácil de recordar.</p>
    <Field label="Contraseña temporal"><Input type="password" autoComplete="current-password" required value={current} onChange={e => setCurrent(e.target.value)} /></Field>
    <Field label="Contraseña nueva"><Input type="password" autoComplete="new-password" required minLength={15} maxLength={128} value={next} onChange={e => setNext(e.target.value)} /></Field>
    {error && <Notice kind="destructive">{error}</Notice>}
    <Button size="lg" disabled={busy}>Cambiar contraseña</Button>
  </Panel></form>;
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
    {/* The DNI is the one loud element: every task at the desk starts here. */}
    <form className="rounded-lg bg-sand p-5 md:p-6" onSubmit={find}>
      <label htmlFor="rx-dni" className="font-medium">DNI del socio</label>
      <div className="mt-2 flex flex-wrap gap-3">
        <Input id="rx-dni" className="h-16 flex-[1_1_16rem] px-4 font-display text-4xl font-semibold tracking-wider tabular-nums placeholder:tracking-normal" ref={input} inputMode="numeric" autoComplete="off" required pattern="[0-9]{8}" maxLength={8}
          title="8 dígitos" placeholder="8 dígitos" readOnly={busy} value={dni}
          onChange={e => { setDni(e.target.value.replace(/\D/g, '')); clear(); }} />
        <Button className="h-16 px-8 text-lg max-sm:flex-1" disabled={busy}>Buscar socio</Button>
        <Button type="button" variant="outline" className="h-16 px-6 text-lg max-sm:flex-1" disabled={busy} onClick={() => { clear(); setDni(''); setScanning(true); }}>Escanear QR</Button>
      </div>
    </form>
    {error && <Notice kind="destructive">{error}</Notice>}
    {loading.error && <Notice kind="destructive" action={<Button type="button" variant="outline" onClick={loadOffers}>Cargar otra vez</Button>}>No se cargaron las promociones. {loading.error}</Notice>}
    {scanning && <ScanEntry onClose={() => setScanning(false)} onSignedOut={onSignedOut} />}
    {unknownDni && <RegisterMember key={unknownDni} dni={unknownDni} onSignedOut={onSignedOut}
      onRegistered={created => { setUnknownDni(''); setMember(created); }} />}
    {member && <MemberPanel key={member.id} member={member}
      promotions={offers.promotions.filter(item => item.status === 'active')} onSignedOut={onSignedOut} />}
    <div className="mt-6 border-b">
      <ReceptionCash onSignedOut={onSignedOut} />
      {offers.canManage && <ReceptionPromotions promotions={offers.promotions} onChanged={loadOffers} onSignedOut={onSignedOut} />}
    </div>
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
  return <div data-density="compact">
    <AppBar className="max-w-6xl">
        {inside && <nav className="flex items-center gap-3 sm:gap-5">
          <a href="/staff" className="py-2 underline-offset-8 hover:underline">Paneles</a>
          <Button type="button" variant="outline" className="max-sm:px-3" disabled={leave.busy} onClick={() => void leave.run(async () => {
            await api('DELETE', '/sessions/current');
            signedOut('Cerraste sesión.');
          })}>Cerrar sesión</Button>
        </nav>}
    </AppBar>
    <main className="mx-auto grid w-full grid-cols-1 max-w-6xl gap-5 px-5 py-6 md:px-8 md:py-8">
      {offline && <Notice kind="warning"><strong>Sin conexión.</strong> No se puede registrar, vender, cobrar ni dejar entrar hasta que vuelva.</Notice>}
      {leave.error && <Notice kind="destructive">No se confirmó el cierre de sesión. {leave.error}</Notice>}
      {/* Disabling the whole desk keeps typed details in place while offline. */}
      <fieldset className="grid min-w-0 gap-5" disabled={offline}>
        {access === 'checking' && <p role="status">Cargando Recepción…</p>}
        {access === 'unreachable' && <Panel className={narrow}><h1 className="text-4xl">Recepción no está disponible</h1>
          <p>El servidor no respondió. Revisa la conexión.</p><Button type="button" onClick={() => void check()}>Intentar otra vez</Button></Panel>}
        {access === 'signedOut' && <SignIn notice={notice} onDone={async () => { setNotice(''); await check(); }} />}
        {access === 'mustChange' && <ChangePassword onSignedOut={expired}
          onDone={() => signedOut('Contraseña cambiada. Inicia sesión con la nueva.')} />}
        {access === 'denied' && <Panel className={narrow}><h1 className="text-4xl">Esta página es de Recepción</h1>
          <p>Tu cuenta no atiende en recepción. Cierra sesión para usar otra.</p></Panel>}
        {access === 'ready' && <Desk onSignedOut={expired} />}
      </fieldset>
    </main>
  </div>;
}
