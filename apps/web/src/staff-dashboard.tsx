import { useEffect, useRef, useState } from 'react';
import { Field, Notice, Panel } from '@/components/app';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, failureOf } from './api.js';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { dashboardPath, errorMessage, money, type Role } from './staff-dashboard-utils.js';
import { day, moment } from './dates.js';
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

type Figure = [label: string, value: string | number];
function Metrics({ items }: { items: Figure[] }) {
  return <dl className="mt-6 grid grid-cols-2 gap-x-5 gap-y-8 lg:grid-cols-4">{items.map(([label, value]) =>
    <div key={label} className="flex flex-col justify-between gap-3 border-t pt-3"><dt>{label}</dt>
      <dd className="font-display text-4xl leading-none font-semibold wrap-anywhere tabular-nums md:text-5xl">{value}</dd></div>)}</dl>;
}

export default function StaffDashboard({ role, embedded = false, onSignedOut }: { role: Role; embedded?: boolean; onSignedOut: () => void }) {
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [result, setResult] = useState<Result | null>(null);
  const [lastSuccess, setLastSuccess] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const generation = useRef(0);
  function clear() { generation.current++; setResult(null); setMessage(''); setBusy(false); }
  useEffect(() => {
    const down = () => { clear(); setLastSuccess(null); setOffline(true); setMessage('Se borraron las cifras porque podrían estar desactualizadas.'); };
    const up = () => { setOffline(false); setMessage(role === 'admin' ? 'Volvió la conexión. Actualiza los datos.' : 'Volvió la conexión. Carga el panel otra vez.'); };
    window.addEventListener('offline', down); window.addEventListener('online', up);
    if (role === 'admin' && navigator.onLine) void load('', '');
    return () => { generation.current++; window.removeEventListener('offline', down); window.removeEventListener('online', up); };
  }, [role]);
  function fail(error: unknown) {
    const failure = failureOf(error);
    if (failure) { setMessage(errorMessage(failure.status, failure.code)); if (failure.status === 401) onSignedOut(); }
    else setMessage('El servidor no respondió. Revisa la conexión e inténtalo otra vez.');
  }
  async function load(rangeFrom: string, rangeTo: string) {
    if (!navigator.onLine) return;
    clear(); const current = generation.current; setBusy(true);
    try {
      const data = await api<Result['data']>('GET', dashboardPath(role, rangeFrom, rangeTo).slice('/api/v1'.length));
      if (current === generation.current) {
        setResult({ role, data } as Result);
        if (role === 'admin') setLastSuccess(new Date().toISOString());
      }
    } catch (error) { if (current === generation.current) fail(error); }
    finally { if (current === generation.current) setBusy(false); }
  }
  const admin = result?.role === 'admin' ? result.data : null;
  const finance = admin?.finance.status === 'available' ? admin.finance : null;
  return <>
    <section>
      <div className="mb-3">
        {embedded ? <h2 className="text-4xl md:text-5xl">Así va el gym</h2> : <h1 className="text-5xl md:text-6xl">Así va el gym</h1>}
        <p className="mt-3 text-lg text-muted-foreground">Ingresos, entrenamientos, ventas y cobros.</p>
      </div>
      {offline && <Notice kind="warning">Sin conexión. No se pueden ver las cifras.</Notice>}
      {message && <Alert><AlertDescription className="block">{message}</AlertDescription></Alert>}
      {busy && <p role="status">Cargando…</p>}
      <form onSubmit={event => { event.preventDefault(); void load(from, to); }}><Panel>
        <h2 className="text-3xl">Panel de {roleNames[role]}</h2>
        <p>Solo puedes ver el panel de tu cargo.{role && role !== 'reception' && ' Deja las fechas vacías para ver hoy, o elige hasta 31 días.'}</p>
        <div className="flex flex-wrap items-end gap-4">
          {role && role !== 'reception' && <>
            <Field label="Desde" className="flex-[1_1_9rem]"><Input type="date" value={from} onChange={e => { clear(); setFrom(e.target.value); }} /></Field>
            <Field label="Hasta" className="flex-[1_1_9rem]"><Input type="date" value={to} onChange={e => { clear(); setTo(e.target.value); }} /></Field>
          </>}
          <Button className="max-sm:w-full" disabled={busy || offline}>{role === 'admin' ? 'Actualizar datos' : 'Ver panel'}</Button>
        </div>
        {role === 'admin' && lastSuccess && <p className="text-sm text-muted-foreground" role="status">
          Última consulta exitosa: <time dateTime={lastSuccess}>{moment(lastSuccess)} (hora de Lima)</time>
        </p>}
      </Panel></form>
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
      {role !== 'admin' && <p className="mt-4 text-sm text-muted-foreground">Las cifras no se actualizan solas. Carga el panel otra vez para ver las últimas.</p>}
    </section>
  </>;
}
