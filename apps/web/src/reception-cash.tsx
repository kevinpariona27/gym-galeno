import { useState, type FormEvent } from 'react';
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
  return <form onSubmit={submit}>
    <h3>Abrir la caja de hoy</h3>
    <p>Solo se puede cobrar con la caja de hoy abierta.</p>
    <label>Efectivo en caja ahora, en soles<input inputMode="decimal" autoComplete="off" required value={float} onChange={e => setFloat(e.target.value)} /></label>
    {problem && <p className="rx-problem">{amountProblem}</p>}
    {error && <p className="alert" role="alert">{error}</p>}
    {opened && <p className="notice" role="status">Caja abierta. Ya puedes cobrar.</p>}
    <button className="secondary" disabled={busy || problem}>Abrir caja</button>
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
  return <form onSubmit={submit}>
    <h3>Cerrar la caja</h3>
    <label>Día<input type="date" required max={limaDate()} value={date} onChange={e => { setDate(e.target.value); switchTo(false); }} /></label>
    {justifying ? <>
      <p role="status">Para un conteo guardado que difiere en más de S/ 10. Explica la diferencia para terminar de cerrar.</p>
      <label>Motivo de la diferencia<input required pattern=".*\S.*" maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
    </> : <>
      <p>Cuenta todo el efectivo, incluido el monto con que abriste. Después no se puede cambiar.</p>
      <label>Efectivo contado, en soles<input inputMode="decimal" autoComplete="off" required value={count} onChange={e => setCount(e.target.value)} /></label>
    </>}
    {problem && <p className="rx-problem">{amountProblem}</p>}
    {error && <p className="alert" role="alert">{error}</p>}
    <button className="secondary" disabled={busy || problem}>{justifying ? 'Guardar motivo y cerrar' : 'Cerrar caja'}</button>
    <button type="button" className="text-button" disabled={busy} onClick={() => switchTo(!justifying)}>
      {justifying ? 'Volver al conteo' : 'Explicar un conteo guardado'}</button>
    {closed && <div className="rx-closing" role="status">
      <p className="notice">Caja cerrada.</p>
      <dl className="rx-closed">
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
  return <details className="rx-cash">
    <summary>Caja del día: abrir o cerrar</summary>
    <div className="rx-columns">
      <OpenCash key={counts} onSignedOut={onSignedOut} />
      <CloseCash onCounted={() => setCounts(counts + 1)} onSignedOut={onSignedOut} />
    </div>
  </details>;
}
