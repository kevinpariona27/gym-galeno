import { useEffect, useRef, useState, type ComponentType, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import StaffDashboard from './staff-dashboard.js';
import { EntryQr, UseAccessCode } from './member-entry.js';
import Reception from './reception.js';

type Measurement = 'weight_repetitions' | 'repetitions' | 'duration';
type Exercise = { exerciseId: string; name: string; measurementType: Measurement };
type SetEntry = { exerciseId: string; type: Measurement; weightGrams?: number; repetitions?: number; durationSeconds?: number };
type Workout = { id: string; day: number; localDate: string; startedAt: string; status: string; revision: number; exercises: Exercise[]; sets: SetEntry[]; notes: string | null };
type Routine = { name: string; days: { day: number; exercises: Exercise[] }[] };
type History = { workouts: Workout[]; nextCursor: string | null };

class RequestError extends Error { constructor(public status: number) { super(`Request failed (${status})`); } }
const api = '/api/v1';
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(api + path, { ...options, cache: 'no-store', credentials: 'same-origin', headers: options.body ? { 'Content-Type': 'application/json' } : undefined });
  if (!response.ok) throw new RequestError(response.status);
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}
const json = (method: string, body: object): RequestInit => ({ method, body: JSON.stringify(body) });
const dateLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const earlier = (date: string, days: number) => { const d = new Date(`${date}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - days); return d.toISOString().slice(0, 10); };

function App() {
  const [offline, setOffline] = useState(!navigator.onLine);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [member, setMember] = useState('');
  const [dni, setDni] = useState('');
  const [password, setPassword] = useState('');
  const [firstTime, setFirstTime] = useState(false);
  const [routine, setRoutine] = useState<Routine | null>(null);
  const [routineState, setRoutineState] = useState('');
  const [workout, setWorkout] = useState<Workout | null>(null);
  const [sets, setSets] = useState<SetEntry[]>([]);
  const [notes, setNotes] = useState('');
  const [conflict, setConflict] = useState(false);
  const [from, setFrom] = useState(() => earlier(dateLima(), 30));
  const [to, setTo] = useState(dateLima);
  const [history, setHistory] = useState<History | null>(null);
  const [historyState, setHistoryState] = useState('');
  const [seconds, setSeconds] = useState(60);
  const [remaining, setRemaining] = useState(0);
  const [timerEnd, setTimerEnd] = useState<number | null>(null);
  const workoutHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (workout?.id) workoutHeading.current?.focus(); }, [workout?.id]);

  useEffect(() => {
    const down = () => setOffline(true);
    window.addEventListener('offline', down);
    return () => window.removeEventListener('offline', down);
  }, []);
  useEffect(() => {
    if (timerEnd === null) return;
    const tick = () => { const left = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000)); setRemaining(left); if (!left) setTimerEnd(null); };
    tick(); const id = window.setInterval(tick, 250); return () => window.clearInterval(id);
  }, [timerEnd]);
  useEffect(() => { if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('/sw.js').catch(() => {}); }, []);

  function showError(e: unknown) {
    if (!(e instanceof RequestError)) { setOffline(true); setError('Connection failed. Your draft is still in memory; reconnect and check the connection before writing.'); return; }
    if (e.status === 409) { setConflict(true); setError('The workout changed or is no longer eligible. Your draft is unchanged. Reload the workout before trying again.'); }
    else if (e.status === 401) setError('Authentication required or credentials not accepted. Sign in again.');
    else if (e.status === 403) setError('This action is not permitted for this account.');
    else setError(`Request failed (${e.status}). Check the details and try again.`);
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(''); setNotice('');
    try { await action(); } catch (e) { showError(e); } finally { setBusy(false); }
  }
  async function identify() {
    const balance = await request<{ memberId: string }>('/me/balance');
    setMember(balance.memberId); return balance.memberId;
  }
  async function login(e: FormEvent) {
    e.preventDefault(); if (offline) return;
    await run(async () => { await request('/sessions/member', json('POST', { dni, password })); setPassword(''); const id = await identify(); await loadRoutine(id); });
  }
  async function checkConnection() {
    setBusy(true); setError('');
    try { await request('/me/balance'); setOffline(false); setNotice('Connected. No pending writes were sent.'); }
    catch (e) { if (e instanceof RequestError) { setOffline(false); setNotice('Connected. Sign in if needed. No pending writes were sent.'); } else { setOffline(true); setError('Still offline. Try checking the connection again.'); } }
    finally { setBusy(false); }
  }
  async function loadRoutine(id: string) {
    setRoutineState('Loading routine…'); setRoutine(null);
    try { setRoutine(await request<Routine>(`/members/${encodeURIComponent(id)}/routine`)); setRoutineState(''); }
    catch (e) { if (e instanceof RequestError && e.status === 404) setRoutineState('No active routine yet.'); else { setRoutineState('Could not load routine.'); throw e; } }
  }
  function selectWorkout(w: Workout) { setWorkout(w); setSets(w.sets.map(s => ({ ...s }))); setNotes(w.notes ?? ''); setConflict(false); }
  async function start() { await run(async () => { selectWorkout(await request<Workout>('/me/workouts', { method: 'POST' })); setNotice('Workout started or resumed.'); }); }
  async function reload() { if (!workout) return; await run(async () => { selectWorkout(await request<Workout>(`/workouts/${encodeURIComponent(workout.id)}`)); setNotice('Latest workout loaded; previous draft discarded.'); }); }
  async function save() {
    if (!workout) return;
    await run(async () => {
      const path = workout.status === 'running' ? `/me/workouts/${encodeURIComponent(workout.id)}/sets` : `/workouts/${encodeURIComponent(workout.id)}/history`;
      const body = workout.status === 'running' ? { expectedRevision: workout.revision, sets } : { expectedRevision: workout.revision, sets, notes: notes || null };
      selectWorkout(await request<Workout>(path, json(workout.status === 'running' ? 'PUT' : 'PATCH', body))); setNotice('Changes saved.');
    });
  }
  async function finish() { if (!workout) return; await run(async () => { selectWorkout(await request<Workout>(`/me/workouts/${encodeURIComponent(workout.id)}/finish`, json('POST', { expectedRevision: workout.revision }))); setNotice('Workout finished. Only previously saved sets were included.'); }); }
  async function loadHistory(cursor?: string) {
    if (!member) return;
    await run(async () => {
      setHistoryState('Loading history…');
      try { const params = new URLSearchParams({ from, to }); if (cursor) params.set('cursor', cursor);
        const page = await request<History>(`/members/${encodeURIComponent(member)}/workouts?${params}`);
        setHistory(previous => cursor && previous ? { workouts: [...previous.workouts, ...page.workouts], nextCursor: page.nextCursor } : page); setHistoryState('');
      } catch (e) { setHistoryState('Could not load history.'); throw e; }
    });
  }
  async function openWorkout(id: string) { await run(async () => { selectWorkout(await request<Workout>(`/workouts/${encodeURIComponent(id)}`)); }); }
  function addSet(ex: Exercise) { setSets(prev => [...prev, ex.measurementType === 'weight_repetitions' ? { exerciseId: ex.exerciseId, type: ex.measurementType, weightGrams: 0, repetitions: 1 } : ex.measurementType === 'repetitions' ? { exerciseId: ex.exerciseId, type: ex.measurementType, repetitions: 1 } : { exerciseId: ex.exerciseId, type: ex.measurementType, durationSeconds: 1 }]); }
  function updateSet(index: number, field: 'weightGrams' | 'repetitions' | 'durationSeconds', value: string) { setSets(prev => prev.map((s, i) => i === index ? { ...s, [field]: value === '' ? NaN : Number(value) } : s)); }
  const validSets = sets.length <= 1000 && sets.every(s => (s.type !== 'weight_repetitions' || Number.isInteger(s.weightGrams) && s.weightGrams! >= 0 && s.weightGrams! <= 10000000) && (s.type === 'duration' ? Number.isInteger(s.durationSeconds) && s.durationSeconds! >= 1 && s.durationSeconds! <= 86400 : Number.isInteger(s.repetitions) && s.repetitions! >= 1 && s.repetitions! <= 100000));
  const disabled = busy || offline;
  return <>
    <header><div className="header-inner"><span className="brand-mark" aria-hidden="true">✳</span><div><p className="eyebrow">YOUR TRAINING SPACE</p><strong>Gym / Training</strong></div></div></header>
    <main>
      <div className="intro"><p className="eyebrow">MEMBER WORKOUTS</p><h1>Make today count.</h1><p>Your routine, your progress. One set at a time.</p></div>
      {offline && <div className="banner" role="status"><strong>You're offline.</strong> Writes are disabled. Drafts stay only in this open page. <button type="button" onClick={checkConnection} disabled={busy}>Check connection</button></div>}
      {error && <div className="alert" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}{busy && <p role="status">Loading…</p>}
      {!member ? <section className="card login"><p className="eyebrow">WELCOME BACK</p><h2>{firstTime ? 'Create your password' : 'Member sign in'}</h2>{firstTime ? <UseAccessCode offline={offline} onDone={activated => { setDni(activated); setFirstTime(false); setError(''); setNotice('Password created. Sign in with it.'); }} /> : <><p>Use your DNI and password to access your training.</p><form onSubmit={login}><label>DNI<input autoComplete="username" inputMode="numeric" pattern="[0-9]{8}" required value={dni} onChange={e => setDni(e.target.value)} /></label><label>Password<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label><button disabled={disabled}>Sign in</button></form></>}<button type="button" className="text-button" onClick={() => { setFirstTime(!firstTime); setError(''); setNotice(''); }}>{firstTime ? 'I already have a password' : 'First time? Use your access code'}</button></section> : <>
        <EntryQr offline={offline} onSignedOut={() => { setMember(''); setError('Your session ended. Sign in again.'); }} />
        <section className="card"><div className="section-heading"><div><p className="eyebrow">YOUR PLAN</p><h2>Active routine</h2></div><button className="secondary" disabled={disabled} onClick={() => void run(() => loadRoutine(member))}>Refresh</button></div>{routineState && <p role="status">{routineState}</p>}{routine && <><h3>{routine.name}</h3><div className="days">{routine.days.map(day => <div className="day" key={day.day}><strong>Day {day.day}</strong>{day.exercises.length ? <ul>{day.exercises.map(ex => <li key={ex.exerciseId}>{ex.name} <span>· {ex.measurementType.replace('_', ' + ')}</span></li>)}</ul> : <p>No exercises.</p>}</div>)}</div></>}<button disabled={disabled} onClick={start}>Start or resume workout <span aria-hidden="true">→</span></button><p className="hint">Starting requires today's authorized attendance and eligibility. Resuming follows the server's rules.</p></section>
        {workout && <section className="card" aria-labelledby="workout-title"><div className="section-heading"><div><p className="eyebrow">{workout.localDate} · {workout.status.replace('_', ' ').toUpperCase()}</p><h2 id="workout-title" ref={workoutHeading} tabIndex={-1}>Day {workout.day} workout</h2><p className="hint">Revision {workout.revision} · started {new Date(workout.startedAt).toLocaleString()}</p></div><button className="secondary" disabled={disabled} onClick={reload}>Reload workout</button></div><p className="hint">Reloading replaces your unsaved draft. The server decides whether edits are permitted.</p>{!workout.exercises.length && <p>No exercises in this workout.</p>}{workout.exercises.map(ex => <div className="exercise" key={ex.exerciseId}><div className="section-heading"><h3>{ex.name}</h3><button className="secondary" disabled={disabled || conflict} onClick={() => addSet(ex)}>+ Add set</button></div>{sets.map((s, index) => s.exerciseId !== ex.exerciseId ? null : <div className="set-row" key={index}><strong>Set {sets.slice(0, index + 1).filter(item => item.exerciseId === ex.exerciseId).length}</strong>{s.type === 'weight_repetitions' && <label>Grams<input type="number" min="0" max="10000000" step="1" disabled={busy || conflict} value={Number.isNaN(s.weightGrams) ? '' : s.weightGrams} onChange={e => updateSet(index, 'weightGrams', e.target.value)} /></label>}{s.type !== 'duration' ? <label>Reps<input type="number" min="1" max="100000" step="1" disabled={busy || conflict} value={Number.isNaN(s.repetitions) ? '' : s.repetitions} onChange={e => updateSet(index, 'repetitions', e.target.value)} /></label> : <label>Seconds<input type="number" min="1" max="86400" step="1" disabled={busy || conflict} value={Number.isNaN(s.durationSeconds) ? '' : s.durationSeconds} onChange={e => updateSet(index, 'durationSeconds', e.target.value)} /></label>}<button className="text-button" aria-label={`Remove set ${index + 1} for ${ex.name}`} disabled={disabled || conflict} onClick={() => setSets(prev => prev.filter((_, i) => i !== index))}>Remove</button></div>)}</div>)}{workout.status !== 'running' && <label>Historical notes<textarea maxLength={2000} disabled={busy || conflict} value={notes} onChange={e => setNotes(e.target.value)} /></label>}{!validSets && <p className="alert">Enter whole numbers within the allowed range for every set.</p>}<div className="actions"><button disabled={disabled || conflict || !validSets} onClick={save}>{workout.status === 'running' ? 'Save sets' : 'Save correction'}</button>{workout.status === 'running' && <button className="secondary" disabled={disabled || conflict} onClick={finish}>Finish workout</button>}</div>{workout.status === 'running' && <p className="hint">Save sets before finishing; finishing does not save the current draft.</p>}</section>}
        <section className="card"><p className="eyebrow">TAKE A BREATH</p><h2>Rest timer</h2><p>Local to this page. It does not extend your workout deadline.</p><div className="timer"><label>Rest seconds<input type="number" min="1" max="3600" value={seconds} onChange={e => setSeconds(Number(e.target.value))} /></label><output aria-live="polite">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</output><button className="secondary" disabled={!Number.isInteger(seconds) || seconds < 1 || seconds > 3600} onClick={() => setTimerEnd(Date.now() + seconds * 1000)}>Start timer</button><button className="text-button" onClick={() => { setTimerEnd(null); setRemaining(0); }}>Reset</button></div></section>
        <section className="card"><p className="eyebrow">YOUR PROGRESS</p><h2>Workout history</h2><p>Choose up to 31 inclusive days.</p><form className="date-form" onSubmit={e => { e.preventDefault(); void loadHistory(); }}><label>From<input type="date" required value={from} onChange={e => { setFrom(e.target.value); setHistory(null); }} /></label><label>To<input type="date" required value={to} onChange={e => { setTo(e.target.value); setHistory(null); }} /></label><button disabled={disabled}>Find workouts</button></form>{historyState && <p role="status">{historyState}</p>}{history && <>{history.workouts.length === 0 ? <p>No workouts in this range.</p> : <ul className="history">{history.workouts.map(w => <li key={w.id}><div><strong>Day {w.day}</strong><p>{w.localDate} · {w.status.replace('_', ' ')}</p></div><button className="secondary" disabled={disabled} onClick={() => openWorkout(w.id)}>View details</button></li>)}</ul>}{history.nextCursor && <button className="secondary" disabled={disabled} onClick={() => loadHistory(history.nextCursor!)}>Load more</button>}</>}</section>
      </>}
      <footer>Training data is private. Drafts are not stored after this page closes.</footer>
    </main>
  </>;
}

const pages: Partial<Record<string, ComponentType>> = { '/staff': StaffDashboard, '/reception': Reception };
const Page = pages[window.location.pathname] ?? App;
createRoot(document.getElementById('root')!).render(<Page />);
