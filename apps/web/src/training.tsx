import { Field, Notice } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { measurementNames, validSets, type ExerciseCopy, type PlanDay, type SetEntry } from './training-utils.js';
import { gramsFromKilos, kilosFromGrams } from './weight.js';

/** Pieces that the member app and the trainer screen share. */

export function PlanDays({ days }: { days: PlanDay[] }) {
  return <div className="grid gap-x-8 gap-y-6 sm:grid-cols-2">{days.map(item => <div key={item.day} className="border-t border-divider pt-3">
    <strong>Día {item.day}</strong>
    {item.exercises.length ? <ul className="mt-1 grid gap-1">{item.exercises.map(ex =>
      <li key={ex.exerciseId} className="wrap-anywhere">{ex.name} <span className="text-sm text-muted-foreground">({measurementNames[ex.measurementType]})</span></li>)}</ul> : <p>Sin ejercicios.</p>}
  </div>)}</div>;
}

const firstSet = (ex: ExerciseCopy): SetEntry => ({ exerciseId: ex.exerciseId, type: ex.measurementType,
  ...(ex.measurementType === 'duration' ? { durationSeconds: 1 } : ex.measurementType === 'repetitions' ? { repetitions: 1 } : { weightGrams: 0, repetitions: 1 }) });
const shown = (value: number | undefined) => value === undefined || Number.isNaN(value) ? '' : value;

/** `locked` stops typing; `disabled` also stops adding and removing sets. */
export function SetsEditor({ exercises, sets, disabled, locked, onChange }: {
  exercises: ExerciseCopy[]; sets: SetEntry[]; disabled: boolean; locked: boolean; onChange: (sets: SetEntry[]) => void;
}) {
  const update = (index: number, field: 'weightGrams' | 'repetitions' | 'durationSeconds', value: string) =>
    onChange(sets.map((set, i) => i === index ? { ...set, [field]: field === 'weightGrams' ? gramsFromKilos(value) : value === '' ? NaN : Number(value) } : set));
  return <>
    {!exercises.length && <p>Este entrenamiento no tiene ejercicios.</p>}
    {exercises.map(ex => <div key={ex.exerciseId} className="grid gap-4 border-t pt-5">
      <div className="flex items-center justify-between gap-4">
        <h3 className="min-w-0 text-2xl wrap-anywhere">{ex.name}</h3>
        <Button type="button" variant="outline" aria-label={`Agregar serie a ${ex.name}`} disabled={disabled} onClick={() => onChange([...sets, firstSet(ex)])}>Agregar serie</Button>
      </div>
      {sets.map((set, index) => {
        if (set.exerciseId !== ex.exerciseId) return null;
        const number = sets.slice(0, index + 1).filter(item => item.exerciseId === ex.exerciseId).length;
        return <div key={index} role="group" aria-label={`Serie ${number} de ${ex.name}`} className="border-t border-divider pt-3">
        <div className="flex items-center justify-between">
          <strong>Serie {number}</strong>
          <Button type="button" variant="link" className="px-0 underline" aria-label={`Quitar serie ${number} de ${ex.name}`} disabled={disabled} onClick={() => onChange(sets.filter((_, i) => i !== index))}>Quitar</Button>
        </div>
        <div className="grid grid-cols-2 gap-4">
          {set.type === 'weight_repetitions' && <Field label="Peso (kg)"><Input type="number" min="0" max="10000" step="any" inputMode="decimal" disabled={locked}
            value={shown(set.weightGrams === undefined ? undefined : kilosFromGrams(set.weightGrams))} onChange={e => update(index, 'weightGrams', e.target.value)} /></Field>}
          {set.type !== 'duration' ? <Field label="Repeticiones"><Input type="number" min="1" max="100000" step="1" disabled={locked} value={shown(set.repetitions)} onChange={e => update(index, 'repetitions', e.target.value)} /></Field>
            : <Field label="Segundos"><Input type="number" min="1" max="86400" step="1" disabled={locked} value={shown(set.durationSeconds)} onChange={e => update(index, 'durationSeconds', e.target.value)} /></Field>}
        </div>
      </div>;
      })}
    </div>)}
    {!validSets(sets) && <Notice kind="destructive">Revisa las series: el peso va en kilos, como 2.5, con hasta 3 decimales. Las repeticiones y los segundos son números enteros desde 1.</Notice>}
  </>;
}
