import { useState, type FormEvent } from 'react';
import { Field, Fold, Notice } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, useTask } from './api.js';
import { limaDate, parseSoles } from './reception-utils.js';
import { money } from './staff-dashboard-utils.js';

type Closed = { countedCentimos: number; expectedCentimos: number; differenceCentimos: number; yapeCentimos: number; plinCentimos: number };
const amountProblem = 'Escribe un monto en soles, como 50 o 120.50.';

function OpenCash({ onSignedOut }: { onSignedOut: () => void }) {
  const [float, setFloat] = useState('');
  const [opened, setOpened] = useState(false);
  const { busy, error, run } = useTask('openCash', onSignedOut);
  const centimos = parseSoles(float);
  const problem = float !== '' && centimos === null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (centimos === null) return;
    setOpened(false);
    void run(async () => {
      await api('POST', '/cash-sessions', { openingFloatCentimos: centimos });
      setOpened(true);
      setFloat('');
    });
  };
  return <form onSubmit={submit} className="grid content-start gap-5">
    <h3 className="text-2xl">Abrir la caja de hoy</h3>
    <p>Solo se puede cobrar con la caja de hoy abierta.</p>
    <Field label="Efectivo en caja ahora, en soles"><Input inputMode="decimal" autoComplete="off" required value={float} onChange={e => setFloat(e.target.value)} /></Field>
    {problem && <p className="text-destructive">{amountProblem}</p>}
    {error && <Notice kind="destructive">{error}</Notice>}
    {opened && <Notice kind="success">Caja abierta. Ya puedes cobrar.</Notice>}
    <Button variant="outline" className="justify-self-start" disabled={busy || problem}>Abrir caja</Button>
  </form>;
}

function CloseCash({ onCounted, onSignedOut }: { onCounted: () => void; onSignedOut: () => void }) {
  const [date, setDate] = useState(() => limaDate());
  const [count, setCount] = useState('');
  const [reason, setReason] = useState('');
  const [justifying, setJustifying] = useState(false);
  const [closed, setClosed] = useState<Closed | null>(null);
  const { busy, error, run } = useTask('closeCash', onSignedOut);
  const centimos = parseSoles(count);
  const problem = !justifying && count !== '' && centimos === null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!justifying && centimos === null) return;
    setClosed(null);
    void run(async () => {
      const answer = await api<Closed | { status: string }>('POST', `/cash-sessions/${date}/close`,
        justifying ? { justification: reason.trim() } : { countedCentimos: centimos });
      onCounted();
      if ('status' in answer) { setJustifying(true); return; }
      setClosed(answer);
      setJustifying(false);
      setCount('');
      setReason('');
    });
  };
  const switchTo = (next: boolean) => { setJustifying(next); setClosed(null); };
  return <form onSubmit={submit} className="grid content-start gap-5">
    <h3 className="text-2xl">Cerrar la caja</h3>
    <Field label="Día"><Input type="date" required max={limaDate()} value={date} onChange={e => { setDate(e.target.value); switchTo(false); }} /></Field>
    {justifying ? <>
      <p role="status">Para un conteo guardado que difiere en más de S/ 10. Explica la diferencia para terminar de cerrar.</p>
      <Field label="Motivo de la diferencia"><Input required pattern=".*\S.*" maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></Field>
    </> : <>
      <p>Cuenta todo el efectivo, incluido el monto con que abriste. Después no se puede cambiar.</p>
      <Field label="Efectivo contado, en soles"><Input inputMode="decimal" autoComplete="off" required value={count} onChange={e => setCount(e.target.value)} /></Field>
    </>}
    {problem && <p className="text-destructive">{amountProblem}</p>}
    {error && <Notice kind="destructive">{error}</Notice>}
    <div className="flex flex-wrap gap-3">
      <Button variant="outline" disabled={busy || problem}>{justifying ? 'Guardar motivo y cerrar' : 'Cerrar caja'}</Button>
      <Button type="button" variant="ghost" disabled={busy} onClick={() => switchTo(!justifying)}>
      {justifying ? 'Volver al conteo' : 'Explicar un conteo guardado'}</Button>
    </div>
    {closed && <div className="grid gap-4" role="status">
      <Notice kind="success">Caja cerrada.</Notice>
      <dl className="[&_dd]:font-semibold [&_dd]:tabular-nums [&>div]:flex [&>div]:justify-between [&>div]:border-b [&>div]:border-divider [&>div]:py-2">
        <div><dt>Contado</dt><dd>{money(closed.countedCentimos)}</dd></div>
        <div><dt>Esperado</dt><dd>{money(closed.expectedCentimos)}</dd></div>
        <div><dt>Diferencia</dt><dd>{money(closed.differenceCentimos)}</dd></div>
        <div><dt>Yape</dt><dd>{money(closed.yapeCentimos)}</dd></div>
        <div><dt>Plin</dt><dd>{money(closed.plinCentimos)}</dd></div>
      </dl>
    </div>}
  </form>;
}

export default function ReceptionCash({ onSignedOut }: { onSignedOut: () => void }) {
  // Counting ends the day's charges, so the message that cash is open must go.
  const [counts, setCounts] = useState(0);
  return <Fold title="Caja del día: abrir o cerrar">
      <OpenCash key={counts} onSignedOut={onSignedOut} />
      <CloseCash onCounted={() => setCounts(counts + 1)} onSignedOut={onSignedOut} />
  </Fold>;
}
