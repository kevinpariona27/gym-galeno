import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { AppBar, Field, Notice, Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, failureOf, useTask } from './api.js';
import { AccountSettings } from './account-settings.js';
import './theme.css';

const narrow = 'mx-auto my-6 w-full max-w-md';
type Access = 'checking' | 'unreachable' | 'signedOut' | 'mustChange' | 'denied' | 'ready';

export type Identity = { staffId: string; name: string; role: "Admin" | "Reception" | "Trainer" };
const roleNames: Record<Identity['role'], string> = {
  Admin: 'Administración',
  Reception: 'Recepción',
  Trainer: 'Entrenador'
};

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
export function StaffPage({ children, routes }: {
  children: (identity: Identity, onSignedOut: () => void) => ReactNode;
  routes: Record<Identity['role'], readonly (readonly [string, string])[]>;
}) {
  const name = 'Personal';
  const className = 'max-w-6xl';
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [access, setAccess] = useState<Access>('checking');
  const [notice, setNotice] = useState('');
  const [offline, setOffline] = useState(!navigator.onLine);
  const leave = useTask('load');
  const check = async (afterSignIn = false) => {
    try {
      const current = await api<Identity>('GET', '/sessions/current');
      const allowed = routes[current.role];
      if (afterSignIn || window.location.pathname === '/staff') window.history.replaceState(null, '', allowed[0][0]);
      setIdentity(current);
      setAccess(allowed.some(([href]) => href === window.location.pathname) ? 'ready' : 'denied');
    } catch (error) {
      setIdentity(null);
      const failure = failureOf(error);
      setAccess(failure?.status === 401 ? 'signedOut' : failure?.code === 'password_change_required' ? 'mustChange' : 'unreachable');
    }
  };
  const signedOut = (message: string) => { setIdentity(null); setNotice(message); setAccess('signedOut'); };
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
  return <div data-density="compact" className="staff-workspace">
    <a href="#contenido-principal" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:font-medium focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring">Saltar al contenido</a>
    <AppBar className={className}>
      {inside && <nav aria-label="Personal" className="flex flex-wrap items-center gap-x-4 gap-y-1 sm:gap-x-5">
        {identity && routes[identity.role].map(([href, label]) => <a key={href} href={href}
          aria-current={href === window.location.pathname ? 'page' : undefined}
          className="py-2 underline-offset-8 hover:underline aria-[current=page]:font-semibold aria-[current=page]:underline">{label}</a>)}
        {identity && <span className="text-sm text-muted-foreground">{identity.name} · {roleNames[identity.role]}</span>}
        {identity && <AccountSettings key={identity.staffId} account={{ kind: 'staff', id: identity.staffId }}
          offline={offline} onSessionEnded={message => message ? signedOut(message) : expired()} />}
        <Button type="button" variant="ghost" className="max-sm:px-3" disabled={leave.busy} onClick={() => void leave.run(async () => {
          await api('DELETE', '/sessions/current');
          signedOut('Cerraste sesión.');
        })}>Cerrar sesión</Button>
      </nav>}
    </AppBar>
    <main id="contenido-principal" tabIndex={-1} className={`mx-auto grid w-full grid-cols-1 gap-5 px-5 py-6 md:px-8 md:py-8 ${className}`}>
      {offline && <Notice kind="warning"><strong>Sin conexión.</strong> Las operaciones requieren conexión.</Notice>}
      {leave.error && <Notice kind="destructive">No se confirmó el cierre de sesión. {leave.error}</Notice>}
      {/* Disabling the whole screen keeps typed details in place while offline. */}
      <fieldset className="grid min-w-0 gap-5" disabled={offline}>
        {access === 'checking' && <p role="status">Cargando {name}…</p>}
        {access === 'unreachable' && <Panel className={narrow}><h1 className="text-4xl">{name} no está disponible</h1>
          <p>El servidor no respondió. Revisa la conexión.</p><Button type="button" onClick={() => void check()}>Intentar otra vez</Button></Panel>}
        {access === 'signedOut' && <SignIn page={name} notice={notice} onDone={async () => { setNotice(''); await check(true); }} />}
        {access === 'mustChange' && <ChangePassword onSignedOut={expired}
          onDone={() => signedOut('Contraseña cambiada. Inicia sesión con la nueva.')} />}
        {access === 'denied' && <Panel className={narrow}><h1 className="text-4xl">Acceso restringido</h1>
          <p>Elige una página de tu cargo.</p></Panel>}
        {access === 'ready' && identity && children(identity, expired)}
      </fieldset>
    </main>
  </div>;
}
