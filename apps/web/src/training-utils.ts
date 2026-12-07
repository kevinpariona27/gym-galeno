export type Measurement = 'weight_repetitions' | 'repetitions' | 'duration';
/** An exercise as copied into a template, routine or workout. */
export type ExerciseCopy = { exerciseId: string; name: string; measurementType: Measurement };
export type PlanDay = { day: number; exercises: ExerciseCopy[] };
export type SetEntry = { exerciseId: string; type: Measurement; weightGrams?: number; repetitions?: number; durationSeconds?: number };
export type Workout = { id: string; day: number; localDate: string; startedAt: string; status: string; revision: number; exercises: ExerciseCopy[]; sets: SetEntry[]; notes: string | null };
export type History = { workouts: Workout[]; nextCursor: string | null };

export const measurementNames: Record<Measurement, string> = { weight_repetitions: 'peso y repeticiones', repetitions: 'repeticiones', duration: 'tiempo' };
export const statusNames: Record<string, string> = { running: 'En curso', completed: 'Terminado', timed_out: 'Cerrado por tiempo', cancelled: 'Cancelado' };

/** A plan being written: exercise ids for each day, in order. */
export type Draft = { name: string; days: string[][] };
export const blankDraft: Draft = { name: '', days: [[]] };
export const draftOf = (plan: { name: string; days: PlanDay[] }): Draft =>
  ({ name: plan.name, days: plan.days.map(item => item.exercises.map(exercise => exercise.exerciseId)) });
export const planBody = (draft: Draft) =>
  ({ name: draft.name.trim(), days: draft.days.map((exerciseIds, index) => ({ day: index + 1, exerciseIds })) });

/** Moves one item a step up (-1) or down (1). At the ends it returns the list as it was. */
export function moveItem<T>(list: T[], index: number, step: -1 | 1): T[] {
  const target = index + step;
  if (target < 0 || target >= list.length) return list;
  const next = [...list];
  [next[index], next[target]] = [next[target], next[index]];
  return next;
}

const whole = (value: number | undefined, min: number, max: number) => Number.isInteger(value) && value! >= min && value! <= max;
export const validSets = (sets: SetEntry[]) => sets.length <= 1000 && sets.every(set =>
  (set.type !== 'weight_repetitions' || whole(set.weightGrams, 0, 10000000))
  && (set.type === 'duration' ? whole(set.durationSeconds, 1, 86400) : whole(set.repetitions, 1, 100000)));
