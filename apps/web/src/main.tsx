import { lazy, Suspense, useEffect, useRef, useState, type ComponentType, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';
import { day, moment } from './dates.js';
import StaffDashboard from './staff-dashboard.js';
import { EntryQr, UseAccessCode } from './member-entry.js';
import Reception from './reception.js';

type Measurement = 'weight_repetitions' | 'repetitions' | 'duration';
type Exercise = { exerciseId: string; name: string; measurementType: Measurement };
type SetEntry = { exerciseId: string; type: Measurement; weightGrams?: number; repetitions?: number; durationSeconds?: number };
type Workout = { id: string; day: number; localDate: string; startedAt: string; status: string; revision: number; exercises: Exercise[]; sets: SetEntry[]; notes: string | null };
type Routine = { name: string; days: { day: number; exercises: Exercise[] }[] };
type History = { workouts: Workout[]; nextCursor: string | null };

const measurementNames: Record<Measurement, string> = { weight_repetitions: 'peso y repeticiones', repetitions: 'repeticiones', duration: 'tiempo' };
const statusNames: Record<string, string> = { running: 'En curso', completed: 'Terminado', timed_out: 'Cerrado por tiempo', cancelled: 'Cancelado' };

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
    if (!(e instanceof RequestError)) { setOffline(true); setError('El servidor no respondió. Lo que escribiste sigue en esta página. Comprueba la conexión antes de guardar.'); return; }
    if (e.status === 409) { setConflict(true); setError('No se pudo empezar ni guardar: el entrenamiento cambió, o te falta una rutina, el ingreso de hoy o un plan al día. Lo que escribiste sigue aquí.'); }
    else if (e.status === 401) setError('DNI o contraseña incorrectos, o tu sesión terminó. Inicia sesión otra vez.');
    else if (e.status === 403) setError('Tu cuenta no tiene permiso para hacer esto.');
    else setError(`No se pudo completar (error ${e.status}). Revisa los datos e inténtalo otra vez.`);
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
    try { await request('/me/balance'); setOffline(false); setNotice('Conectado. Nada se guardó mientras no había conexión.'); }
    catch (e) { if (e instanceof RequestError) { setOffline(false); setNotice('Conectado. Inicia sesión si hace falta. Nada se guardó mientras no había conexión.'); } else { setOffline(true); setError('Sigues sin conexión. Inténtalo otra vez en un momento.'); } }
    finally { setBusy(false); }
  }
  async function loadRoutine(id: string) {
    setRoutineState('Cargando rutina…'); setRoutine(null);
    try { setRoutine(await request<Routine>(`/members/${encodeURIComponent(id)}/routine`)); setRoutineState(''); }
    catch (e) { if (e instanceof RequestError && e.status === 404) setRoutineState('Todavía no tienes una rutina. Pídesela a tu entrenador.'); else { setRoutineState('No se pudo cargar la rutina.'); throw e; } }
  }
  function selectWorkout(w: Workout) { setWorkout(w); setSets(w.sets.map(s => ({ ...s }))); setNotes(w.notes ?? ''); setConflict(false); }
  async function start() { await run(async () => { selectWorkout(await request<Workout>('/me/workouts', { method: 'POST' })); setNotice('Entrenamiento en curso.'); }); }
  async function reload() { if (!workout) return; await run(async () => { selectWorkout(await request<Workout>(`/workouts/${encodeURIComponent(workout.id)}`)); setNotice('Se cargó la última versión guardada.'); }); }
  async function save() {
    if (!workout) return;
    await run(async () => {
      const path = workout.status === 'running' ? `/me/workouts/${encodeURIComponent(workout.id)}/sets` : `/workouts/${encodeURIComponent(workout.id)}/history`;
      const body = workout.status === 'running' ? { expectedRevision: workout.revision, sets } : { expectedRevision: workout.revision, sets, notes: notes || null };
      selectWorkout(await request<Workout>(path, json(workout.status === 'running' ? 'PUT' : 'PATCH', body))); setNotice('Cambios guardados.');
    });
  }
  async function finish() { if (!workout) return; await run(async () => { selectWorkout(await request<Workout>(`/me/workouts/${encodeURIComponent(workout.id)}/finish`, json('POST', { expectedRevision: workout.revision }))); setNotice('Entrenamiento terminado. Incluye solo las series guardadas.'); }); }
  async function loadHistory(cursor?: string) {
    if (!member) return;
    await run(async () => {
      setHistoryState('Cargando historial…');
      try { const params = new URLSearchParams({ from, to }); if (cursor) params.set('cursor', cursor);
        const page = await request<History>(`/members/${encodeURIComponent(member)}/workouts?${params}`);
        setHistory(previous => cursor && previous ? { workouts: [...previous.workouts, ...page.workouts], nextCursor: page.nextCursor } : page); setHistoryState('');
      } catch (e) { setHistoryState('No se pudo cargar el historial.'); throw e; }
    });
  }
  async function openWorkout(id: string) { await run(async () => { selectWorkout(await request<Workout>(`/workouts/${encodeURIComponent(id)}`)); }); }
  function addSet(ex: Exercise) { setSets(prev => [...prev, ex.measurementType === 'weight_repetitions' ? { exerciseId: ex.exerciseId, type: ex.measurementType, weightGrams: 0, repetitions: 1 } : ex.measurementType === 'repetitions' ? { exerciseId: ex.exerciseId, type: ex.measurementType, repetitions: 1 } : { exerciseId: ex.exerciseId, type: ex.measurementType, durationSeconds: 1 }]); }
  function updateSet(index: number, field: 'weightGrams' | 'repetitions' | 'durationSeconds', value: string) { setSets(prev => prev.map((s, i) => i === index ? { ...s, [field]: value === '' ? NaN : Number(value) } : s)); }
  const validSets = sets.length <= 1000 && sets.every(s => (s.type !== 'weight_repetitions' || Number.isInteger(s.weightGrams) && s.weightGrams! >= 0 && s.weightGrams! <= 10000000) && (s.type === 'duration' ? Number.isInteger(s.durationSeconds) && s.durationSeconds! >= 1 && s.durationSeconds! <= 86400 : Number.isInteger(s.repetitions) && s.repetitions! >= 1 && s.repetitions! <= 100000));
  const disabled = busy || offline;
  return <>
    <header><div className="header-inner"><span className="brand-mark" aria-hidden="true">✳</span><div><strong>Gym Galeno</strong></div></div></header>
    <main>
      <div className="intro"><p className="eyebrow">TUS ENTRENAMIENTOS</p><h1>Aprovecha tu día</h1><p>Tu ingreso, tu rutina y tu progreso en un solo lugar.</p></div>
      {offline && <div className="banner" role="status"><strong>Sin conexión.</strong> No puedes guardar. Lo que escribas se pierde si cierras esta página. <button type="button" onClick={checkConnection} disabled={busy}>Comprobar conexión</button></div>}
      {error && <div className="alert" role="alert">{error}</div>}{notice && <div className="notice" role="status">{notice}</div>}{busy && <p role="status">Cargando…</p>}
      {!member ? <section className="card login"><p className="eyebrow">HOLA</p><h2>{firstTime ? 'Crea tu contraseña' : 'Inicia sesión'}</h2>{firstTime ? <UseAccessCode offline={offline} onDone={activated => { setDni(activated); setFirstTime(false); setError(''); setNotice('Contraseña creada. Ya puedes iniciar sesión.'); }} /> : <><p>Usa tu DNI y tu contraseña.</p><form onSubmit={login}><label>DNI<input autoComplete="username" inputMode="numeric" pattern="[0-9]{8}" required value={dni} onChange={e => setDni(e.target.value)} /></label><label>Contraseña<input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></label><button disabled={disabled}>Iniciar sesión</button></form></>}<button type="button" className="text-button" onClick={() => { setFirstTime(!firstTime); setError(''); setNotice(''); }}>{firstTime ? 'Ya tengo contraseña' : '¿Primera vez? Usa tu código de acceso'}</button></section> : <>
        <EntryQr offline={offline} onSignedOut={() => { setMember(''); setError('Tu sesión terminó. Inicia sesión otra vez.'); }} />
        <section className="card"><div className="section-heading"><div><p className="eyebrow">TU PLAN</p><h2>Rutina actual</h2></div><button className="secondary" disabled={disabled} onClick={() => void run(() => loadRoutine(member))}>Actualizar</button></div>{routineState && <p role="status">{routineState}</p>}{routine && <><h3>{routine.name}</h3><div className="days">{routine.days.map(item => <div className="day" key={item.day}><strong>Día {item.day}</strong>{item.exercises.length ? <ul>{item.exercises.map(ex => <li key={ex.exerciseId}>{ex.name} <span>({measurementNames[ex.measurementType]})</span></li>)}</ul> : <p>Sin ejercicios.</p>}</div>)}</div></>}<button disabled={disabled} onClick={start}>Empezar o continuar entrenamiento</button><p className="hint">Para empezar necesitas haber registrado hoy tu ingreso y tener tu plan al día.</p></section>
        {workout && <section className="card" aria-labelledby="workout-title"><div className="section-heading"><div><p className="eyebrow">{day(workout.localDate)}, {statusNames[workout.status]}</p><h2 id="workout-title" ref={workoutHeading} tabIndex={-1}>Entrenamiento del día {workout.day}</h2><p className="hint">Empezó el {moment(workout.startedAt)}</p></div><button className="secondary" disabled={disabled} onClick={reload}>Volver a cargar</button></div><p className="hint">Volver a cargar borra lo que no hayas guardado.</p>{!workout.exercises.length && <p>Este entrenamiento no tiene ejercicios.</p>}{workout.exercises.map(ex => <div className="exercise" key={ex.exerciseId}><div className="section-heading"><h3>{ex.name}</h3><button className="secondary" disabled={disabled || conflict} onClick={() => addSet(ex)}>Agregar serie</button></div>{sets.map((s, index) => s.exerciseId !== ex.exerciseId ? null : <div className="set-row" key={index}><strong>Serie {sets.slice(0, index + 1).filter(item => item.exerciseId === ex.exerciseId).length}</strong>{s.type === 'weight_repetitions' && <label>Peso (gramos)<input type="number" min="0" max="10000000" step="1" disabled={busy || conflict} value={Number.isNaN(s.weightGrams) ? '' : s.weightGrams} onChange={e => updateSet(index, 'weightGrams', e.target.value)} /></label>}{s.type !== 'duration' ? <label>Repeticiones<input type="number" min="1" max="100000" step="1" disabled={busy || conflict} value={Number.isNaN(s.repetitions) ? '' : s.repetitions} onChange={e => updateSet(index, 'repetitions', e.target.value)} /></label> : <label>Segundos<input type="number" min="1" max="86400" step="1" disabled={busy || conflict} value={Number.isNaN(s.durationSeconds) ? '' : s.durationSeconds} onChange={e => updateSet(index, 'durationSeconds', e.target.value)} /></label>}<button className="text-button" aria-label={`Quitar serie ${index + 1} de ${ex.name}`} disabled={disabled || conflict} onClick={() => setSets(prev => prev.filter((_, i) => i !== index))}>Quitar</button></div>)}</div>)}{workout.status !== 'running' && <label>Notas<textarea maxLength={2000} disabled={busy || conflict} value={notes} onChange={e => setNotes(e.target.value)} /></label>}{!validSets && <p className="alert">Escribe números enteros válidos en todas las series.</p>}<div className="actions"><button disabled={disabled || conflict || !validSets} onClick={save}>{workout.status === 'running' ? 'Guardar series' : 'Guardar corrección'}</button>{workout.status === 'running' && <button className="secondary" disabled={disabled || conflict} onClick={finish}>Terminar entrenamiento</button>}</div>{workout.status === 'running' && <p className="hint">Guarda las series antes de terminar. Lo que no guardes se pierde.</p>}</section>}
        <section className="card"><p className="eyebrow">TOMA AIRE</p><h2>Descanso entre series</h2><p>No alarga el tiempo límite del entrenamiento.</p><div className="timer"><label>Segundos<input type="number" min="1" max="3600" value={seconds} onChange={e => setSeconds(Number(e.target.value))} /></label><output aria-live="polite">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</output><button className="secondary" disabled={!Number.isInteger(seconds) || seconds < 1 || seconds > 3600} onClick={() => setTimerEnd(Date.now() + seconds * 1000)}>Empezar descanso</button><button className="text-button" onClick={() => { setTimerEnd(null); setRemaining(0); }}>Reiniciar</button></div></section>
        <section className="card"><p className="eyebrow">TU PROGRESO</p><h2>Historial</h2><p>Elige hasta 31 días.</p><form className="date-form" onSubmit={e => { e.preventDefault(); void loadHistory(); }}><label>Desde<input type="date" required value={from} onChange={e => { setFrom(e.target.value); setHistory(null); }} /></label><label>Hasta<input type="date" required value={to} onChange={e => { setTo(e.target.value); setHistory(null); }} /></label><button disabled={disabled}>Buscar</button></form>{historyState && <p role="status">{historyState}</p>}{history && <>{history.workouts.length === 0 ? <p>No hay entrenamientos en esas fechas.</p> : <ul className="history">{history.workouts.map(w => <li key={w.id}><div><strong>Día {w.day}</strong><p>{day(w.localDate)}, {statusNames[w.status]}</p></div><button className="secondary" disabled={disabled} onClick={() => openWorkout(w.id)}>Ver detalle</button></li>)}</ul>}{history.nextCursor && <button className="secondary" disabled={disabled} onClick={() => loadHistory(history.nextCursor!)}>Ver más</button>}</>}</section>
      </>}
      <footer>Tus entrenamientos son privados. Lo que no guardes se pierde al cerrar esta página.</footer>
    </main>
  </>;
}

const pages: Partial<Record<string, ComponentType>> = { '/staff': StaffDashboard, '/reception': Reception,
  '/inicio': lazy(() => import('./home.js')) };
const Page = pages[window.location.pathname] ?? App;
createRoot(document.getElementById('root')!).render(<Suspense><Page /></Suspense>);
