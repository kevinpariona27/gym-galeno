import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Field, Notice, Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, failureOf } from './api.js';
import { ExpiringPlans } from './expiring-plans.js';
import { day, moment } from './dates.js';
import { methodNames, planNames, type Method, type Period, type PlanCode } from './reception-utils.js';
import { money } from './staff-dashboard-utils.js';
import type { PlanDay } from './training-utils.js';

type Member = { id: string; name: string; dni: string };
type Membership = Period & {
  memberId: string; plan: PlanCode; totalCentimos: number; paidCentimos: number; paymentDeadline: string;
};
type Balance = { memberId: string; outstandingCentimos: number; overdueCentimos: number; memberships: Membership[] };
type Payment = {
  id: string; method: Method; amountCentimos: number; reference: string | null;
  recordedAt: string; recordedBy: string;
  reversal: { reversedAt: string; reversedBy: string; reason: string } | null;
};
type Routine = { name: string; days: PlanDay[] };
type Read<T> = { kind: 'loading' | 'missing' | 'error' } | { kind: 'ready'; data: T };
const planStatus = { active: 'Activo', scheduled: 'Programado', expired: 'Vencido', cancelled: 'Cancelado' };

function useRead<T>(path: string, onAccessFailure: (status: number) => void) {
  const [state, setState] = useState<Read<T>>({ kind: 'loading' });
  useEffect(() => {
    let current = true;
    void api<T>('GET', path).then(data => {
      if (current) setState({ kind: 'ready', data });
    }, error => {
      if (!current) return;
      const status = failureOf(error)?.status;
      if (status === 401 || status === 403) onAccessFailure(status);
      else setState({ kind: status === 404 ? 'missing' : 'error' });
    });
    return () => { current = false; };
  }, [path, onAccessFailure]);
  return state;
}

function Payments({ membership, onAccessFailure }: { membership: Membership; onAccessFailure: (status: number) => void }) {
  const result = useRead<{ payments: Payment[] }>(`/memberships/${encodeURIComponent(membership.id)}/payments`, onAccessFailure);
  if (result.kind === 'loading') return <p role="status">Cargando pagos…</p>;
  if (result.kind === 'missing') return <Notice kind="destructive">No se encontró la membresía.</Notice>;
  if (result.kind !== 'ready') return <Notice kind="destructive">No se pudieron cargar los pagos.</Notice>;
  if (!result.data.payments.length) return <p>Esta membresía no tiene pagos.</p>;
  return <ul className="grid gap-2">{result.data.payments.map(payment => <li key={payment.id} className="wrap-anywhere">
    <p>{money(payment.amountCentimos)} · {methodNames[payment.method]}{payment.reference && ` · operación ${payment.reference}`}</p>
    <p>{moment(payment.recordedAt)} · Registrado por: {payment.recordedBy}</p>
    {payment.reversal && <p>Anulado el {moment(payment.reversal.reversedAt)} por {payment.reversal.reversedBy}. Motivo: {payment.reversal.reason}</p>}
  </li>)}</ul>;
}

function Details({ member, onAccessFailure }: { member: Member; onAccessFailure: (status: number) => void }) {
  const root = `/members/${encodeURIComponent(member.id)}`;
  const balance = useRead<Balance>(`${root}/balance`, onAccessFailure);
  const routine = useRead<Routine>(`${root}/routine`, onAccessFailure);
  const [selected, setSelected] = useState<string | null>(null);
  if (balance.kind === 'loading') return <p role="status">Cargando ficha…</p>;
  if (balance.kind === 'missing') return <Notice kind="destructive">No se encontró al socio.</Notice>;
  if (balance.kind !== 'ready' || balance.data.memberId !== member.id) {
    return <Notice kind="destructive">No se pudo cargar la ficha.</Notice>;
  }
  const data = balance.data;
  const memberships = data.memberships.filter(item => item.memberId === member.id);
  return <div className="grid gap-4">
    <h3>{member.name} · DNI {member.dni}</h3>
    <section className="grid gap-2" aria-label="Planes y saldo">
      <h4>Planes y saldo</h4>
      <p>Saldo pendiente: {money(data.outstandingCentimos)} · Vencido: {money(data.overdueCentimos)}</p>
      {!memberships.length && <p>Este socio no tiene membresías.</p>}
      <ul className="grid gap-3">{memberships.map(item => <li key={item.id} className="grid gap-2 rounded-md border p-3">
        <strong>{planNames[item.plan]} · {planStatus[item.status]}</strong>
        <p>{day(item.startDate)} a {day(item.endDateExclusive)} (fin exclusivo)</p>
        <p>Total: {money(item.totalCentimos)} · Pagado: {money(item.paidCentimos)} · Saldo: {money(item.balanceCentimos)}</p>
        <p>Fecha límite de pago: {day(item.paymentDeadline)}</p>
        <Button type="button" variant="outline" aria-pressed={selected === item.id}
          onClick={() => setSelected(item.id)}>Ver pagos de {planNames[item.plan]} ({day(item.startDate)})</Button>
        {selected === item.id && <Payments membership={item} onAccessFailure={onAccessFailure} />}
      </li>)}</ul>
    </section>
    <section className="grid gap-2" aria-label="Rutina activa">
      <h4>Rutina activa</h4>
      {routine.kind === 'loading' && <p role="status">Cargando rutina…</p>}
      {routine.kind === 'missing' && <p>Este socio no tiene una rutina activa.</p>}
      {routine.kind === 'error' && <Notice kind="destructive">No se pudo cargar la rutina.</Notice>}
      {routine.kind === 'ready' && <><strong>{routine.data.name}</strong><ul className="grid gap-2">
        {routine.data.days.map(item => <li key={item.day}>Día {item.day}
          <ul className="list-disc pl-5">{item.exercises.map(exercise => <li key={exercise.exerciseId}>{exercise.name}</li>)}</ul>
        </li>)}
      </ul></>}
    </section>
  </div>;
}

export function AdminMemberFile({ onSignedOut }: { onSignedOut: () => void }) {
  const [dni, setDni] = useState('');
  const [result, setResult] = useState<Read<Member> | null>(null);
  const generation = useRef(0);
  useEffect(() => () => { generation.current++; }, []);
  const [denied, setDenied] = useState(false);
  const [onAccessFailure] = useState(() => (status: number) => {
    generation.current++;
    setResult(null);
    setDenied(true);
    if (status === 401) onSignedOut();
  });
  async function lookup(read: () => Promise<Member>) {
    const current = ++generation.current;
    setDenied(false);
    setResult({ kind: 'loading' });
    try {
      const data = await read();
      if (generation.current === current) setResult({ kind: 'ready', data });
    } catch (error) {
      if (generation.current !== current) return;
      const status = failureOf(error)?.status;
      if (status === 401 || status === 403) onAccessFailure(status);
      else setResult({ kind: status === 404 ? 'missing' : 'error' });
    }
  }
  return <Panel className="grid gap-4">
    <h2>Ficha del socio</h2>
    <ExpiringPlans onSignedOut={onSignedOut} opening={result?.kind === 'loading'}
      onOpen={id => void lookup(() => api<Member>('GET', `/members/${encodeURIComponent(id)}/summary`))} />
    <form onSubmit={event => {
      event.preventDefault();
      void lookup(() => api<Member>('POST', '/members/lookups', { dni }));
    }} className="grid gap-2">
      <Field label="DNI del socio"><Input required inputMode="numeric" pattern="[0-9]{8}" maxLength={8}
        value={dni} onChange={event => {
          generation.current++;
          setResult(null);
          setDenied(false);
          setDni(event.target.value);
        }} /></Field>
      <Button>Buscar socio</Button>
    </form>
    {denied && <Notice kind="destructive">No tienes acceso a esta ficha.</Notice>}
    {result?.kind === 'loading' && <p role="status">Buscando socio…</p>}
    {result?.kind === 'missing' && <Notice kind="destructive">No se encontró al socio.</Notice>}
    {result?.kind === 'error' && <Notice kind="destructive">No se pudo buscar al socio.</Notice>}
    {result?.kind === 'ready' && <Details key={result.data.id} member={result.data} onAccessFailure={onAccessFailure} />}
  </Panel>;
}
