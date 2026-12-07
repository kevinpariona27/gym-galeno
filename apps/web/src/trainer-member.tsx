import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Field, Notice, Panel } from '@/components/app';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { api, failureOf, useTask } from './api.js';
import { day, earlier, moment } from './dates.js';
import { limaDate } from './reception-utils.js';
import { PlanEditor, type Exercise, type Template } from './trainer-plans.js';
import { PlanDays, SetsEditor } from './training.js';
import { blankDraft, draftOf, planBody, statusNames, validSets, type Draft, type History, type PlanDay, type Workout } from './training-utils.js';

export type AssignedMember = { id: string; name: string; routineName: string | null };
type Routine = { id: string; templateId: string | null; name: string; days: PlanDay[] };

function RoutinePanel({ member, exercises, templates, onChanged, onSignedOut }: {
  member: AssignedMember; exercises: Exercise[]; templates: Template[]; onChanged: () => Promise<void>; onSignedOut: () => void;
}) {
  const path = `/members/${encodeURIComponent(member.id)}/routine`;
  // Undefined until it loads; null when the member has none.
  const [routine, setRoutine] = useState<Routine | null | undefined>();
  const [editing, setEditing] = useState(false);
  // 'current', 'blank' or a template id.
  const [base, setBase] = useState('blank');
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [done, setDone] = useState('');
  const loading = useTask('loadTraining', onSignedOut);
  const saving = useTask('saveRoutine', onSignedOut);
  const load = () => loading.run(async () => {
    try { setRoutine(await api<Routine>('GET', path)); }
    catch (caught) { if (failureOf(caught)?.status !== 404) throw caught; setRoutine(null); }
  });
  useEffect(() => { void load(); }, []);
  const choose = (next: string) => {
    setBase(next);
    const source = next === 'current' ? routine : templates.find(item => item.id === next);
    setDraft(source ? draftOf(source) : blankDraft);
  };
  const open = () => { choose(routine ? 'current' : 'blank'); setDone(''); saving.clearError(); setEditing(true); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void saving.run(async () => {
      const templateId = base === 'current' ? routine?.templateId ?? null : base === 'blank' ? null : base;
      const saved = await api<Routine>('PUT', path, { ...planBody(draft), templateId, expectedActiveId: routine?.id ?? null });
      setRoutine(saved);
      setEditing(false);
      setDone(`Rutina guardada. ${member.name} empieza en el día 1.`);
      await onChanged();
    });
  };
  return <Panel>
    <div className="flex items-center justify-between gap-4"><h2 className="text-3xl">Rutina</h2>
      {!editing && routine && <Button type="button" variant="outline" onClick={open}>Cambiar rutina</Button>}</div>
    {loading.busy && <p role="status">Cargando rutina…</p>}
    {loading.error && <Notice kind="destructive" action={<Button type="button" variant="outline" onClick={() => void load()}>Cargar otra vez</Button>}>{loading.error}</Notice>}
    {done && <Notice kind="success">{done}</Notice>}
    {!editing && routine && <><h3 className="text-2xl wrap-anywhere">{routine.name}</h3><PlanDays days={routine.days} /></>}
    {!editing && routine === null && <><p>Todavía no tiene una rutina.</p><Button type="button" size="lg" className="sm:self-start" onClick={open}>Crear rutina</Button></>}
    {editing && <form onSubmit={submit} className="grid gap-5">
      <div className="grid gap-2">
        <Field label="Empezar con"><NativeSelect value={base} onChange={e => choose(e.target.value)}>
          {routine && <NativeSelectOption value="current">La rutina actual</NativeSelectOption>}
          <NativeSelectOption value="blank">Una rutina en blanco</NativeSelectOption>
          {templates.map(item => <NativeSelectOption key={item.id} value={item.id}>Plantilla: {item.name}</NativeSelectOption>)}
        </NativeSelect></Field>
        <p className="text-sm text-muted-foreground">Si eliges otra opción, se borra lo que cambiaste abajo. Los cambios son solo para {member.name}.</p>
      </div>
      <PlanEditor draft={draft} exercises={exercises} onChange={setDraft} />
      {routine && <Notice kind="warning">Al guardar, la rutina anterior se archiva y {member.name} vuelve a empezar en el día 1. Sus entrenamientos se conservan.</Notice>}
      {saving.error && <Notice kind="destructive">{saving.error}</Notice>}
      <div className="flex flex-wrap gap-3"><Button disabled={saving.busy}>Guardar rutina</Button>
        <Button type="button" variant="ghost" disabled={saving.busy} onClick={() => setEditing(false)}>Cancelar</Button></div>
    </form>}
  </Panel>;
}

function CorrectWorkout({ workout, onSaved, onClose, onSignedOut }: {
  workout: Workout; onSaved: (workout: Workout) => void; onClose: () => void; onSignedOut: () => void;
}) {
  const [sets, setSets] = useState(workout.sets);
  const [notes, setNotes] = useState(workout.notes ?? '');
  const heading = useRef<HTMLHeadingElement>(null);
  const { busy, error, run } = useTask('saveWorkout', onSignedOut);
  useEffect(() => heading.current?.focus(), []);
  // The API corrects only workouts that already ended.
  const running = workout.status === 'running';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => onSaved(await api<Workout>('PATCH', `/workouts/${encodeURIComponent(workout.id)}/history`,
      { expectedRevision: workout.revision, sets, notes: notes || null })));
  };
  return <form onSubmit={submit}><Panel>
    <div>
      <h2 ref={heading} tabIndex={-1} className="text-3xl">Entrenamiento del día {workout.day}</h2>
      <p className="mt-2 flex flex-wrap items-center gap-2"><Badge variant={workout.status === 'completed' ? 'success' : 'outline'}>{statusNames[workout.status]}</Badge>Empezó el {moment(workout.startedAt)}</p>
    </div>
    <p>{running ? 'El socio está entrenando. Podrás corregirlo cuando termine.' : 'Si corriges algo, queda registrado que fuiste tú.'}</p>
    <SetsEditor exercises={workout.exercises} sets={sets} disabled={busy || running} locked={busy || running} onChange={setSets} />
    <Field label="Notas"><Textarea maxLength={2000} disabled={busy || running} value={notes} onChange={e => setNotes(e.target.value)} /></Field>
    {error && <Notice kind="destructive">{error}</Notice>}
    <div className="flex flex-wrap gap-3">{!running && <Button disabled={busy || !validSets(sets)}>Guardar corrección</Button>}
      <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>Cerrar</Button></div>
  </Panel></form>;
}

function HistoryPanel({ member, onSignedOut }: { member: AssignedMember; onSignedOut: () => void }) {
  const [from, setFrom] = useState(() => earlier(limaDate(), 30));
  const [to, setTo] = useState(() => limaDate());
  const [history, setHistory] = useState<History | null>(null);
  const [open, setOpen] = useState<Workout | null>(null);
  const [done, setDone] = useState('');
  const { busy, error, run } = useTask('loadTraining', onSignedOut);
  const load = (cursor?: string) => run(async () => {
    const params = new URLSearchParams({ from, to, ...(cursor ? { cursor } : {}) });
    const page = await api<History>('GET', `/members/${encodeURIComponent(member.id)}/workouts?${params}`);
    setHistory(previous => cursor && previous ? { workouts: [...previous.workouts, ...page.workouts], nextCursor: page.nextCursor } : page);
  });
  useEffect(() => { void load(); }, []);
  const reset = () => { setHistory(null); setOpen(null); setDone(''); };
  return <div className="grid gap-5">
    <Panel>
      <h2 className="text-3xl">Entrenamientos</h2>
      <form className="grid items-end gap-4 sm:grid-cols-[1fr_1fr_auto]" onSubmit={e => { e.preventDefault(); reset(); void load(); }}>
        {/* Read-only while loading, so an answer always matches the dates on screen. */}
        <Field label="Desde"><Input type="date" required readOnly={busy} max={to} value={from} onChange={e => { setFrom(e.target.value); reset(); }} /></Field>
        <Field label="Hasta"><Input type="date" required readOnly={busy} value={to} onChange={e => { setTo(e.target.value); reset(); }} /></Field>
        <Button variant="outline" disabled={busy}>Buscar</Button>
      </form>
      <p className="text-sm text-muted-foreground">Elige hasta 31 días.</p>
      {busy && <p role="status">Cargando entrenamientos…</p>}
      {error && <Notice kind="destructive">{error}</Notice>}
      {done && <Notice kind="success">{done}</Notice>}
      {history && (history.workouts.length === 0 ? <p>No hay entrenamientos en esas fechas.</p> : <ul>{history.workouts.map(item => <li key={item.id} className="flex items-center justify-between gap-4 border-t border-divider py-2.5">
        <div><strong>{day(item.localDate)}</strong><p className="text-sm text-muted-foreground">Día {item.day}, {statusNames[item.status].toLowerCase()}, {item.sets.length} {item.sets.length === 1 ? 'serie' : 'series'}</p></div>
        <Button type="button" variant="outline" aria-label={`Ver el entrenamiento del ${day(item.localDate)}`} onClick={() => { setDone(''); setOpen(item); }}>Ver</Button>
      </li>)}</ul>)}
      {history?.nextCursor && <Button type="button" variant="outline" disabled={busy} onClick={() => void load(history.nextCursor!)}>Ver más</Button>}
    </Panel>
    {open && <CorrectWorkout key={open.id} workout={open} onSignedOut={onSignedOut} onClose={() => setOpen(null)} onSaved={saved => {
      setHistory(previous => previous && { ...previous, workouts: previous.workouts.map(item => item.id === saved.id ? saved : item) });
      setOpen(null);
      setDone(`Corrección guardada: ${day(saved.localDate)}.`);
    }} />}
  </div>;
}

export function TrainingOf({ onBack, ...props }: {
  member: AssignedMember; exercises: Exercise[]; templates: Template[]; onBack: () => void; onChanged: () => Promise<void>; onSignedOut: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus(), []);
  return <section aria-labelledby="trainer-member" className="grid gap-5">
    <div><Button type="button" variant="link" className="px-0 underline" onClick={onBack}>Volver a mis socios</Button>
      <h1 id="trainer-member" ref={heading} tabIndex={-1} className="mt-2 text-5xl wrap-anywhere">{props.member.name}</h1></div>
    <div className="grid grid-cols-1 items-start gap-5 md:grid-cols-2">
      <RoutinePanel {...props} />
      <HistoryPanel member={props.member} onSignedOut={props.onSignedOut} />
    </div>
  </section>;
}
