import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AppBar, Field, Notice, Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, failureOf, useTask } from './api.js';
import './theme.css';

const narrow = 'mx-auto my-6 w-full max-w-md';
type Access = 'checking' | 'unreachable' | 'signedOut' | 'mustChange' | 'denied' | 'ready';

async function readAccess(probe: string): Promise<Access> {
  try { await api('GET', probe); return 'ready'; }
  catch (error) {
    const failure = failureOf(error);
    if (failure?.status === 401) return 'signedOut';
    if (failure?.code === 'password_change_required') return 'mustChange';
    return failure?.status === 403 ? 'denied' : 'unreachable';
  }
}

function SignIn({ page, notice, onDone }: { page: string; notice: string; onDone: () => Promise<void> }) {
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
    <h1 className="text-4xl">Inicia sesión en {page}</h1>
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

/** Sign-in, first password change, connection notice and top bar around one staff screen. */
export function StaffPage({ name, probe, className, density, links, denied, offline: offlineText, children }: {
  name: string;
  /** A read that exactly the roles of this screen may make. */
  probe: string;
  className: string; density?: 'compact'; links: [href: string, label: string][]; denied: string; offline: string;
  children: (onSignedOut: () => void) => ReactNode;
}) {
  const [access, setAccess] = useState<Access>('checking');
  const [notice, setNotice] = useState('');
  const [offline, setOffline] = useState(!navigator.onLine);
  const leave = useTask('load');
  const check = async () => setAccess(await readAccess(probe));
  const signedOut = (message: string) => { setNotice(message); setAccess('signedOut'); };
  useEffect(() => {
    document.title = `${name} | Gym Galeno`;
    void check();
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener('offline', update);
    window.addEventListener('online', update);
    return () => { window.removeEventListener('offline', update); window.removeEventListener('online', update); };
  }, []);
  const expired = () => signedOut('Tu sesión terminó. Inicia sesión otra vez.');
  const inside = access === 'ready' || access === 'mustChange' || access === 'denied';
  return <div data-density={density}>
    <AppBar className={className}>
      {inside && <nav className="flex items-center gap-3 sm:gap-5">
        {links.map(([href, label]) => <a key={href} href={href} className="py-2 underline-offset-8 hover:underline">{label}</a>)}
        <Button type="button" variant="outline" className="max-sm:px-3" disabled={leave.busy} onClick={() => void leave.run(async () => {
          await api('DELETE', '/sessions/current');
          signedOut('Cerraste sesión.');
        })}>Cerrar sesión</Button>
      </nav>}
    </AppBar>
    <main className={`mx-auto grid w-full grid-cols-1 gap-5 px-5 py-6 md:px-8 md:py-8 ${className}`}>
      {offline && <Notice kind="warning"><strong>Sin conexión.</strong> {offlineText}</Notice>}
      {leave.error && <Notice kind="destructive">No se confirmó el cierre de sesión. {leave.error}</Notice>}
      {/* Disabling the whole screen keeps typed details in place while offline. */}
      <fieldset className="grid min-w-0 gap-5" disabled={offline}>
        {access === 'checking' && <p role="status">Cargando {name}…</p>}
        {access === 'unreachable' && <Panel className={narrow}><h1 className="text-4xl">{name} no está disponible</h1>
          <p>El servidor no respondió. Revisa la conexión.</p><Button type="button" onClick={() => void check()}>Intentar otra vez</Button></Panel>}
        {access === 'signedOut' && <SignIn page={name} notice={notice} onDone={async () => { setNotice(''); await check(); }} />}
        {access === 'mustChange' && <ChangePassword onSignedOut={expired}
          onDone={() => signedOut('Contraseña cambiada. Inicia sesión con la nueva.')} />}
        {access === 'denied' && <Panel className={narrow}><h1 className="text-4xl">Esta página es de {name}</h1>
          <p>{denied}</p></Panel>}
        {access === 'ready' && children(expired)}
      </fieldset>
    </main>
  </div>;
}
