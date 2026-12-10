import { useRef, useState, type FormEvent } from 'react';
import { Field, Fold, Notice, SolesInput } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api, useTask } from './api.js';
import { limaDate, parseSoles } from './reception-utils.js';
import { money } from './staff-dashboard-utils.js';

type Closed = { countedCentimos: number; expectedCentimos: number; differenceCentimos: number; yapeCentimos: number; plinCentimos: number };
type CloseRequest = { date: string; body: { countedCentimos: number } | { justification: string } };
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
    <Field label="Efectivo en caja ahora, en soles">
      <SolesInput autoComplete="off" required value={float} onChange={e => setFloat(e.target.value)} />
    </Field>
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
  const [confirmation, setConfirmation] = useState<CloseRequest | null>(null);
  const inFlight = useRef(false);
  const submitButton = useRef<HTMLButtonElement>(null);
  const dateInput = useRef<HTMLInputElement>(null);
  const { busy, error, run } = useTask('closeCash', onSignedOut);
  const centimos = parseSoles(count);
  const problem = !justifying && count !== '' && centimos === null;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (busy || inFlight.current || confirmation) return;
    const justification = reason.trim();
    const body = justifying ? (justification ? { justification } : null)
      : (centimos === null ? null : { countedCentimos: centimos });
    if (body) setConfirmation({ date, body });
  };
  const confirm = async () => {
    if (!confirmation || inFlight.current) return;
    setConfirmation(null);
    // The portaled dialog is outside the staff screen's disabled fieldset.
    if (submitButton.current?.matches(':disabled') !== false) return;
    inFlight.current = true;
    setClosed(null);
    try {
      await run(async () => {
        const answer = await api<Closed | { status: string }>('POST', `/cash-sessions/${confirmation.date}/close`, confirmation.body);
        onCounted();
        if ('status' in answer) { setJustifying(true); return; }
        setClosed(answer);
        setJustifying(false);
        setCount('');
        setReason('');
      });
    } finally { inFlight.current = false; }
  };
  const switchTo = (next: boolean) => { setJustifying(next); setClosed(null); };
  return <><form onSubmit={submit} className="grid content-start gap-5">
    <h3 className="text-2xl">Cerrar la caja</h3>
    <Field label="Día"><Input ref={dateInput} type="date" required max={limaDate()} readOnly={busy} value={date} onChange={e => { setDate(e.target.value); switchTo(false); }} /></Field>
    {justifying ? <>
      <p role="status">Para un conteo guardado que difiere en más de S/ 10. Explica la diferencia para terminar de cerrar.</p>
      <Field label="Motivo de la diferencia"><Input required pattern=".*\S.*" maxLength={500} readOnly={busy} value={reason} onChange={e => setReason(e.target.value)} /></Field>
    </> : <>
      <p>Cuenta todo el efectivo, incluido el monto con que abriste. Después no se puede cambiar.</p>
      <Field label="Efectivo contado, en soles">
        <SolesInput autoComplete="off" required value={count} onChange={e => setCount(e.target.value)} readOnly={busy} />
      </Field>
    </>}
    {problem && <p className="text-destructive">{amountProblem}</p>}
    {error && <Notice kind="destructive">{error}</Notice>}
    <div className="flex flex-wrap gap-3">
      <Button ref={submitButton} variant="outline" disabled={busy || problem} aria-haspopup="dialog">{justifying ? 'Guardar motivo y cerrar' : 'Cerrar caja'}</Button>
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
  </form>
  <Dialog open={confirmation !== null} onOpenChange={open => { if (!open) setConfirmation(null); }}>
    <DialogContent className="staff-dialog" showCloseButton={false} onCloseAutoFocus={event => {
      event.preventDefault();
      const trigger = submitButton.current;
      if (trigger && !trigger.matches(':disabled')) trigger.focus();
      else dateInput.current?.focus();
    }}>
      {confirmation && <>
        <DialogHeader>
          <DialogTitle className="pr-0">{'justification' in confirmation.body ? 'Confirmar motivo y cierre' : 'Confirmar conteo de caja'}</DialogTitle>
          <DialogDescription>
            {'justification' in confirmation.body
              ? `Se guardará el motivo y se cerrará la caja del ${confirmation.date.split('-').reverse().join('/')}.`
              : `Registrarás ${money(confirmation.body.countedCentimos)} como efectivo contado para el ${confirmation.date.split('-').reverse().join('/')}. No podrás cambiar el conteo.`}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-col sm:flex-row">
          <DialogClose asChild><Button type="button" variant="outline">Cancelar</Button></DialogClose>
          <Button type="button" onClick={() => void confirm()}>
            {'justification' in confirmation.body ? 'Confirmar cierre' : 'Confirmar conteo'}
          </Button>
        </DialogFooter>
      </>}
    </DialogContent>
  </Dialog></>;
}

export default function ReceptionCash({ onSignedOut }: { onSignedOut: () => void }) {
  // Counting ends the day's charges, so the message that cash is open must go.
  const [counts, setCounts] = useState(0);
  return <Fold title="Caja del día: abrir o cerrar">
      <OpenCash key={counts} onSignedOut={onSignedOut} />
      <CloseCash onCounted={() => setCounts(counts + 1)} onSignedOut={onSignedOut} />
  </Fold>;
}
