import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Tabs } from 'radix-ui';
import { CheckField, Field, Notice, Panel } from '@/components/app';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { api, useTask } from './api.js';
import { AdminMemberFile } from './admin-member-file.js';
import { AdminPrices } from './admin-prices.js';
import AdminPromotions from './admin-promotions.js';
import { moment } from './dates.js';
import { OpeningHoursEditor } from './opening-hours.js';
import { QrCode } from './qr-code.js';

type Role = 'Admin' | 'Reception' | 'Trainer';
type Staff = { id: string; name: string; email: string; role: Role; activated: boolean; deactivated: boolean };
const roleNames: Record<Role, string> = { Reception: 'Recepción', Trainer: 'Entrenador', Admin: 'Administración' };
const roleBadges = { Admin: 'brand', Reception: 'secondary', Trainer: 'success' } as const;
const roleHelp: Record<Role, string> = {
  Reception: 'Registra socios, vende, cobra, abre y cierra la caja y deja entrar.',
  Trainer: 'Ve a sus socios asignados, arma rutinas y corrige entrenamientos.',
  Admin: 'Hace todo lo de recepción. Además aplica descuentos, cancela planes, anula cobros, ve las finanzas y crea cuentas.'
};

function NewStaff({ onCreated, onFailed, onSignedOut }: {
  onCreated: (id: string, name: string) => Promise<void>; onFailed: () => Promise<void>; onSignedOut: () => void;
}) {
  const empty = { name: '', dni: '', email: '', role: 'Reception' as Role };
  const [open, setOpen] = useState(false);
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
      setOpen(false);
    });
  };
  return <Dialog open={open} onOpenChange={next => { if (!busy) setOpen(next); }}>
    <DialogTrigger asChild><Button type="button">+ Nueva cuenta</Button></DialogTrigger>
    <DialogContent className="staff-dialog" showCloseButton={false}>
      <DialogTitle>Nueva cuenta</DialogTitle>
      <DialogDescription>Registra a la persona para darle acceso con su DNI original.</DialogDescription>
      <form onSubmit={submit} className="grid gap-4">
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
        <DialogFooter>
          <DialogClose asChild><Button type="button" variant="ghost" disabled={busy}>Cancelar</Button></DialogClose>
          <Button disabled={busy}>Crear cuenta</Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>;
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

function Deactivate({ person, onDone, onFailed, onSignedOut, focusHeading }: {
  person: Staff; onDone: () => Promise<void>; onFailed: () => Promise<void>; onSignedOut: () => void; focusHeading: () => void;
}) {
  const [open, setOpen] = useState(false);
  const cancel = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const { busy, error, run } = useTask('deactivateStaff', onSignedOut);
  const confirm = () => void run(async () => {
    try { await api('POST', `/staff/${encodeURIComponent(person.id)}/deactivation`); }
    catch (caught) { await onFailed(); throw caught; }
    setOpen(false);
    await onDone();
  });
  return <Dialog open={open} onOpenChange={next => { if (!busy) setOpen(next); }}>
    <DialogTrigger asChild><Button ref={trigger} type="button" variant="ghost" className="text-destructive hover:text-destructive"
      aria-label={`Desactivar: ${person.name}`}>Desactivar</Button></DialogTrigger>
    <DialogContent className="staff-dialog" showCloseButton={false} onOpenAutoFocus={event => { event.preventDefault(); cancel.current?.focus(); }}
      onCloseAutoFocus={event => {
        if (!trigger.current?.isConnected) { event.preventDefault(); focusHeading(); }
      }}>
      <DialogTitle>Desactivar a {person.name}</DialogTitle>
      <DialogDescription>Se cerrarán sus sesiones y perderá el acceso. Su historial se conserva.{person.role === 'Trainer' && ' Sus socios quedarán sin entrenador.'}</DialogDescription>
      {error && <Notice kind="destructive">{error}</Notice>}
      <DialogFooter>
        <DialogClose asChild><Button ref={cancel} type="button" variant="ghost" disabled={busy}>Cancelar</Button></DialogClose>
        <Button type="button" variant="destructive" disabled={busy} onClick={confirm}>Sí, desactivar</Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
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
      <div className="min-w-0 flex-[1_1_14rem] wrap-anywhere"><strong>{person.name}</strong>
        <Badge variant={roleBadges[person.role]} className="ml-2">{roleNames[person.role]}</Badge>
        <p className="text-muted-foreground">{person.email}</p></div>
      <Button type="button" variant="outline" disabled={busy} aria-label={`Reactivar: ${person.name}`} onClick={reopen}>Reactivar</Button>
    </div>
    {error && <Notice kind="destructive" className="mt-4">{error}</Notice>}
  </li>;
}

function Accounts({ currentStaffId, onSignedOut }: { currentStaffId: string; onSignedOut: () => void }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [staff, setStaff] = useState<Staff[] | null>(null);
  const [openId, setOpenId] = useState('');
  const [notice, setNotice] = useState('');
  const loading = useTask('load', onSignedOut);
  const load = () => loading.run(async () => setStaff((await api<{ staff: Staff[] }>('GET', '/staff')).staff));
  useEffect(() => { void load(); }, []);
  const closed = staff?.filter(person => person.deactivated) ?? [];
  const show = (access: string) => { setOpenId(access); setNotice(''); };
  const finish = async (text: string, access = '') => { await load(); show(access); setNotice(text); };
  return <Panel>
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h2 ref={heading} tabIndex={-1} className="text-4xl">Cuentas del personal</h2>
      <NewStaff onSignedOut={onSignedOut} onFailed={async () => { setNotice(''); await load(); }}
        onCreated={(id, name) => finish(`Cuenta creada: ${name}. Ahora dale acceso para que cree su contraseña.`, id)} />
    </div>
    {loading.error && <Notice kind="destructive" action={<Button type="button" variant="outline" onClick={() => void load()}>Cargar otra vez</Button>}>{loading.error}</Notice>}
    {notice && <Notice kind="success">{notice}</Notice>}
    {!staff ? loading.busy && <p role="status">Cargando cuentas…</p>
      : <ul>{staff.filter(person => !person.deactivated).map(person => <li key={person.id} className="border-t border-divider py-4 last:border-b">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div className="min-w-0 flex-[1_1_14rem] wrap-anywhere">
            <div className="flex flex-wrap items-center gap-2"><strong>{person.name}</strong>
              <Badge variant={roleBadges[person.role]}>{roleNames[person.role]}</Badge>
              {person.id === currentStaffId && <Badge variant="outline">Tú</Badge>}
            </div>
            <p className="text-muted-foreground">{person.email}</p>
            {!person.activated && <Badge variant="outline" className="mt-2">Sin contraseña</Badge>}</div>
          {openId !== person.id && <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" onClick={() => show(person.id)}
              aria-label={`${person.activated ? 'Cambiar contraseña' : 'Dar acceso'}: ${person.name}`}>{person.activated ? 'Cambiar contraseña' : 'Dar acceso'}</Button>
            {person.id !== currentStaffId && <Deactivate person={person} onSignedOut={onSignedOut}
              onFailed={load} focusHeading={() => heading.current?.focus()}
              onDone={() => finish(`Cuenta desactivada: ${person.name}.`)} />}
          </div>}
        </div>
        {openId === person.id && <GiveAccess person={person} onSignedOut={onSignedOut} onClose={() => { show(''); void load(); }} />}
      </li>)}</ul>}
    {closed.length > 0 && <><h3 className="mt-3 text-2xl">Cuentas desactivadas</h3>
      <ul>{closed.map(person => <ClosedAccount key={person.id} person={person} onSignedOut={onSignedOut} onFailed={load}
        onDone={() => finish(`Cuenta reactivada: ${person.name}. Dale acceso para que cree una contraseña nueva.`, person.id)} />)}</ul></>}
  </Panel>;
}

export default function Admin({ currentStaffId, onSignedOut }: { currentStaffId: string; onSignedOut: () => void }) {
  return <>
    <h1 className="text-5xl">Administración</h1>
    <Tabs.Root defaultValue="prices" activationMode="manual" className="grid gap-5">
      <Tabs.List aria-label="Administración" className="flex flex-wrap gap-2">
        {[['prices', 'Planes y precios'], ['promotions', 'Promociones'], ['staff', 'Personal'], ['hours', 'Horario'], ['member-file', 'Ficha del socio']].map(([value, label]) =>
          <Button key={value} asChild variant="ghost" className="data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:hover:bg-primary/85 data-[state=active]:hover:text-primary-foreground">
            <Tabs.Trigger value={value}>{label}</Tabs.Trigger>
          </Button>)}
      </Tabs.List>
      <Tabs.Content value="prices"><AdminPrices onSignedOut={onSignedOut} /></Tabs.Content>
      <Tabs.Content value="promotions"><AdminPromotions onSignedOut={onSignedOut} /></Tabs.Content>
      <Tabs.Content value="hours"><OpeningHoursEditor /></Tabs.Content>
      <Tabs.Content value="staff"><Accounts currentStaffId={currentStaffId} onSignedOut={onSignedOut} /></Tabs.Content>
      <Tabs.Content value="member-file"><AdminMemberFile onSignedOut={onSignedOut} /></Tabs.Content>
    </Tabs.Root>
  </>;
}
