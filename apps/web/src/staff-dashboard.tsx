import { useEffect, useRef, useState, type FormEvent } from 'react';
import { dashboardPath, errorMessage, money, type Role } from './staff-dashboard-utils.js';
import { day } from './dates.js';
import './style.css';
import './staff-dashboard.css';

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
function Metric({ label, value }: { label: string; value: string | number }) {
  return <div className="staff-metric"><dt>{label}</dt><dd>{value}</dd></div>;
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
  return <div className="staff-app">
    <header><div className="staff-header"><span aria-hidden="true">✳</span><strong>Gym Galeno</strong><a href="/reception">Recepción</a></div></header>
    <main>
      <div className="staff-intro"><p className="staff-eyebrow">PANELES DEL PERSONAL</p><h1>Así va el gym</h1><p>Ingresos, entrenamientos, ventas y cobros.</p></div>
      {offline && <p className="staff-notice" role="status">Sin conexión. No se pueden ver las cifras.</p>}
      {message && <p className="staff-notice" role="status">{message}</p>}
      {busy && <p role="status">Cargando…</p>}
      {!signedIn ? <section className="staff-card"><h2>Inicia sesión</h2><p>Usa tu correo y contraseña del personal.</p><form onSubmit={login}>
        <label>Correo<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label>Contraseña<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
        <button disabled={busy || offline}>Iniciar sesión</button>
      </form></section> : <section className="staff-card"><h2>Elige un panel</h2><p>Solo puedes ver el panel de tu cargo.</p>
        <form onSubmit={load}><label>Panel<select required value={role} onChange={e => { clear(); setRole(e.target.value as Role | ''); }}><option value="">Elige tu cargo</option><option value="admin">Administración</option><option value="reception">Recepción</option><option value="trainer">Entrenador</option></select></label>
        {role && role !== 'reception' && <><p>Deja las fechas vacías para ver hoy, o elige hasta 31 días.</p><div className="staff-dates"><label>Desde<input type="date" value={from} onChange={e => { clear(); setFrom(e.target.value); }} /></label><label>Hasta<input type="date" value={to} onChange={e => { clear(); setTo(e.target.value); }} /></label></div></>}
        <button disabled={busy || offline || !role}>Ver panel</button></form>
      </section>}
      {result && <section className="staff-card" aria-labelledby="staff-results"><p className="staff-eyebrow">{roleNames[result.role].toUpperCase()}</p><h2 id="staff-results">Resultados</h2>
        <p>{result.role === 'reception' ? day(result.data.date) : `Del ${day(result.data.range.from)} al ${day(result.data.range.to)}`}</p>
        {result.role === 'trainer' && <p>Solo cuenta a los socios que tienes asignados ahora.</p>}
        <dl className="staff-metrics"><Metric label="Ingresos" value={result.data.attendanceCount} />{result.role === 'admin' && <><Metric label="Ingresos rechazados" value={result.data.rejectedCount} /><Metric label="Socios con plan vigente hoy" value={result.data.activeMembersToday} /></>}{result.role !== 'reception' && <Metric label="Entrenamientos terminados" value={result.data.completedWorkoutCount} />}</dl>
        {result.role === 'admin' && (result.data.finance.status === 'unavailable' ? <div className="staff-notice"><h3>Ventas y cobros no disponibles</h3><p>Se muestran cuando no hay ninguna caja abierta.</p></div> : <><h3>Ventas</h3><p>Planes vendidos en estas fechas. Los cancelados se muestran aparte.</p><dl className="staff-metrics"><Metric label="Planes vendidos" value={result.data.finance.sales.count} /><Metric label="Total vendido" value={money(result.data.finance.sales.bookedGrossCentimos)} /><Metric label="Planes cancelados" value={result.data.finance.sales.cancelledCount} /><Metric label="Total cancelado" value={money(result.data.finance.sales.cancelledSubtotalCentimos)} /></dl><h3>Cobros por medio de pago</h3><p>Las anulaciones cuentan el día en que se hacen, por eso el neto puede ser negativo.</p><div className="staff-table-wrap"><table><thead><tr><th scope="col">Medio</th><th scope="col">Cobrado</th><th scope="col">Anulado</th><th scope="col">Neto</th></tr></thead><tbody>{(['cash', 'yape', 'plin'] as const).map(method => { const totals = result.data.finance.status === 'available' ? result.data.finance.collections[method] : null; return totals && <tr key={method}><th scope="row">{methodNames[method]}</th><td>{money(totals.grossCentimos)}</td><td>{money(totals.reversalCentimos)}</td><td>{money(totals.netCentimos)}</td></tr>; })}</tbody></table></div></>)}
      </section>}
      <footer>Las cifras no se actualizan solas. Carga el panel otra vez para ver las últimas.</footer>
    </main>
  </div>;
}
