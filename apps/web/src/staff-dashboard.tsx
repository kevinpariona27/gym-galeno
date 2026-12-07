import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AppBar, Field, Notice, Panel } from '@/components/app';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { dashboardPath, errorMessage, money, type Role } from './staff-dashboard-utils.js';
import { day } from './dates.js';
import './theme.css';

const roleNames: Record<Role, string> = { admin: 'Administración', reception: 'Recepción', trainer: 'Entrenador' };
const methodNames = { cash: 'Efectivo', yape: 'Yape', plin: 'Plin' };

type Range = { from: string; to: string };
type Method = { grossCentimos: number; reversalCentimos: number; netCentimos: number };
type Finance = { status: 'unavailable' } | { status: 'available'; sales: { count: number; bookedGrossCentimos: number; cancelledCount: number; cancelledSubtotalCentimos: number }; collections: Record<'cash' | 'yape' | 'plin', Method> };
type Admin = { range: Range; attendanceCount: number; rejectedCount: number; completedWorkoutCount: number; activeMembersToday: number; finance: Finance };
type Trainer = { range: Range; attendanceCount: number; completedWorkoutCount: number };
type Reception = { date: string; attendanceCount: number };
type Result = { role: 'admin'; data: Admin } | { role: 'trainer'; data: Trainer } | { role: 'reception'; data: Reception };

class HttpError extends Error { constructor(public status: number, public code: string) { super(); } }
async function request(path: string, options: RequestInit = {}): Promise<unknown> {
  const response = await fetch(path, { ...options, cache: 'no-store', credentials: 'same-origin' });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    const code = body && typeof body === 'object' && 'code' in body && typeof body.code === 'string' ? body.code : '';
    throw new HttpError(response.status, code);
  }
  return response.status === 204 ? null : response.json();
}
type Figure = [label: string, value: string | number];
function Metrics({ items }: { items: Figure[] }) {
  return <dl className="mt-6 grid grid-cols-2 gap-x-5 gap-y-8 lg:grid-cols-4">{items.map(([label, value]) =>
    <div key={label} className="flex flex-col justify-between gap-3 border-t pt-3"><dt>{label}</dt>
      <dd className="font-display text-4xl leading-none font-semibold wrap-anywhere tabular-nums md:text-5xl">{value}</dd></div>)}</dl>;
}

export default function StaffDashboard() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [signedIn, setSignedIn] = useState(false);
  const [role, setRole] = useState<Role | ''>('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const generation = useRef(0);
  function clear() { generation.current++; setResult(null); setMessage(''); setBusy(false); }
  useEffect(() => {
    document.title = 'Paneles | Gym Galeno';
    const down = () => { generation.current++; setResult(null); setBusy(false); setOffline(true); setMessage('Se borraron las cifras porque podrían estar desactualizadas.'); };
    const up = () => { setOffline(false); setMessage('Volvió la conexión. Carga el panel otra vez.'); };
    window.addEventListener('offline', down); window.addEventListener('online', up);
    return () => { generation.current++; window.removeEventListener('offline', down); window.removeEventListener('online', up); };
  }, []);
  function fail(error: unknown) {
    if (error instanceof HttpError) { setMessage(errorMessage(error.status, error.code)); if (error.status === 401) setSignedIn(false); }
    else setMessage('El servidor no respondió. Revisa la conexión e inténtalo otra vez.');
  }
  async function login(event: FormEvent) {
    event.preventDefault(); clear(); setSignedIn(false);
    const current = generation.current; setBusy(true);
    try {
      await request('/api/v1/sessions/staff', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      if (current === generation.current) { setSignedIn(true); setMessage('Sesión iniciada. Elige un panel.'); }
    } catch (error) { if (current === generation.current) fail(error); }
    finally { setPassword(''); if (current === generation.current) setBusy(false); }
  }
  async function load(event: FormEvent) {
    event.preventDefault(); if (!role || offline) return;
    clear(); const current = generation.current; setBusy(true);
    try {
      const data = await request(dashboardPath(role, from, to));
      if (current === generation.current) setResult({ role, data } as Result);
    } catch (error) { if (current === generation.current) fail(error); }
    finally { if (current === generation.current) setBusy(false); }
  }
  const admin = result?.role === 'admin' ? result.data : null;
  const finance = admin?.finance.status === 'available' ? admin.finance : null;
  return <>
    <AppBar className="max-w-5xl"><nav className="flex gap-5">
      <a href="/reception" className="py-2 underline-offset-8 hover:underline">Recepción</a>
      <a href="/trainer" className="py-2 underline-offset-8 hover:underline">Entrenamiento</a>
      {admin && <a href="/admin" className="py-2 underline-offset-8 hover:underline">Administración</a>}
    </nav></AppBar>
    <main className="mx-auto grid w-full grid-cols-1 max-w-5xl gap-5 px-5 py-8 md:px-8 md:py-12">
      <div className="mb-3">
        <h1 className="text-5xl md:text-6xl">Así va el gym</h1>
        <p className="mt-3 text-lg text-muted-foreground">Ingresos, entrenamientos, ventas y cobros.</p>
      </div>
      {offline && <Notice kind="warning">Sin conexión. No se pueden ver las cifras.</Notice>}
      {message && <Alert><AlertDescription className="block">{message}</AlertDescription></Alert>}
      {busy && <p role="status">Cargando…</p>}
      {!signedIn ? <form onSubmit={login}><Panel className="max-w-lg">
        <h2 className="text-3xl">Inicia sesión</h2>
        <p>Usa tu correo y contraseña del personal.</p>
        <Field label="Correo"><Input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></Field>
        <Field label="Contraseña"><Input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></Field>
        <Button size="lg" disabled={busy || offline}>Iniciar sesión</Button>
      </Panel></form> : <form onSubmit={load}><Panel>
        <h2 className="text-3xl">Elige un panel</h2>
        <p>Solo puedes ver el panel de tu cargo.{role && role !== 'reception' && ' Deja las fechas vacías para ver hoy, o elige hasta 31 días.'}</p>
        <div className="flex flex-wrap items-end gap-4">
          <Field label="Panel" className="flex-[1_1_14rem]"><NativeSelect required value={role} onChange={e => { clear(); setRole(e.target.value as Role | ''); }}>
            <NativeSelectOption value="">Elige tu cargo</NativeSelectOption>
            {(Object.keys(roleNames) as Role[]).map(item => <NativeSelectOption key={item} value={item}>{roleNames[item]}</NativeSelectOption>)}
          </NativeSelect></Field>
          {role && role !== 'reception' && <>
            <Field label="Desde" className="flex-[1_1_9rem]"><Input type="date" value={from} onChange={e => { clear(); setFrom(e.target.value); }} /></Field>
            <Field label="Hasta" className="flex-[1_1_9rem]"><Input type="date" value={to} onChange={e => { clear(); setTo(e.target.value); }} /></Field>
          </>}
          <Button className="max-sm:w-full" disabled={busy || offline || !role}>Ver panel</Button>
        </div>
      </Panel></form>}
      {result && <section aria-labelledby="staff-results" className="mt-8 grid grid-cols-1 gap-12">
        <div>
          <h2 id="staff-results" className="text-4xl md:text-5xl">{roleNames[result.role]}</h2>
          <p className="mt-3 text-muted-foreground">{result.role === 'reception' ? day(result.data.date) : `Del ${day(result.data.range.from)} al ${day(result.data.range.to)}`}</p>
          {result.role === 'trainer' && <p>Solo cuenta a los socios que tienes asignados ahora.</p>}
          <Metrics items={[['Ingresos', result.data.attendanceCount],
            ...(admin ? [['Ingresos rechazados', admin.rejectedCount], ['Socios con plan vigente hoy', admin.activeMembersToday]] as Figure[] : []),
            ...(result.role !== 'reception' ? [['Entrenamientos terminados', result.data.completedWorkoutCount]] as Figure[] : [])]} />
        </div>
        {admin && !finance && <Notice kind="warning"><h3 className="text-2xl">Ventas y cobros no disponibles</h3>
          <p className="mt-2">Se muestran cuando no hay ninguna caja abierta.</p></Notice>}
        {finance && <>
          <div>
            <h3 className="text-3xl">Ventas</h3>
            <p className="mt-3 text-muted-foreground">Planes vendidos en estas fechas. Los cancelados se muestran aparte.</p>
            <Metrics items={[['Planes vendidos', finance.sales.count], ['Total vendido', money(finance.sales.bookedGrossCentimos)],
              ['Planes cancelados', finance.sales.cancelledCount], ['Total cancelado', money(finance.sales.cancelledSubtotalCentimos)]]} />
          </div>
          <div>
            <h3 className="text-3xl">Cobros por medio de pago</h3>
            <p className="mt-3 mb-5 text-muted-foreground">Las anulaciones cuentan el día en que se hacen, por eso el neto puede ser negativo.</p>
            <Table>
              <TableHeader><TableRow><TableHead scope="col">Medio</TableHead>{['Cobrado', 'Anulado', 'Neto'].map(name => <TableHead key={name} scope="col" className="text-right">{name}</TableHead>)}</TableRow></TableHeader>
              <TableBody>{(['cash', 'yape', 'plin'] as const).map(method => {
                const totals = finance.collections[method];
                return <TableRow key={method}><TableHead scope="row">{methodNames[method]}</TableHead>
                  <TableCell className="text-right">{money(totals.grossCentimos)}</TableCell>
                  <TableCell className="text-right">{money(totals.reversalCentimos)}</TableCell>
                  <TableCell className="text-right">{money(totals.netCentimos)}</TableCell></TableRow>;
              })}</TableBody>
            </Table>
          </div>
        </>}
      </section>}
      <p className="mt-4 text-sm text-muted-foreground">Las cifras no se actualizan solas. Carga el panel otra vez para ver las últimas.</p>
    </main>
  </>;
}
