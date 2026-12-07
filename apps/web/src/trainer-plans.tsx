import { useState, type FormEvent } from 'react';
import { ArrowDownIcon, ArrowUpIcon, XIcon } from 'lucide-react';
import { Field, Notice, Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { api, failureOf, uncertain, useTask } from './api.js';
import { PlanDays } from './training.js';
import { blankDraft, draftOf, measurementNames, moveItem, planBody, type Draft, type Measurement, type PlanDay } from './training-utils.js';

export type Exercise = { id: string; revision: number; name: string; measurementType: Measurement };
export type Template = { id: string; creatorId: string; revision: number; name: string; days: PlanDay[] };
/** Someone else saved first, or the answer was lost: show the current list before anyone tries again. */
const outdated = (error: unknown) => failureOf(error)?.status === 409 || uncertain(error);
const maxDays = 31;
const maxExercises = 64;

/** Name, days and ordered exercises of a template or routine. */
export function PlanEditor({ draft, exercises, onChange }: { draft: Draft; exercises: Exercise[]; onChange: (draft: Draft) => void }) {
  const names = new Map(exercises.map(item => [item.id, item.name]));
  const sorted = [...exercises].sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const setDay = (index: number, ids: string[]) => onChange({ ...draft, days: draft.days.map((item, i) => i === index ? ids : item) });
  return <>
    <Field label="Nombre"><Input required pattern=".*\S.*" maxLength={120} autoComplete="off" value={draft.name} onChange={e => onChange({ ...draft, name: e.target.value })} /></Field>
    {draft.days.map((ids, index) => {
      const day = index + 1;
      const available = sorted.filter(item => !ids.includes(item.id));
      return <div key={index} role="group" aria-label={`Día ${day}`} className="min-w-0 border-t pt-3">
        <div className="flex min-h-(--control) items-center justify-between gap-4">
          <h3 className="text-2xl">Día {day}</h3>
          {draft.days.length > 1 && <Button type="button" variant="link" className="px-0 underline" onClick={() => onChange({ ...draft, days: draft.days.filter((_, i) => i !== index) })}>Quitar día {day}</Button>}
        </div>
        {ids.length > 0 && <ol className="mt-2">{ids.map((id, place) => {
          const name = names.get(id) ?? 'Ejercicio';
          return <li key={id} className="flex items-center gap-1 border-t border-divider py-1.5">
            <span className="mr-auto min-w-0 wrap-anywhere">{name}</span>
            <Button type="button" variant="ghost" size="icon" aria-label={`Subir ${name}`} disabled={place === 0} onClick={() => setDay(index, moveItem(ids, place, -1))}><ArrowUpIcon aria-hidden="true" /></Button>
            <Button type="button" variant="ghost" size="icon" aria-label={`Bajar ${name}`} disabled={place === ids.length - 1} onClick={() => setDay(index, moveItem(ids, place, 1))}><ArrowDownIcon aria-hidden="true" /></Button>
            <Button type="button" variant="ghost" size="icon" aria-label={`Quitar ${name} del día ${day}`} onClick={() => setDay(index, ids.filter(item => item !== id))}><XIcon aria-hidden="true" /></Button>
          </li>;
        })}</ol>}
        {/* Choosing an exercise adds it at once; the list then returns to its first option. */}
        {available.length > 0 && ids.length < maxExercises && <div className="mt-2"><NativeSelect aria-label={`Agregar ejercicio al día ${day}`} value=""
          onChange={e => setDay(index, [...ids, e.target.value])}>
          <NativeSelectOption value="">Agregar ejercicio…</NativeSelectOption>
          {available.map(item => <NativeSelectOption key={item.id} value={item.id}>{item.name} ({measurementNames[item.measurementType]})</NativeSelectOption>)}
        </NativeSelect></div>}
      </div>;
    })}
    {exercises.length === 0 && <p>Todavía no hay ejercicios. Créalos primero en Ejercicios.</p>}
    {draft.days.length < maxDays && <Button type="button" variant="outline" className="justify-self-start self-start" onClick={() => onChange({ ...draft, days: [...draft.days, []] })}>Agregar día {draft.days.length + 1}</Button>}
  </>;
}

type Shared = { exercises: Exercise[]; onChanged: () => Promise<void>; onSignedOut: () => void };

export function Exercises({ exercises, onChanged, onSignedOut }: Shared) {
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [name, setName] = useState('');
  const [type, setType] = useState<Measurement>('weight_repetitions');
  const [done, setDone] = useState('');
  const { busy, error, run, clearError } = useTask('saveExercise', onSignedOut);
  const open = (item: Exercise | null) => {
    setEditing(item); setName(item?.name ?? ''); setType(item?.measurementType ?? 'weight_repetitions'); setDone(''); clearError();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setDone('');
    void run(async () => {
      const body = { name: name.trim(), measurementType: type };
      try {
        if (editing) await api('PUT', `/exercises/${encodeURIComponent(editing.id)}`, { ...body, expectedRevision: editing.revision });
        else await api('POST', '/exercises', body);
      } catch (caught) {
        if (outdated(caught)) await onChanged();
        throw caught;
      }
      open(null);
      setDone(`Ejercicio guardado: ${body.name}.`);
      await onChanged();
    });
  };
  return <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.45fr)]">
    <form onSubmit={submit}><Panel>
      <h2 className="text-3xl">{editing ? 'Editar ejercicio' : 'Nuevo ejercicio'}</h2>
      <Field label="Nombre"><Input required pattern=".*\S.*" maxLength={120} autoComplete="off" value={name} onChange={e => setName(e.target.value)} /></Field>
      <Field label="Qué se anota"><NativeSelect value={type} onChange={e => setType(e.target.value as Measurement)}>
        <NativeSelectOption value="weight_repetitions">Peso y repeticiones</NativeSelectOption>
        <NativeSelectOption value="repetitions">Solo repeticiones</NativeSelectOption>
        <NativeSelectOption value="duration">Tiempo</NativeSelectOption>
      </NativeSelect></Field>
      {editing && <p className="text-sm text-muted-foreground">Las plantillas y rutinas ya guardadas no cambian.</p>}
      {error && <Notice kind="destructive">{error}</Notice>}
      {done && <Notice kind="success">{done}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button disabled={busy}>{editing ? 'Guardar cambios' : 'Crear ejercicio'}</Button>
        {editing && <Button type="button" variant="ghost" disabled={busy} onClick={() => open(null)}>Cancelar</Button>}
      </div>
    </Panel></form>
    <Panel>
      <h2 className="text-3xl">Ejercicios</h2>
      {exercises.length === 0 ? <p>Todavía no hay ejercicios. Crea el primero.</p>
        : <ul>{[...exercises].sort((a, b) => a.name.localeCompare(b.name, 'es')).map(item => <li key={item.id} className="flex items-center justify-between gap-4 border-t border-divider py-2.5">
          <div className="min-w-0 wrap-anywhere"><strong>{item.name}</strong><p className="text-sm text-muted-foreground">Se anota {measurementNames[item.measurementType]}</p></div>
          <Button type="button" variant="outline" disabled={busy} aria-label={`Editar ${item.name}`} onClick={() => open(item)}>Editar</Button>
        </li>)}</ul>}
    </Panel>
  </div>;
}

export function Templates({ templates, trainerId, exercises, onChanged, onSignedOut }: Shared & { templates: Template[]; trainerId: string }) {
  const [editing, setEditing] = useState<Template | null>(null);
  const [draft, setDraft] = useState<Draft>(blankDraft);
  const [done, setDone] = useState('');
  const { busy, error, run, clearError } = useTask('saveTemplate', onSignedOut);
  const open = (item: Template | null) => { setEditing(item); setDraft(item ? draftOf(item) : blankDraft); setDone(''); clearError(); };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setDone('');
    void run(async () => {
      const body = planBody(draft);
      try {
        if (editing) await api('PUT', `/training-templates/${encodeURIComponent(editing.id)}`, { ...body, expectedRevision: editing.revision });
        else await api('POST', '/training-templates', body);
      } catch (caught) {
        if (outdated(caught)) await onChanged();
        throw caught;
      }
      open(null);
      setDone(`Plantilla guardada: ${body.name}.`);
      await onChanged();
    });
  };
  return <div className="grid items-start gap-5 md:grid-cols-2">
    <form onSubmit={submit}><Panel>
      <h2 className="text-3xl">{editing ? 'Editar plantilla' : 'Nueva plantilla'}</h2>
      <p>{editing ? 'Las rutinas que ya diste con esta plantilla no cambian.' : 'Una plantilla sirve de base para la rutina de varios socios.'}</p>
      <PlanEditor draft={draft} exercises={exercises} onChange={setDraft} />
      {error && <Notice kind="destructive">{error}</Notice>}
      {done && <Notice kind="success">{done}</Notice>}
      <div className="flex flex-wrap gap-3">
        <Button disabled={busy}>{editing ? 'Guardar cambios' : 'Crear plantilla'}</Button>
        {editing && <Button type="button" variant="ghost" disabled={busy} onClick={() => open(null)}>Cancelar</Button>}
      </div>
    </Panel></form>
    <Panel>
      <h2 className="text-3xl">Plantillas</h2>
      {templates.length === 0 ? <p>Todavía no hay plantillas. Crea la primera.</p>
        : <ul className="grid gap-6">{templates.map(item => <li key={item.id} className="grid gap-4 border-t pt-4">
          <div className="flex items-center justify-between gap-4"><h3 className="min-w-0 text-2xl wrap-anywhere">{item.name}</h3>
            {item.creatorId === trainerId ? <Button type="button" variant="outline" disabled={busy} aria-label={`Editar ${item.name}`} onClick={() => open(item)}>Editar</Button>
              : <span className="text-right text-sm text-muted-foreground">De otra persona, solo para usar</span>}</div>
          <PlanDays days={item.days} />
        </li>)}</ul>}
    </Panel>
  </div>;
}
