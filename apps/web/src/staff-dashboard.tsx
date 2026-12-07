import { useEffect, useRef, useState, type FormEvent } from 'react';
import { dashboardPath, errorMessage, money, type Role } from './staff-dashboard-utils.js';
import './staff-dashboard.css';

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
    const down = () => { generation.current++; setResult(null); setBusy(false); setOffline(true); setMessage('Offline. Figures have been cleared and may be stale. Reconnect and request a fresh dashboard.'); };
    const up = () => { setOffline(false); setMessage('Connection restored. Request a fresh dashboard; no automatic requests were made.'); };
    window.addEventListener('offline', down); window.addEventListener('online', up);
    return () => { generation.current++; window.removeEventListener('offline', down); window.removeEventListener('online', up); };
  }, []);
  function fail(error: unknown) {
    if (error instanceof HttpError) { setMessage(errorMessage(error.status, error.code)); if (error.status === 401) setSignedIn(false); }
    else setMessage('Connection failed. Figures were cleared and may be stale. Check your connection and try again.');
  }
  async function login(event: FormEvent) {
    event.preventDefault(); clear(); setSignedIn(false);
    const current = generation.current; setBusy(true);
    try {
      await request('/api/v1/sessions/staff', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) });
      if (current === generation.current) { setSignedIn(true); setMessage('Signed in. Select a dashboard; access is checked by the server.'); }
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
    <header><div className="staff-header"><span aria-hidden="true">✳</span><strong>Gym / Staff</strong><a href="/reception">Reception</a></div></header>
    <main>
      <div className="staff-intro"><p className="staff-eyebrow">STAFF DASHBOARDS</p><h1>Today's picture.</h1><p>Role-scoped figures, directly from the server.</p></div>
      {offline && <p className="staff-notice" role="status">You are offline. Dashboard figures are not available.</p>}
      {message && <p className="staff-notice" role="status">{message}</p>}
      {busy && <p role="status">Loading… Previous figures are cleared.</p>}
      {!signedIn ? <section className="staff-card"><h2>Staff sign in</h2><p>Use your staff email and password.</p><form onSubmit={login}>
        <label>Email<input type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label>
        <button disabled={busy || offline}>Sign in</button>
      </form></section> : <section className="staff-card"><h2>Choose dashboard</h2><p>Select your role. The server checks access; selecting a role does not grant it.</p>
        <form onSubmit={load}><label>Dashboard<select required value={role} onChange={e => { clear(); setRole(e.target.value as Role | ''); }}><option value="">Select a role</option><option value="admin">Admin</option><option value="reception">Reception</option><option value="trainer">Trainer</option></select></label>
        {role && role !== 'reception' && <><p>Leave both dates empty for today in Lima, or select an inclusive range of up to 31 days. The server validates dates.</p><div className="staff-dates"><label>From<input type="date" value={from} onChange={e => { clear(); setFrom(e.target.value); }} /></label><label>To<input type="date" value={to} onChange={e => { clear(); setTo(e.target.value); }} /></label></div></>}
        <button disabled={busy || offline || !role}>Load dashboard</button></form>
      </section>}
      {result && <section className="staff-card" aria-labelledby="staff-results"><p className="staff-eyebrow">{result.role.toUpperCase()} · SERVER SNAPSHOT</p><h2 id="staff-results">Dashboard results</h2>
        <p>{result.role === 'reception' ? `Lima date: ${result.data.date}` : `Lima range: ${result.data.range.from} to ${result.data.range.to}`}</p>
        {result.role === 'trainer' && <p>Aggregates for your currently assigned members only.</p>}
        <dl className="staff-metrics"><Metric label="Attendance" value={result.data.attendanceCount} />{result.role === 'admin' && <><Metric label="Rejected entries" value={result.data.rejectedCount} /><Metric label="Active distinct members today" value={result.data.activeMembersToday} /></>}{result.role !== 'reception' && <Metric label="Completed workouts" value={result.data.completedWorkoutCount} />}</dl>
        {result.role === 'admin' && (result.data.finance.status === 'unavailable' ? <div className="staff-notice"><h3>Finance locked</h3><p>Finance figures are unavailable while a cash session is open. No financial figures are displayed.</p></div> : <><h3>Sales cohort</h3><p>Sales and cancellations are shown separately for the selected sale cohort.</p><dl className="staff-metrics"><Metric label="Sales" value={result.data.finance.sales.count} /><Metric label="Booked gross" value={money(result.data.finance.sales.bookedGrossCentimos)} /><Metric label="Cancelled sales" value={result.data.finance.sales.cancelledCount} /><Metric label="Cancelled subtotal" value={money(result.data.finance.sales.cancelledSubtotalCentimos)} /></dl><h3>Collections by method</h3><p>Reversals are counted on their reversal date; net is gross minus reversals and can be negative.</p><div className="staff-table-wrap"><table><thead><tr><th scope="col">Method</th><th scope="col">Gross</th><th scope="col">Reversed</th><th scope="col">Net</th></tr></thead><tbody>{(['cash', 'yape', 'plin'] as const).map(method => { const totals = result.data.finance.status === 'available' ? result.data.finance.collections[method] : null; return totals && <tr key={method}><th scope="row">{method.toUpperCase()}</th><td>{money(totals.grossCentimos)}</td><td>{money(totals.reversalCentimos)}</td><td>{money(totals.netCentimos)}</td></tr>; })}</tbody></table></div></>)}
      </section>}
      <footer>Figures are a snapshot, not live. Reload for current data. No dashboard data is saved by this page.</footer>
    </main>
  </div>;
}
