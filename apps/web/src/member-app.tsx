import { useEffect, useRef, useState, type FormEvent } from 'react';
import { AppBar, Field, Notice, Panel } from '@/components/app';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { day, earlier, moment } from './dates.js';
import { PlanDays, SetsEditor } from './training.js';
import { statusNames, validSets, type History, type PlanDay, type SetEntry, type Workout } from './training-utils.js';
import { EntryQr, UseAccessCode } from './member-entry.js';
import { MemberAttendance } from './member-attendance.js';
import { WorkoutProgress } from './workout-progress.js';
import { PersonalRecords } from './personal-records.js';
import { AccountSettings } from './account-settings.js';
import './theme.css';

type Routine = { name: string; days: PlanDay[] };

class RequestError extends Error { constructor(public status: number) { super(`Request failed (${status})`); } }
const api = '/api/v1';
async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(api + path, { ...options, cache: 'no-store', credentials: 'same-origin', headers: options.body ? { 'Content-Type': 'application/json' } : undefined });
  if (!response.ok) throw new RequestError(response.status);
  return response.status === 204 ? undefined as T : response.json() as Promise<T>;
}
const json = (method: string, body: object): RequestInit => ({ method, body: JSON.stringify(body) });
const dateLima = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Lima', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

export default function MemberApp() {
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
  const [savedSetsVersion, setSavedSetsVersion] = useState(0);
  const [notes, setNotes] = useState('');
  const [conflict, setConflict] = useState(false);
  const [from, setFrom] = useState(() => earlier(dateLima(), 30));
  const [to, setTo] = useState(dateLima);
  const [history, setHistory] = useState<History | null>(null);
  const [historyState, setHistoryState] = useState('');
  const historyRequest = useRef<AbortController | null>(null);
  const session = useRef(0);
  const sessionId = session.current;
  const [seconds, setSeconds] = useState(60);
  const [remaining, setRemaining] = useState(0);
  const [timerEnd, setTimerEnd] = useState<number | null>(null);
  const [timerNotice, setTimerNotice] = useState('');
  const workoutHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { document.title = 'Socios | Gym Galeno'; }, []);
  useEffect(() => { if (workout?.id) workoutHeading.current?.focus(); }, [workout?.id]);

  useEffect(() => {
    const down = () => setOffline(true);
    window.addEventListener('offline', down);
    return () => window.removeEventListener('offline', down);
  }, []);
  useEffect(() => {
    if (timerEnd === null) return;
    const tick = () => {
      const left = Math.max(0, Math.ceil((timerEnd - Date.now()) / 1000));
      setRemaining(left);
      if (!left) { setTimerEnd(null); setTimerNotice('Descanso terminado.'); }
    };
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
  function endSession(message?: string) {
    if (session.current !== sessionId) return;
    session.current++;
    historyRequest.current?.abort();
    historyRequest.current = null;
    setMember('');
    setBusy(false);
    setNotice(message ?? '');
    setError(message ? '' : 'Tu sesión terminó. Inicia sesión otra vez.');
    setRoutine(null);
    setRoutineState('');
    setWorkout(null);
    setSets([]);
    setNotes('');
    setConflict(false);
    setHistory(null);
    setHistoryState('');
    const today = dateLima();
    setFrom(earlier(today, 30));
    setTo(today);
    setSeconds(60);
    setRemaining(0);
    setTimerEnd(null);
  }

  async function run(action: (isCurrent: () => boolean) => Promise<void>) {
    const isCurrent = () => session.current === sessionId;
    if (!isCurrent()) return;
    setBusy(true); setError(''); setNotice('');
    try { await action(isCurrent); }
    catch (e) {
      if (!isCurrent()) return;
      if (e instanceof RequestError && e.status === 401) endSession();
      else showError(e);
    } finally { if (isCurrent()) setBusy(false); }
  }
  async function login(e: FormEvent) {
    e.preventDefault(); if (offline) return;
    await run(async isCurrent => {
      try { await request('/sessions/member', json('POST', { dni, password })); }
      catch (e) {
        if (!(e instanceof RequestError) || e.status !== 401) throw e;
        if (isCurrent()) showError(e);
        return;
      }
      if (!isCurrent()) return;
      setPassword('');
      const { memberId } = await request<{ memberId: string }>('/me/balance');
      if (!isCurrent()) return;
      setMember(memberId);
      await loadRoutine(memberId, isCurrent);
    });
  }
  async function checkConnection() {
    setBusy(true); setError('');
    try {
      await request('/me/balance');
      if (session.current !== sessionId) return;
      setOffline(false); setNotice('Conectado. Nada se guardó mientras no había conexión.');
    } catch (e) {
      if (session.current !== sessionId) return;
      if (e instanceof RequestError) {
        setOffline(false);
        if (member && e.status === 401) endSession();
        else setNotice('Conectado. Inicia sesión si hace falta. Nada se guardó mientras no había conexión.');
      } else { setOffline(true); setError('Sigues sin conexión. Inténtalo otra vez en un momento.'); }
    } finally { if (session.current === sessionId) setBusy(false); }
  }
  async function loadRoutine(id: string, isCurrent: () => boolean) {
    setRoutineState('Cargando rutina…'); setRoutine(null);
    try {
      const loaded = await request<Routine>(`/members/${encodeURIComponent(id)}/routine`);
      if (!isCurrent()) return;
      setRoutine(loaded); setRoutineState('');
    } catch (e) {
      if (!isCurrent()) return;
      if (e instanceof RequestError && e.status === 404) setRoutineState('Todavía no tienes una rutina. Pídesela a tu entrenador.');
      else { setRoutineState('No se pudo cargar la rutina.'); throw e; }
    }
  }
  function selectWorkout(w: Workout) {
    setWorkout(w); setSets(w.sets.map(s => ({ ...s }))); setNotes(w.notes ?? ''); setConflict(false);
    setHistory(previous => previous?.workouts.some(item => item.id === w.id)
      ? { ...previous, workouts: previous.workouts.map(item => item.id === w.id ? w : item) } : previous);
  }
  async function loadWorkout(path: string, options?: RequestInit, message?: string) {
    await run(async isCurrent => {
      const loaded = await request<Workout>(path, options);
      if (!isCurrent()) return;
      selectWorkout(loaded);
      if (options?.method === 'PUT' || options?.method === 'PATCH') setSavedSetsVersion(n => n + 1);
      if (message) setNotice(message);
    });
  }
  async function start() { await loadWorkout('/me/workouts', { method: 'POST' }, 'Entrenamiento en curso.'); }
  async function reload() {
    if (!workout) return;
    await loadWorkout(`/workouts/${encodeURIComponent(workout.id)}`, undefined, 'Se cargó la última versión guardada.');
  }
  async function save() {
    if (!workout) return;
    const path = workout.status === 'running' ? `/me/workouts/${encodeURIComponent(workout.id)}/sets` : `/workouts/${encodeURIComponent(workout.id)}/history`;
    const body = workout.status === 'running' ? { expectedRevision: workout.revision, sets } : { expectedRevision: workout.revision, sets, notes: notes || null };
    await loadWorkout(path, json(workout.status === 'running' ? 'PUT' : 'PATCH', body), 'Cambios guardados.');
  }
  async function finish() {
    if (!workout) return;
    await loadWorkout(`/me/workouts/${encodeURIComponent(workout.id)}/finish`, json('POST', { expectedRevision: workout.revision }),
      'Entrenamiento terminado. Incluye solo las series guardadas.');
  }
  async function loadHistory(cursor?: string) {
    if (!member) return;
    historyRequest.current?.abort();
    const controller = new AbortController();
    historyRequest.current = controller;
    if (!cursor) setHistory(null);
    await run(async isCurrent => {
      setHistoryState('Cargando historial…');
      try {
        const params = new URLSearchParams({ from, to });
        if (cursor) params.set('cursor', cursor);
        const page = await request<History>(`/members/${encodeURIComponent(member)}/workouts?${params}`, { signal: controller.signal });
        if (controller.signal.aborted || !isCurrent()) return;
        setHistory(previous => cursor && previous ? { workouts: [...previous.workouts, ...page.workouts], nextCursor: page.nextCursor } : page);
        setHistoryState('');
      } catch (e) {
        if (controller.signal.aborted || !isCurrent()) return;
        if (e instanceof RequestError && [401, 403, 404].includes(e.status)) setHistory(null);
        setHistoryState('No se pudo cargar el historial.');
        throw e;
      }
    });
  }
  const savable = validSets(sets);
  const disabled = busy || offline;
  return <>
    <a href="#contenido-principal" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:font-medium focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring">Saltar al contenido</a>
    <AppBar className="max-w-3xl">{member && <AccountSettings key={member} account={{ kind: 'member', id: member }}
      offline={offline} onSessionEnded={endSession} />}</AppBar>
    <main id="contenido-principal" tabIndex={-1} className="mx-auto grid w-full grid-cols-1 max-w-3xl gap-5 px-5 py-8 md:px-8 md:py-12">
      <div className="mb-3">
        <h1 className="text-5xl md:text-6xl">Aprovecha tu día</h1>
        <p className="mt-3 text-lg text-muted-foreground">Tu ingreso, tu rutina y tu progreso en un solo lugar.</p>
      </div>
      {offline && <Notice kind="warning" action={<Button type="button" variant="outline" onClick={checkConnection} disabled={busy}>Comprobar conexión</Button>}>
        <strong>Sin conexión.</strong> No puedes guardar. Lo que escribas se pierde si cierras esta página.</Notice>}
      {error && <Notice kind="destructive">{error}</Notice>}
      {notice && <Notice kind="success">{notice}</Notice>}
      {busy && <p role="status">Cargando…</p>}
      {!member ? <Panel className="max-w-lg">
        <h2 className="text-3xl">{firstTime ? 'Crea tu contraseña' : 'Inicia sesión'}</h2>
        {firstTime ? <UseAccessCode offline={offline} onDone={activated => { setDni(activated); setFirstTime(false); setError(''); setNotice('Contraseña creada. Ya puedes iniciar sesión.'); }} />
          : <form onSubmit={login} className="grid gap-5">
            <p>Usa tu DNI y tu contraseña.</p>
            <Field label="DNI"><Input autoComplete="username" inputMode="numeric" pattern="[0-9]{8}" required value={dni} onChange={e => setDni(e.target.value)} /></Field>
            <Field label="Contraseña"><Input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} /></Field>
            <Button size="lg" disabled={disabled}>Iniciar sesión</Button>
          </form>}
        <Button type="button" variant="link" className="h-auto justify-self-start px-0 py-2 text-left whitespace-normal underline" onClick={() => { setFirstTime(!firstTime); setError(''); setNotice(''); }}>
          {firstTime ? 'Ya tengo contraseña' : '¿Primera vez? Usa tu código de acceso'}</Button>
      </Panel> : <>
        <EntryQr offline={offline} onSignedOut={endSession} />
        {!offline && <MemberAttendance onSignedOut={endSession} />}

        <Panel>
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-3xl">Rutina actual</h2>
            <Button variant="outline" disabled={disabled} onClick={() => void run(isCurrent => loadRoutine(member, isCurrent))}>Actualizar</Button>
          </div>
          {routineState && <p role="status">{routineState}</p>}
          {routine && <>
            <h3 className="text-2xl">{routine.name}</h3>
            <PlanDays days={routine.days} />
          </>}
          <Button size="lg" className="h-auto min-h-12 py-2 whitespace-normal" disabled={disabled} onClick={start}>Empezar o continuar entrenamiento</Button>
          <p className="text-sm text-muted-foreground">Para empezar necesitas haber registrado hoy tu ingreso y tener tu plan al día.</p>
        </Panel>

        <Panel>
          <h2 className="text-3xl">Descanso entre series</h2>
          <output aria-live="off" className="font-display text-7xl leading-none font-semibold tabular-nums">{Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')}</output>
          <span role="status" className="sr-only">{timerNotice}</span>
          <div className="flex flex-wrap items-end gap-3">
            <Field label="Segundos" className="w-full sm:w-28"><Input type="number" min="1" max="3600" value={seconds} onChange={e => setSeconds(Number(e.target.value))} /></Field>
            <Button variant="outline" className="max-sm:flex-1 max-sm:px-4" disabled={!Number.isInteger(seconds) || seconds < 1 || seconds > 3600} onClick={() => { setTimerEnd(Date.now() + seconds * 1000); setTimerNotice(`Descanso de ${seconds} segundos iniciado.`); }}>Empezar descanso</Button>
            <Button variant="ghost" className="max-sm:px-4" onClick={() => { setTimerEnd(null); setRemaining(0); setTimerNotice('Descanso reiniciado.'); }}>Reiniciar</Button>
          </div>
          <p className="text-sm text-muted-foreground">No alarga el tiempo límite del entrenamiento.</p>
        </Panel>

        {workout && <Panel aria-labelledby="workout-title" role="region">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h2 id="workout-title" ref={workoutHeading} tabIndex={-1} className="text-3xl">Entrenamiento del día {workout.day}</h2>
              <p className="mt-2 flex flex-wrap items-center gap-2"><Badge variant={workout.status === 'completed' ? 'success' : 'outline'}>{statusNames[workout.status]}</Badge>{day(workout.localDate)}</p>
              <p className="mt-1 text-sm text-muted-foreground">Empezó el {moment(workout.startedAt)}</p>
            </div>
            <Button variant="outline" disabled={disabled} onClick={reload}>Volver a cargar</Button>
          </div>
          <p className="text-sm text-muted-foreground">Volver a cargar borra lo que no hayas guardado.</p>
          <SetsEditor exercises={workout.exercises} sets={sets} disabled={disabled || conflict} locked={busy || conflict} onChange={setSets} />
          {workout.status !== 'running' && <Field label="Notas"><Textarea maxLength={2000} disabled={busy || conflict} value={notes} onChange={e => setNotes(e.target.value)} /></Field>}
          <div className="flex flex-wrap gap-3">
            <Button disabled={disabled || conflict || !savable} onClick={save}>{workout.status === 'running' ? 'Guardar series' : 'Guardar corrección'}</Button>
            {workout.status === 'running' && <Button variant="outline" disabled={disabled || conflict} onClick={finish}>Terminar entrenamiento</Button>}
          </div>
          {workout.status === 'running' && <p className="text-sm text-muted-foreground">Guarda las series antes de terminar. Lo que no guardes se pierde.</p>}
        </Panel>}

        {!offline && <PersonalRecords key={`${sessionId}:${member}:${savedSetsVersion}`} onSignedOut={endSession} />}

        <Panel>
          <h2 className="text-3xl">Historial</h2>
          <form className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]" onSubmit={e => { e.preventDefault(); void loadHistory(); }}>
            <Field label="Desde"><Input type="date" required disabled={busy} value={from} onChange={e => { setFrom(e.target.value); setHistory(null); setHistoryState(''); }} /></Field>
            <Field label="Hasta"><Input type="date" required disabled={busy} value={to} onChange={e => { setTo(e.target.value); setHistory(null); setHistoryState(''); }} /></Field>
            <Button variant="outline" disabled={disabled}>Buscar</Button>
          </form>
          <p className="text-sm text-muted-foreground">Elige hasta 31 días.</p>
          {historyState && <p role="status">{historyState}</p>}
          {history && <>
            {history.workouts.length === 0 ? <p>No hay entrenamientos en esas fechas.</p> : <>
              <WorkoutProgress workouts={history.workouts} partial={history.nextCursor !== null} />
              {history.nextCursor && <Button variant="outline" disabled={disabled} onClick={() => loadHistory(history.nextCursor!)}>Ver más</Button>}
              <ul>{history.workouts.map(w => <li key={w.id} className="flex items-center justify-between gap-4 border-t border-divider py-3">
                <div><strong>Día {w.day}</strong><p className="text-muted-foreground">{day(w.localDate)}, {statusNames[w.status]}</p></div>
                <Button variant="outline" disabled={disabled} aria-label={`Ver detalle del día ${w.day}, ${day(w.localDate)}`} onClick={() => loadWorkout(`/workouts/${encodeURIComponent(w.id)}`)}>Ver detalle</Button>
              </li>)}</ul>
            </>}
          </>}
        </Panel>
      </>}
      <p className="text-sm text-muted-foreground">Tus entrenamientos los ven tú, tu entrenador y la administración. Lo que no guardes se pierde al cerrar esta página.</p>
    </main>
  </>;
}
