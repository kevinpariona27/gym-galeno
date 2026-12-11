import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AppBar, Field, Notice, Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, useTask } from './api.js';
import { accessToken } from './reception-utils.js';
import './theme.css';

/** Opened from the link that an administrator creates. The key travels after `#`, which browsers never send to the server. */
export default function StaffAccess() {
  const [token] = useState(() => accessToken(window.location.hash));
  const [password, setPassword] = useState('');
  const [repeated, setRepeated] = useState('');
  const [done, setDone] = useState(false);
  const successHeading = useRef<HTMLHeadingElement>(null);
  const { busy, error, run } = useTask('newPassword');
  useEffect(() => {
    document.title = 'Crea tu contraseña | Gym Galeno';
    // Keep the key out of the address bar and the history of a shared computer.
    window.history.replaceState(null, '', window.location.pathname);
    // A recovery link can change only the fragment in this tab. Leave in-page anchors alone.
    const restart = () => { if (accessToken(window.location.hash)) window.location.reload(); };
    window.addEventListener('hashchange', restart);
    return () => window.removeEventListener('hashchange', restart);
  }, []);
  useEffect(() => { if (done) successHeading.current?.focus(); }, [done]);
  const different = repeated !== '' && repeated !== password;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (password !== repeated) return;
    void run(async () => {
      await api('POST', '/recovery/completions', { token, newPassword: password });
      setPassword('');
      setRepeated('');
      setDone(true);
    });
  };
  return <>
    <a href="#contenido-principal" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:font-medium focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring">Saltar al contenido</a>
    <AppBar className="max-w-5xl" />
    <main id="contenido-principal" tabIndex={-1} className="mx-auto w-full max-w-md px-5 py-8">
      {done ? <Panel><h1 ref={successHeading} tabIndex={-1} className="text-4xl">Ya puedes entrar</h1>
        <p role="status">Tu contraseña quedó guardada. Inicia sesión con tu correo.</p>
        <Button asChild size="lg"><a href="/staff">Iniciar sesión</a></Button></Panel>
        : !token ? <Panel><h1 className="text-4xl">Falta el enlace</h1>
          <p>Para crear tu contraseña necesitas el QR que te muestra administración en persona. Sirve una sola vez, durante 30 minutos.</p></Panel>
          : <form onSubmit={submit}><Panel>
            <h1 className="text-4xl">Crea tu contraseña</h1>
            <p>Usa 15 caracteres como mínimo; una frase corta es fácil de recordar. Nadie más debe conocerla.</p>
            <Field label="Contraseña nueva"><Input type="password" autoComplete="new-password" required minLength={15} maxLength={128} value={password} onChange={e => setPassword(e.target.value)} /></Field>
            <div className="grid gap-2">
              <Field label="Repite la contraseña"><Input type="password" autoComplete="new-password" required maxLength={128} value={repeated}
                aria-invalid={different} aria-describedby="access-repeat" onChange={e => setRepeated(e.target.value)} /></Field>
              <p id="access-repeat" className="text-destructive empty:hidden">{different && 'Las contraseñas no son iguales.'}</p>
            </div>
            {error && <Notice kind="destructive">{error}</Notice>}
            <Button size="lg" disabled={busy || different}>Guardar contraseña</Button>
          </Panel></form>}
    </main>
  </>;
}
