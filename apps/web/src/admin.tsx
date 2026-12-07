import { useEffect, useState, type FormEvent } from 'react';
import { CheckField, Field, Notice, Panel } from '@/components/app';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { api, useTask } from './api.js';
import { moment } from './dates.js';
import { QrCode } from './qr-code.js';
import { StaffPage } from './staff-page.js';

type Role = 'Admin' | 'Reception' | 'Trainer';
type Staff = { id: string; name: string; email: string; role: Role; activated: boolean; deactivated: boolean };
const roleNames: Record<Role, string> = { Reception: 'Recepción', Trainer: 'Entrenador', Admin: 'Administración' };
const roleHelp: Record<Role, string> = {
  Reception: 'Registra socios, vende, cobra, abre y cierra la caja y deja entrar.',
  Trainer: 'Ve a sus socios asignados, arma rutinas y corrige entrenamientos.',
  Admin: 'Hace todo lo de recepción. Además aplica descuentos, cancela planes, anula cobros, ve las finanzas y crea cuentas.'
};

function NewStaff({ onCreated, onFailed, onSignedOut }: {
  onCreated: (id: string, name: string) => Promise<void>; onFailed: () => Promise<void>; onSignedOut: () => void;
}) {
  const empty = { name: '', dni: '', email: '', role: 'Reception' as Role };
  const [form, setForm] = useState(empty);
  const { busy, error, run } = useTask('createStaff', onSignedOut);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      let id: string;
      try { id = (await api<{ staffId: string }>('POST', '/staff', { ...form, name: form.name.trim(), email: form.email.trim() })).staffId; }
      // After a lost answer the list shows whether the account was created.
      catch (caught) { await onFailed(); throw caught; }
      setForm(empty);
      await onCreated(id, form.name.trim());
    });
  };
  return <form onSubmit={submit}><Panel>
    <h2 className="text-3xl">Crear una cuenta</h2>
    <Field label="Nombre completo"><Input required pattern=".*\S.*" autoComplete="off" value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} /></Field>
    <div className="grid gap-2">
      <Field label="DNI"><Input required inputMode="numeric" pattern="[0-9]{8}" maxLength={8} title="8 dígitos" autoComplete="off" aria-describedby="staff-dni-help"
        value={form.dni} onChange={e => setForm({ ...form, dni: e.target.value.replace(/\D/g, '') })} /></Field>
      <p id="staff-dni-help" className="text-sm text-muted-foreground">Cópialo del documento: hace falta para darle acceso y después no se puede corregir aquí.</p>
    </div>
    <Field label="Correo"><Input type="email" required autoComplete="off" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} /></Field>
    <div className="grid gap-2">
      <Field label="Trabajo"><NativeSelect aria-describedby="staff-role-help" value={form.role} onChange={e => setForm({ ...form, role: e.target.value as Role })}>
        {(Object.keys(roleNames) as Role[]).map(role => <NativeSelectOption key={role} value={role}>{roleNames[role]}</NativeSelectOption>)}
      </NativeSelect></Field>
      <p id="staff-role-help" className="text-sm text-muted-foreground">{roleHelp[form.role]}</p>
    </div>
    {error && <Notice kind="destructive">{error}</Notice>}
    <Button size="lg" disabled={busy}>Crear cuenta</Button>
  </Panel></form>;
}

/** In person only: the administrator compares the original DNI before a key exists. */
function GiveAccess({ person, onClose, onSignedOut }: { person: Staff; onClose: () => void; onSignedOut: () => void }) {
  const [dni, setDni] = useState('');
  const [checked, setChecked] = useState(false);
  const [issued, setIssued] = useState<{ token: string; expiresAt: string } | null>(null);
  const { busy, error, run } = useTask('staffAccess', onSignedOut);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => setIssued(await api('POST', `/staff/${encodeURIComponent(person.id)}/assisted-recovery`,
      { originalDocumentChecked: true, observedDni: dni })));
  };
  if (issued) {
    const link = `${window.location.origin}/clave#${issued.token}`;
    return <div className="mt-4 grid gap-4">
      <p role="status">Pide a {person.name} que escanee este QR con su celular y cree su contraseña. Hasta el {moment(issued.expiresAt)} sirve una sola vez.</p>
      <QrCode text={link} label={`Código QR para que ${person.name} cree su contraseña`} />
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline"><a href={link} target="_blank" rel="noreferrer">Crearla en este equipo</a></Button>
        <Button type="button" variant="outline" onClick={onClose}>Listo</Button>
      </div>
    </div>;
  }
  return <form onSubmit={submit} className="mt-4 grid gap-4">
    <p>{person.activated ? 'Para cuando olvida su contraseña. La actual sirve hasta que cree la nueva; entonces se cierran sus sesiones. Debe estar contigo, con su DNI original.'
      : 'Creará su propia contraseña. Debe estar contigo, con su DNI original.'}</p>
    <Field label="DNI que ves en el documento"><Input autoFocus required inputMode="numeric" pattern="[0-9]{8}" maxLength={8} title="8 dígitos" autoComplete="off"
      value={dni} onChange={e => setDni(e.target.value.replace(/\D/g, ''))} /></Field>
    <CheckField checked={checked} onChange={setChecked}>Comparé el DNI original con la persona.</CheckField>
    {error && <Notice kind="destructive">{error}</Notice>}
    <div className="flex flex-wrap gap-2"><Button disabled={busy}>Crear QR de acceso</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Cerrar</Button></div>
  </form>;
}

function Deactivate({ person, onDone, onFailed, onClose, onSignedOut }: {
  person: Staff; onDone: () => Promise<void>; onFailed: () => Promise<void>; onClose: () => void; onSignedOut: () => void;
}) {
  const { busy, error, run } = useTask('deactivateStaff', onSignedOut);
  const confirm = () => void run(async () => {
    try { await api('POST', `/staff/${encodeURIComponent(person.id)}/deactivation`); }
    catch (caught) { await onFailed(); throw caught; }
    await onDone();
  });
  return <div className="mt-4 grid gap-4">
    <p>{person.name} dejará de entrar al sistema ahora mismo, aunque tenga la sesión abierta. Lo que registró se conserva.{person.role === 'Trainer' && ' Sus socios quedarán sin entrenador.'}</p>
    {error && <Notice kind="destructive">{error}</Notice>}
    <div className="flex flex-wrap gap-2"><Button type="button" variant="destructive" disabled={busy} onClick={confirm}>Sí, desactivar</Button>
      <Button type="button" autoFocus variant="outline" disabled={busy} onClick={onClose}>No desactivar</Button></div>
  </div>;
}

function ClosedAccount({ person, onDone, onFailed, onSignedOut }: { person: Staff; onDone: () => Promise<void>; onFailed: () => Promise<void>; onSignedOut: () => void }) {
  const { busy, error, run } = useTask('reactivateStaff', onSignedOut);
  const reopen = () => void run(async () => {
    try { await api('POST', `/staff/${encodeURIComponent(person.id)}/reactivation`); }
    catch (caught) { await onFailed(); throw caught; }
    await onDone();
  });
  return <li className="border-t border-divider py-4 last:border-b">
    <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div className="min-w-0 flex-[1_1_14rem] wrap-anywhere"><strong>{person.name}</strong><p>{roleNames[person.role]}</p><p className="text-muted-foreground">{person.email}</p></div>
      <Button type="button" variant="outline" disabled={busy} aria-label={`Reactivar: ${person.name}`} onClick={reopen}>Reactivar</Button>
    </div>
    {error && <Notice kind="destructive" className="mt-4">{error}</Notice>}
  </li>;
}

function Accounts({ onSignedOut }: { onSignedOut: () => void }) {
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [openId, setOpenId] = useState('');
  const [closingId, setClosingId] = useState('');
  const [notice, setNotice] = useState('');
  const loading = useTask('load', onSignedOut);
  const load = () => loading.run(async () => setStaff((await api<{ staff: Staff[] }>('GET', '/staff')).staff));
  useEffect(() => { void load(); }, []);
  const closed = staff?.filter(person => person.deactivated) ?? [];
  const show = (access: string, closing = '') => { setOpenId(access); setClosingId(closing); setNotice(''); };
  const finish = async (text: string, access = '') => { await load(); show(access); setNotice(text); };
  return <>
    <h1 className="text-5xl">Cuentas del personal</h1>
    {loading.error && <Notice kind="destructive" action={<Button type="button" variant="outline" onClick={() => void load()}>Cargar otra vez</Button>}>{loading.error}</Notice>}
    <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <Panel>
        <div className="flex items-center justify-between gap-4"><h2 className="text-3xl">Quién tiene cuenta</h2>
          <Button type="button" variant="outline" disabled={loading.busy} onClick={() => void load()}>Actualizar</Button></div>
        {notice && <Notice kind="success">{notice}</Notice>}
        {!staff ? loading.busy && <p role="status">Cargando cuentas…</p>
          : <ul>{staff.filter(person => !person.deactivated).map(person => <li key={person.id} className="border-t border-divider py-4 last:border-b">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
              <div className="min-w-0 flex-[1_1_14rem] wrap-anywhere"><strong>{person.name}</strong><p>{roleNames[person.role]}</p>
                <p className="text-muted-foreground">{person.email}</p>
                {!person.activated && <Badge variant="outline" className="mt-2">Sin contraseña</Badge>}</div>
              {openId !== person.id && closingId !== person.id && <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={() => show(person.id)}
                  aria-label={`${person.activated ? 'Cambiar contraseña' : 'Dar acceso'}: ${person.name}`}>{person.activated ? 'Cambiar contraseña' : 'Dar acceso'}</Button>
                <Button type="button" variant="outline" aria-label={`Desactivar: ${person.name}`} onClick={() => show('', person.id)}>Desactivar</Button>
              </div>}
            </div>
            {openId === person.id && <GiveAccess person={person} onSignedOut={onSignedOut} onClose={() => { show(''); void load(); }} />}
            {closingId === person.id && <Deactivate person={person} onSignedOut={onSignedOut} onFailed={load} onClose={() => show('')}
              onDone={() => finish(`Cuenta desactivada: ${person.name}.`)} />}
          </li>)}</ul>}
        {closed.length > 0 && <><h3 className="mt-3 text-2xl">Cuentas desactivadas</h3>
          <ul>{closed.map(person => <ClosedAccount key={person.id} person={person} onSignedOut={onSignedOut} onFailed={load}
            onDone={() => finish(`Cuenta reactivada: ${person.name}. Dale acceso para que cree una contraseña nueva.`, person.id)} />)}</ul></>}
      </Panel>
      <NewStaff onSignedOut={onSignedOut} onFailed={async () => { setNotice(''); await load(); }}
        onCreated={(id, name) => finish(`Cuenta creada: ${name}. Ahora dale acceso para que cree su contraseña.`, id)} />
    </div>
  </>;
}

export default function Admin() {
  return <StaffPage name="Administración" probe="/staff" className="max-w-6xl" density="compact"
    links={[['/reception', 'Recepción'], ['/staff', 'Paneles']]} denied="Solo administración maneja las cuentas del personal. Cierra sesión para usar otra."
    offline="No se pueden crear cuentas ni dar acceso hasta que vuelva.">
    {onSignedOut => <Accounts onSignedOut={onSignedOut} />}
  </StaffPage>;
}
