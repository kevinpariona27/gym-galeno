import { useEffect, useState, type FormEvent } from 'react';
import { Field, Notice } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { api, useTask } from './api.js';
import { day, moment } from './dates.js';
import { methodNames, planNames, type Attempt, type Method, type Period, type PlanCode } from './reception-utils.js';
import { money } from './staff-dashboard-utils.js';

type Payment = {
  id: string; method: Method; amountCentimos: number; reference: string | null; recordedBy: string; recordedAt: string;
  reversal: { reversedBy: string; reversedAt: string; reason: string } | null;
};
type Shared = { period: Period & { plan: PlanCode }; busy: boolean; attempt: Attempt };

function Reason({ busy, confirm, onConfirm, onClose }: { busy: boolean; confirm: string; onConfirm: (reason: string) => void; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const submit = (event: FormEvent) => { event.preventDefault(); if (reason.trim()) onConfirm(reason.trim()); };
  return <form onSubmit={submit} className="grid gap-4">
    <Field label="Motivo"><Textarea autoFocus required maxLength={500} rows={2} value={reason} onChange={e => setReason(e.target.value)} /></Field>
    <div className="flex flex-wrap gap-2"><Button variant="destructive" disabled={busy || !reason.trim()}>{confirm}</Button>
      <Button type="button" variant="outline" disabled={busy} onClick={onClose}>Volver</Button></div>
  </form>;
}

function CancelPlan({ period, busy, attempt, onClose }: Shared & { onClose: () => void }) {
  const cancel = (reason: string) => void attempt('cancelPlan', async () => {
    const answer = await api<{ hasScheduledMemberships: boolean }>('POST', `/memberships/${encodeURIComponent(period.id)}/cancellation`, { reason });
    return `Plan cancelado: ${planNames[period.plan]}, desde el ${day(period.startDate)}.${answer.hasScheduledMemberships
      ? ' El socio todavía tiene otro plan programado. Si tampoco va, cancélalo aparte.' : ''}`;
  });
  return <div className="mt-4 grid gap-4">
    <p>El plan deja de servir ahora mismo y no se puede reactivar.{period.balanceCentimos > 0 && ` Se anula la deuda de ${money(period.balanceCentimos)}.`} Lo que ya pagó queda registrado y no se devuelve.</p>
    <Reason busy={busy} confirm="Cancelar este plan" onConfirm={cancel} onClose={onClose} />
  </div>;
}

function Payments({ period, busy, attempt, onSignedOut }: Shared & { onSignedOut: () => void }) {
  const [payments, setPayments] = useState<Payment[] | null>(null);
  const [names, setNames] = useState(new Map<string, string>());
  const [openId, setOpenId] = useState('');
  const loading = useTask('load', onSignedOut);
  const load = () => loading.run(async () => {
    const [list, people] = await Promise.all([
      api<{ payments: Payment[] }>('GET', `/memberships/${encodeURIComponent(period.id)}/payments`),
      api<{ staff: { id: string; name: string }[] }>('GET', '/staff')
    ]);
    setNames(new Map(people.staff.map(person => [person.id, person.name])));
    setPayments(list.payments);
  });
  useEffect(() => { void load(); }, []);
  const by = (id: string) => names.get(id) ?? 'una cuenta desconocida';
  const reverse = (payment: Payment, reason: string) => void attempt('reversePayment', async () => {
    await api('POST', `/payments/${encodeURIComponent(payment.id)}/reversal`, { justification: reason });
    return `Cobro anulado: ${money(payment.amountCentimos)}, ${methodNames[payment.method]}.`;
  });
  if (loading.error) return <Notice kind="destructive" className="mt-4" action={<Button type="button" variant="outline" onClick={() => void load()}>Cargar otra vez</Button>}>{loading.error}</Notice>;
  if (!payments) return <p role="status" className="mt-4">Cargando cobros…</p>;
  if (payments.length === 0) return <p className="mt-4">Este plan no tiene cobros.</p>;
  return <ul className="mt-4 grid gap-4">{payments.map(payment => <li key={payment.id} className="grid gap-3 rounded-md bg-sand p-4 wrap-anywhere">
    <div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-[1_1_14rem]">
      <strong className={payment.reversal ? 'line-through' : undefined}>{money(payment.amountCentimos)}</strong> {methodNames[payment.method]}{payment.reference && `, operación ${payment.reference}`}
      <p className="text-muted-foreground">{moment(payment.recordedAt)}, por {by(payment.recordedBy)}</p>
      {payment.reversal && <p>Anulado el {moment(payment.reversal.reversedAt)}, por {by(payment.reversal.reversedBy)}. Motivo: {payment.reversal.reason}</p>}
    </div>
      {!payment.reversal && openId !== payment.id && <Button type="button" variant="outline" disabled={busy}
        aria-label={`Anular cobro de ${money(payment.amountCentimos)} del ${moment(payment.recordedAt)}`} onClick={() => setOpenId(payment.id)}>Anular cobro</Button>}
    </div>
    {openId === payment.id && <>
      <p>Hazlo solo si el cobro se registró mal. {period.status === 'cancelled' ? 'El plan está cancelado, así que el socio no queda debiendo.'
        : `El socio vuelve a deber ${money(payment.amountCentimos)}; si ya pasó la fecha límite, no podrá entrar.`} El monto se descuenta {payment.method === 'cash' ? 'del efectivo' : `del total de ${methodNames[payment.method]}`} de la caja abierta o de la próxima que se abra.</p>
      <Reason busy={busy} confirm={`Anular ${money(payment.amountCentimos)}`} onConfirm={reason => reverse(payment, reason)} onClose={() => setOpenId('')} />
    </>}
  </li>)}</ul>;
}

/** What only the administrator can do with one plan of a member. */
export function PlanAdmin({ onSignedOut, ...shared }: Shared & { onSignedOut: () => void }) {
  const { period, busy } = shared;
  const [open, setOpen] = useState<'' | 'payments' | 'cancel'>('');
  const name = `${planNames[period.plan]} desde el ${day(period.startDate)}`;
  // A finished plan without debt has nothing left to cancel.
  const cancellable = period.status !== 'cancelled' && (period.status !== 'expired' || period.balanceCentimos > 0);
  return <div className="mt-3">
    <div className="flex flex-wrap gap-2">
      <Button type="button" variant="outline" size="sm" aria-expanded={open === 'payments'} aria-label={`${open === 'payments' ? 'Ocultar' : 'Ver'} cobros de ${name}`}
        onClick={() => setOpen(open === 'payments' ? '' : 'payments')}>{open === 'payments' ? 'Ocultar cobros' : 'Ver cobros'}</Button>
      {cancellable && open !== 'cancel' && <Button type="button" variant="outline" size="sm" disabled={busy} aria-label={`Cancelar plan ${name}`}
        onClick={() => setOpen('cancel')}>Cancelar plan</Button>}
    </div>
    {open === 'payments' && <Payments onSignedOut={onSignedOut} {...shared} />}
    {open === 'cancel' && <CancelPlan {...shared} onClose={() => setOpen('')} />}
  </div>;
}
