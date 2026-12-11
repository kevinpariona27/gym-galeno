import { useEffect, useState, type FormEvent } from 'react';
import { Field, Notice } from '@/components/app';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, failureOf, useTask } from './api.js';

type Session = { id: string; startedAt: string | null; current: boolean };
type OnSessionEnded = (message?: string) => void;
type Account = { kind: 'staff' | 'member'; id: string };
type AccountActions = { requestAccount: typeof api; onSessionEnded: OnSessionEnded };
const startTime = new Intl.DateTimeFormat('es-PE', {
  timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'medium'
});

function SessionInventory({ requestAccount, onSessionEnded }: AccountActions) {
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function refresh() {
    setBusy(true);
    setError('');
    setNotice('');
    setSelected(null);
    setSessions(null);
    try {
      setSessions((await requestAccount<{ sessions: Session[] }>('GET', '/me/sessions')).sessions);
    } catch (caught) {
      if (failureOf(caught)?.status === 401) onSessionEnded();
      else setError('No pudimos cargar tus sesiones. Inténtalo otra vez.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void refresh(); }, []);

  async function revoke(id: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await requestAccount('DELETE', `/me/sessions/${encodeURIComponent(id)}`);
      setSessions(previous => previous?.filter(session => session.id !== id) ?? null);
      setNotice('Cerraste la otra sesión.');
    } catch (caught) {
      const failure = failureOf(caught);
      if (failure?.status === 401) onSessionEnded();
      else {
        setSessions(null);
        setError(failure?.status === 404
          ? 'Esa sesión ya no está disponible. Actualiza la lista.'
          : 'No se confirmó el cierre. Actualiza la lista para revisar tus sesiones.');
      }
    } finally {
      setSelected(null);
      setBusy(false);
    }
  }

  return <section className="grid gap-3" aria-label="Sesiones activas">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="text-2xl">Sesiones activas</h3>
      <Button type="button" variant="outline" disabled={busy} onClick={() => void refresh()}>Actualizar sesiones</Button>
    </div>
    <p className="text-sm text-muted-foreground">Inicio de cada sesión en hora de Lima.</p>
    {busy && sessions === null && <p role="status">Cargando sesiones…</p>}
    {error && <Notice kind="destructive">{error}</Notice>}
    {notice && <p role="status" className="text-sm text-success">{notice}</p>}
    {sessions && <ul className="divide-y divide-border border-y">
      {sessions.map(({ id, startedAt, current }) => <li key={id} className="grid gap-2 py-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          {startedAt === null ? <span>Inicio desconocido</span>
            : <time dateTime={startedAt}>{startTime.format(new Date(startedAt))}</time>}
          {current ? <Badge variant="outline">Sesión actual</Badge>
            : selected !== id && <Button type="button" variant="ghost" disabled={busy || selected !== null}
              onClick={() => setSelected(id)}>Cerrar esta sesión</Button>}
        </div>
        {selected === id && <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={busy} onClick={() => setSelected(null)}>Cancelar</Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={() => void revoke(id)}>Confirmar cierre</Button>
        </div>}
      </li>)}
    </ul>}
  </section>;
}

function ChangeOwnPassword({ requestAccount, onSessionEnded }: AccountActions) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const { busy, error, run } = useTask('newPassword', onSessionEnded);
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      await requestAccount('PATCH', '/me/password', { currentPassword: current, newPassword: next });
      onSessionEnded('Contraseña cambiada. Inicia sesión con la nueva.');
    });
  }
  return <form className="grid gap-3 border-t pt-4" onSubmit={submit}>
    <h3 className="text-2xl">Cambiar contraseña</h3>
    <p>Usa al menos 15 caracteres. Al cambiarla se cerrarán todas tus sesiones.</p>
    <Field label="Contraseña actual"><Input type="password" autoComplete="current-password" required value={current} onChange={event => setCurrent(event.target.value)} /></Field>
    <Field label="Contraseña nueva"><Input type="password" autoComplete="new-password" required minLength={15} maxLength={128} value={next} onChange={event => setNext(event.target.value)} /></Field>
    {error && <Notice kind="destructive">{error}</Notice>}
    <Button className="justify-self-start" disabled={busy}>Cambiar contraseña</Button>
  </form>;
}

export function AccountSettings({ account, offline, onSessionEnded }: {
  account: Account; offline: boolean; onSessionEnded: OnSessionEnded;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (offline) setOpen(false); }, [offline]);
  async function requestAccount<T = void>(method: string, path: string, body?: object): Promise<T> {
    try {
      return await api<T>(method, path, body, { 'X-Expected-Account': `${account.kind}:${account.id}` });
    } catch (error) {
      if (failureOf(error)?.code === 'account_mismatch') {
        onSessionEnded('Cambió la cuenta de este navegador. Inicia sesión otra vez.');
      }
      throw error;
    }
  }
  return <Dialog open={open && !offline} onOpenChange={setOpen}>
    <DialogTrigger asChild><Button type="button" variant="ghost" disabled={offline}>Mi cuenta</Button></DialogTrigger>
    <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Mi cuenta</DialogTitle>
        <DialogDescription>Revisa tus sesiones y cambia tu contraseña.</DialogDescription>
      </DialogHeader>
      {open && !offline && <>
        <SessionInventory requestAccount={requestAccount} onSessionEnded={onSessionEnded} />
        <ChangeOwnPassword requestAccount={requestAccount} onSessionEnded={onSessionEnded} />
      </>}
    </DialogContent>
  </Dialog>;
}
