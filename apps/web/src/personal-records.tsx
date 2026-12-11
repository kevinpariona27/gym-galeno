import { useEffect, useEffectEvent, useState } from 'react';
import { Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { day } from './dates.js';
import { formatWeight } from './weight.js';

type PersonalRecord = {
  exerciseId: string;
  exerciseName: string;
  weightGrams: number;
  localDate: string;
};
type LoadState = { kind: 'loading' | 'error' } | { kind: 'ready'; records: PersonalRecord[] };

export function PersonalRecords({ onSignedOut }: { onSignedOut: () => void }) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const signedOut = useEffectEvent(onSignedOut);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/v1/me/workouts/records', {
          credentials: 'same-origin', cache: 'no-store', signal: controller.signal
        });
        if (controller.signal.aborted) return;
        if (response.status === 401) { signedOut(); return; }
        if (!response.ok) throw new Error('Records request failed.');
        const { records } = await response.json() as { records: PersonalRecord[] };
        if (!controller.signal.aborted) setState({ kind: 'ready', records });
      } catch {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      }
    }
    void load();
    return () => controller.abort();
  }, [attempt]);

  return <Panel role="region" aria-labelledby="personal-records-title">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 id="personal-records-title" className="text-3xl">Récords personales</h2>
        <p className="mt-1 text-sm text-muted-foreground">Tu mayor peso por ejercicio en todo tu historial.</p>
      </div>
      <Button type="button" variant="outline" aria-disabled={state.kind === 'loading'} onClick={() => {
        if (state.kind === 'loading') return;
        setState({ kind: 'loading' });
        setAttempt(n => n + 1);
      }}>Actualizar récords</Button>
    </div>
    {state.kind === 'loading' && <p role="status">Cargando récords…</p>}
    {state.kind === 'error' && <p role="status">No se pudieron cargar tus récords. Vuelve a intentarlo.</p>}
    {state.kind === 'ready' && (state.records.length === 0
      ? <p role="status">Guarda una serie con peso para ver tu primer récord.</p>
      : <ul className="divide-y divide-divider border-y border-divider">
        {state.records.map(record => <li key={record.exerciseId} className="flex items-start justify-between gap-4 py-3">
          <span className="min-w-0 font-medium wrap-anywhere">{record.exerciseName}</span>
          <div className="shrink-0 text-right">
            <p className="leading-none font-display text-2xl font-semibold tabular-nums">{formatWeight(record.weightGrams)} kg</p>
            <time dateTime={record.localDate} className="mt-1 block text-sm text-muted-foreground">{day(record.localDate)}</time>
          </div>
        </li>)}
      </ul>)}
  </Panel>;
}
