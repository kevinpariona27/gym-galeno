import { useMemo, useState } from 'react';
import { Field } from '@/components/app';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { day, moment } from './dates.js';
import type { Workout } from './training-utils.js';
import { kilosFromGrams } from './weight.js';

type Session = Pick<Workout, 'id' | 'localDate' | 'startedAt'> & { grams: number[] };
type Series = { id: string; name: string; sessions: Session[] };

const kiloLabel = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 3 });
const formatWeight = (grams: number) => kiloLabel.format(kilosFromGrams(grams));
const datePosition = (date: string) => Date.parse(`${date}T00:00:00Z`);

function exerciseSeries(workouts: Workout[]) {
  const series = new Map<string, Series>();
  // Prefer the latest snapshot's name, even if a routine or exercise name has changed.
  const newest = [...workouts].sort((a, b) => Date.parse(b.startedAt) - Date.parse(a.startedAt) || b.id.localeCompare(a.id));
  for (const workout of newest) {
    const names = new Map(workout.exercises.map(exercise => [exercise.exerciseId, exercise.name]));
    const recorded = new Map<string, number[]>();
    for (const set of workout.sets) {
      if (set.type !== 'weight_repetitions' || set.weightGrams === undefined) continue;
      const grams = recorded.get(set.exerciseId) ?? [];
      grams.push(set.weightGrams);
      recorded.set(set.exerciseId, grams);
    }
    for (const [id, grams] of recorded) {
      const name = names.get(id);
      if (!name) continue;
      const exercise = series.get(id) ?? { id, name, sessions: [] };
      exercise.sessions.push({ id: workout.id, localDate: workout.localDate, startedAt: workout.startedAt, grams });
      series.set(id, exercise);
    }
  }
  for (const exercise of series.values()) exercise.sessions.reverse();
  return [...series.values()];
}

function WeightChart({ sessions }: { sessions: Session[] }) {
  const dates = new Map<string, Set<number>>();
  let heaviest = 0;
  for (const session of sessions) {
    const weights = dates.get(session.localDate) ?? new Set<number>();
    for (const grams of session.grams) {
      weights.add(grams);
      heaviest = Math.max(heaviest, grams);
    }
    dates.set(session.localDate, weights);
  }
  const days = [...dates.keys()].sort();
  const firstDay = days[0], lastDay = days[days.length - 1];
  const start = datePosition(firstDay), span = datePosition(lastDay) - start;
  const order = 10 ** Math.floor(Math.log10(Math.max(1, heaviest / 4)));
  const step = Math.ceil(heaviest / (4 * order)) * order || 250;
  const ceiling = step * 4;

  return <div role="img" aria-label="Peso por fecha" className="rounded-md border border-divider bg-background p-4">
    <p className="mb-3 text-sm font-medium">Peso (kg)</p>
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
      <div className="flex h-44 flex-col justify-between text-right text-sm leading-none tabular-nums text-muted-foreground">
        {[4, 3, 2, 1, 0].map(level => <span key={level}>{formatWeight(level * step)}</span>)}
      </div>
      <div className="relative h-44">
        <div className="absolute inset-y-[7px] inset-x-1 flex flex-col justify-between">
          {[4, 3, 2, 1, 0].map(level => <div key={level} className={`border-t ${level === 0 ? 'border-foreground' : 'border-divider'}`} />)}
        </div>
        <div className="absolute inset-y-[7px] inset-x-1">
          {days.map(date => [...dates.get(date)!].map(grams => <span key={`${date}-${grams}`}
            className="absolute size-2.5 -translate-x-1/2 translate-y-1/2 rounded-full bg-brand ring-1 ring-background"
            title={`${day(date)} · ${formatWeight(grams)} kg`}
            style={{ left: `${span ? (datePosition(date) - start) / span * 100 : 50}%`, bottom: `${grams / ceiling * 100}%` }} />))}
        </div>
      </div>
      <div className="col-start-2 mt-2 flex flex-wrap justify-between gap-x-2 text-sm text-muted-foreground">
        <span className={span ? '' : 'mx-auto'}>{day(firstDay)}</span>
        {span > 0 && <span>{day(lastDay)}</span>}
      </div>
    </div>
  </div>;
}

export function WorkoutProgress({ workouts, partial }: { workouts: Workout[]; partial: boolean }) {
  const [selected, setSelected] = useState('');
  const series = useMemo(() => exerciseSeries(workouts), [workouts]);
  const exercise = series.find(option => option.id === selected) ?? series[0];
  return <section className="grid gap-4 border-y border-divider py-5" aria-labelledby="progress-title">
    <h3 id="progress-title" className="text-2xl">Progreso de peso</h3>
    {partial && <p className="text-sm text-muted-foreground">Usa «Ver más» para incluir entrenamientos anteriores de estas fechas.</p>}
    {exercise ? <>
      <Field label="Ejercicio" className="min-w-0 sm:max-w-sm">
        <NativeSelect value={exercise.id} onChange={event => setSelected(event.target.value)}>
          {series.map(option => <NativeSelectOption key={option.id} value={option.id}>{option.name}</NativeSelectOption>)}
        </NativeSelect>
      </Field>
      <WeightChart sessions={exercise.sessions} />
      <p className="text-sm text-muted-foreground">Cada punto muestra un peso registrado ese día.</p>
      <details>
        <summary className="w-fit cursor-pointer py-2 font-medium underline underline-offset-4">Ver pesos por entrenamiento</summary>
        <table className="mt-2 w-full table-fixed text-left text-sm">
          <thead><tr><th scope="col" className="w-1/2 py-2 pr-3">Inicio en Lima</th><th scope="col" className="py-2">Pesos por serie</th></tr></thead>
          <tbody>{exercise.sessions.map(session => <tr key={session.id} className="border-t border-divider align-top">
            <td className="py-2 pr-3"><time dateTime={session.startedAt}>{moment(session.startedAt)}</time></td>
            <td className="wrap-break-word py-2 tabular-nums">{session.grams.map(grams => `${formatWeight(grams)} kg`).join(', ')}</td>
          </tr>)}</tbody>
        </table>
      </details>
    </> : <p>{partial ? 'Todavía no hay pesos en los entrenamientos que cargaste.' : 'No registraste pesos en estas fechas.'}</p>}
  </section>;
}
