import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { CheckField, Field, Notice, Panel } from '@/components/app';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { api, failureOf, uncertain, useTask } from './api.js';
import { currentPeriodEnd, explain, limaDate, methodNames, oldestUnpaid, parsePercent, parseSoles, paymentArrived, planNames, salePrice, solesInput,
  type Attempt, type Method, type PaymentTry, type Period, type PlanCode, type Promotion } from './reception-utils.js';
import { EntryPhoto } from './entry-photo.js';
import { DniEntry } from './entry-scan.js';
import { PlanAdmin } from './reception-admin.js';
import { MemberTrainer } from './reception-trainer.js';
import { day, moment } from './dates.js';
import { money } from './staff-dashboard-utils.js';

type Contact = { name: string; phone: string; relationship?: string };
export type Member = {
  id: string; dni: string; name: string; phone: string; email: string | null;
  emergencyContact: Contact; activated: boolean; hasPhoto: boolean;
};
type Plan = { code: PlanCode; priceCentimos: number; listPriceCentimos: number; fixedDiscountPercent: number };
type Membership = Period & { plan: PlanCode; promotionName?: string; totalCentimos: number; paidCentimos: number; paymentDeadline: string; overdue: boolean };
type Balance = { outstandingCentimos: number; overdueCentimos: number; memberships: Membership[] };
type Result = { kind: 'done' | 'failed'; text: string };

const statusNames: Record<Period['status'], string> = { active: 'Vigente', scheduled: 'Programado', expired: 'Vencido', cancelled: 'Cancelado' };
const statusLooks = { active: 'success', scheduled: 'outline', expired: 'secondary', cancelled: 'secondary' } as const;
const fields = 'grid gap-5 sm:grid-cols-2';

export function RegisterMember({ dni, onRegistered, onSignedOut }: {
  dni: string; onRegistered: (member: Member) => void; onSignedOut: () => void;
}) {
  const [form, setForm] = useState({ name: '', phone: '', email: '', contactName: '', contactPhone: '' });
  const [consent, setConsent] = useState(false);
  const { busy, error, run } = useTask('register', onSignedOut);
  const field = (key: keyof typeof form) => ({
    value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      const created = await api<Omit<Member, 'activated' | 'hasPhoto'>>('POST', '/members', {
        dni, name: form.name.trim(), phone: form.phone.trim(), registrationConsent: true,
        emergencyContact: { name: form.contactName.trim(), phone: form.contactPhone.trim() },
        ...(form.email.trim() ? { email: form.email.trim() } : {})
      });
      onRegistered({ ...created, activated: false, hasPhoto: false });
    });
  };
  return <form onSubmit={submit}><Panel>
    <h2 className="text-3xl">Registrar DNI {dni}</h2>
    <p>Ningún socio tiene este DNI. Revisa el número y completa sus datos.</p>
    <div className={fields}>
      <Field label="Nombre completo"><Input required pattern=".*\S.*" autoComplete="off" {...field('name')} /></Field>
      <Field label="Teléfono"><Input required pattern=".*\S.*" type="tel" autoComplete="off" {...field('phone')} /></Field>
      <Field label="Contacto de emergencia"><Input required pattern=".*\S.*" autoComplete="off" {...field('contactName')} /></Field>
      <Field label="Teléfono de emergencia"><Input required pattern=".*\S.*" type="tel" autoComplete="off" {...field('contactPhone')} /></Field>
      <Field label="Correo (opcional)"><Input type="email" autoComplete="off" {...field('email')} /></Field>
    </div>
    <CheckField checked={consent} onChange={setConsent}>
      El socio acepta que el gym guarde estos datos.</CheckField>
    {error && <Notice kind="destructive">{error}</Notice>}
    <Button size="lg" className="sm:self-start" disabled={busy}>Registrar socio</Button>
  </Panel></form>;
}

function Activation({ member, onSignedOut }: { member: Member; onSignedOut: () => void }) {
  const [checked, setChecked] = useState(false);
  const [issued, setIssued] = useState<{ code: string; expiresAt: string } | null>(null);
  const { busy, error, run } = useTask('activate', onSignedOut);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void run(async () => {
      setIssued(await api('POST', `/members/${encodeURIComponent(member.id)}/activation`, { originalDocumentChecked: true }));
      setChecked(false);
    });
  };
  return <form onSubmit={submit}><Panel>
    <h2 className="text-3xl">Acceso a la app</h2>
    {issued ? <p role="status">Dale este código a {member.name}: <strong className="my-3 block w-fit rounded-md border bg-sand px-4 py-1.5 font-mono text-3xl tracking-widest">{issued.code}</strong>
      Hasta el {moment(issued.expiresAt)} sirve una sola vez.</p>
      : <p>Este socio todavía no tiene contraseña. Dale un código para que la cree.</p>}
    <CheckField checked={checked} onChange={setChecked}>
      Comparé el DNI original con la persona y estos datos.</CheckField>
    {error && <Notice kind="destructive">{error}</Notice>}
    <Button variant="outline" disabled={busy}>{issued ? 'Cambiar código' : 'Crear código de acceso'}</Button>
  </Panel></form>;
}

/** One option of a list, with the whole row as its target. */
function Choice({ value, price, children }: { value: string; price: number; children: ReactNode }) {
  return <label className="flex cursor-pointer items-center gap-3 rounded-md border border-divider px-4 py-2.5 hover:bg-accent has-data-[state=checked]:border-foreground has-data-[state=checked]:bg-sand">
    <RadioGroupItem value={value} /><span className="min-w-0 wrap-anywhere">{children}</span>
    <strong className="ml-auto whitespace-nowrap tabular-nums">{money(price)}</strong></label>;
}

function Sell({ admin, plans, promotions: current, periods, busy, memberId, attempt }: {
  admin: boolean; plans: Plan[]; promotions: Promotion[]; periods: Membership[]; busy: boolean; memberId: string; attempt: Attempt;
}) {
  const today = limaDate();
  const continues = currentPeriodEnd(periods);
  const promotions = continues ? [] : current;
  // A plan code or a promotion id. If a chosen promotion ends, nothing stays selected, so it never sells at another price.
  const [choice, setChoice] = useState<string>('monthly');
  const promotion = promotions.find(item => item.id === choice);
  const [start, setStart] = useState(today);
  const [deadline, setDeadline] = useState(today);
  const [discount, setDiscount] = useState('');
  const [reason, setReason] = useState('');
  // Never with a promotion: then no plan is chosen here and the discount is neither shown nor sent.
  const plan = admin ? plans.find(item => item.code === choice) : undefined;
  const percent = parsePercent(discount);
  const invalidDiscount = plan !== undefined && discount.trim() !== '' && percent === null;
  // A discount that would not change the price is not worth recording.
  const smallDiscount = plan !== undefined && percent !== null && percent <= plan.fixedDiscountPercent;
  const manual = plan && percent !== null && !smallDiscount ? { percent, price: salePrice(plan, percent) } : null;
  const discountHelp = invalidDiscount ? 'Escribe un número entero de 1 a 15.'
    : smallDiscount ? `Este plan ya tiene ${plan.fixedDiscountPercent} % de descuento y no se suman. ${plan.fixedDiscountPercent < 15 ? 'Escribe uno mayor o borra este' : 'Borra este número'}.`
      : manual ? `Se venderá a ${money(manual.price)}.` : 'Opcional, de 1 a 15.';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (invalidDiscount || smallDiscount) return;
    void attempt('sell', async () => {
      const sold = await api<Membership>('POST', `/members/${encodeURIComponent(memberId)}/memberships${continues ? '/renewals' : ''}`,
        { ...(promotion ? { plan: promotion.plan, promotionId: promotion.id } : { plan: choice }), ...(manual ? { manualDiscount: { percent: manual.percent, reason: reason.trim() } } : {}),
          paymentDeadline: deadline, ...(continues ? {} : { startDate: start }) });
      return `Plan vendido: ${planNames[sold.plan]}${sold.promotionName ? `, promoción ${sold.promotionName}` : ''}, ${money(sold.totalCentimos)}, desde el ${day(sold.startDate)}.`;
    });
  };
  return <form onSubmit={submit} className="grid gap-5">
    <h3 className="text-2xl">{continues ? 'Renovar' : 'Vender un plan'}</h3>
    <fieldset className="min-w-0">
      <legend className="mb-2 font-medium">Plan</legend>
      <RadioGroup name="plan" required value={choice} onValueChange={setChoice} className="gap-2" aria-label="Plan">
        {plans.map(item => <Choice key={item.code} value={item.code} price={item.priceCentimos}>{planNames[item.code]}</Choice>)}
        {promotions.length > 0 && <p className="mt-3 font-medium">Promociones de hoy</p>}
        {promotions.map(item => <Choice key={item.id} value={item.id} price={item.priceCentimos}>{item.name}
          <small className="block text-sm text-muted-foreground">{planNames[item.plan]}, hasta el {day(item.endDate)}</small>
          {item.condition && <small className="block text-sm text-muted-foreground">Requisito: {item.condition}</small>}</Choice>)}
      </RadioGroup>
    </fieldset>
    {continues && current.length > 0 && <p>Las promociones son solo para ventas nuevas.</p>}
    {continues && <p>Empieza el {day(continues)}, cuando termina el plan anterior.</p>}
    <div className={fields}>
      {!continues && <Field label="Empieza el"><Input type="date" required min={today} value={start} onChange={e => setStart(e.target.value)} /></Field>}
      <Field label="Fecha límite de pago"><Input type="date" required min={today} value={deadline} onChange={e => setDeadline(e.target.value)} /></Field>
    </div>
    {plan && <div className={fields}>
      <div className="grid content-start gap-2">
        <Field label="Descuento manual (%)"><Input inputMode="numeric" autoComplete="off" value={discount} aria-invalid={invalidDiscount || smallDiscount}
          aria-describedby="rx-discount-help" onChange={e => setDiscount(e.target.value)} /></Field>
        <p id="rx-discount-help" className={invalidDiscount || smallDiscount ? 'text-destructive' : 'text-muted-foreground'}>{discountHelp}</p>
      </div>
      {manual && <Field label="Motivo del descuento"><Input required pattern=".*\S.*" maxLength={500} autoComplete="off" value={reason} onChange={e => setReason(e.target.value)} /></Field>}
    </div>}
    <Button size="lg" variant={continues ? 'outline' : 'default'} className="sm:justify-self-start" disabled={busy || invalidDiscount || smallDiscount}>{continues ? 'Renovar plan' : 'Vender plan'}</Button>
  </form>;
}

function Charge({ periods, busy, paymentId, attempt }: {
  periods: Membership[]; busy: boolean; paymentId: { current: string }; attempt: Attempt;
}) {
  const unpaid = periods.filter(period => period.balanceCentimos > 0);
  const [target, setTarget] = useState(() => oldestUnpaid(unpaid)!);
  const [amount, setAmount] = useState(() => solesInput(target.balanceCentimos));
  const [method, setMethod] = useState<Method>('cash');
  const [reference, setReference] = useState('');
  const [seen, setSeen] = useState(false);
  const centimos = parseSoles(amount) ?? 0;
  const remaining = target.balanceCentimos - centimos;
  const problem = centimos === 0 ? 'Escribe un monto en soles, como 70 o 35.50.'
    : remaining < 0 ? `Lo máximo que puedes cobrar es ${money(target.balanceCentimos)}.` : '';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (problem) return;
    void attempt('charge', async () => {
      await api('POST', `/memberships/${encodeURIComponent(target.id)}/payments`, {
        paymentId: paymentId.current, amountCentimos: centimos, method,
        ...(method === 'cash' ? {} : { reference: reference.trim(), fundsVerified: true })
      });
      return `Cobraste ${money(centimos)}. Medio de pago: ${methodNames[method]}.`;
    }, { periodId: target.id, amountCentimos: centimos, paidBefore: target.paidCentimos });
  };
  return <form onSubmit={submit} className="grid gap-5">
    <h2 className="text-3xl">Cobrar</h2>
    {unpaid.length > 1 && <Field label="Plan por cobrar"><NativeSelect value={target.id} onChange={e => {
      const next = unpaid.find(period => period.id === e.target.value)!;
      setTarget(next);
      setAmount(solesInput(next.balanceCentimos));
    }}>{unpaid.map(period => <NativeSelectOption key={period.id} value={period.id}>
      {planNames[period.plan]} desde el {day(period.startDate)}, debe {money(period.balanceCentimos)}</NativeSelectOption>)}</NativeSelect></Field>}
    <div className="grid gap-2">
      <Field label="Monto en soles"><Input className="h-16 px-4 font-display text-4xl font-semibold! tabular-nums" inputMode="decimal" autoComplete="off" required value={amount}
      aria-invalid={problem !== ''} aria-describedby="rx-amount-help" onChange={e => setAmount(e.target.value)} /></Field>
      <p id="rx-amount-help" className={problem ? 'text-destructive' : 'text-muted-foreground'}>{problem || (remaining > 0
      ? `Quedará debiendo ${money(remaining)}, con plazo hasta el ${day(target.paymentDeadline)}.` : 'Paga todo el plan.')}</p>
    </div>
    <fieldset className="min-w-0">
      <legend className="mb-2 font-medium">Medio de pago</legend>
      <RadioGroup name="method" value={method} className="grid-cols-3 gap-2" aria-label="Medio de pago"
        onValueChange={item => { setMethod(item as Method); setSeen(false); setReference(''); }}>
        {(Object.keys(methodNames) as Method[]).map(item => <label key={item} className="flex min-h-12 cursor-pointer items-center justify-center gap-2 rounded-md border border-divider hover:bg-accent has-data-[state=checked]:border-foreground has-data-[state=checked]:bg-sand">
          <RadioGroupItem value={item} />{methodNames[item]}</label>)}
      </RadioGroup>
    </fieldset>
    {method !== 'cash' && <>
      <Field label="Número de operación"><Input required pattern=".*\S.*" maxLength={100} autoComplete="off" value={reference} onChange={e => setReference(e.target.value)} /></Field>
      <CheckField checked={seen} onChange={setSeen}>
        Vi este dinero en la cuenta {methodNames[method]} del gym.</CheckField>
    </>}
    <Button className="h-14 text-lg" disabled={busy || problem !== ''}>{problem ? 'Cobrar' : `Cobrar ${money(centimos)}`}</Button>
  </form>;
}

function periodDebt(period: Membership) {
  if (period.balanceCentimos > 0) {
    return `Debe ${money(period.balanceCentimos)}, ${period.overdue ? 'venció el' : 'hasta el'} ${day(period.paymentDeadline)}`;
  }
  return period.status === 'cancelled' ? 'Sin deuda' : 'Pagado';
}

export function MemberPanel({ member, admin, promotions, onSignedOut }: { member: Member; admin: boolean; promotions: Promotion[]; onSignedOut: () => void }) {
  const [balance, setBalance] = useState<Balance | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const loading = useTask('load', onSignedOut);
  // Kept until the outcome is known, so a retry can never record the same payment twice.
  const paymentId = useRef<string>(crypto.randomUUID());
  const unconfirmed = useRef<PaymentTry | null>(null);
  const settlePayment = () => { paymentId.current = crypto.randomUUID(); unconfirmed.current = null; };

  const load = () => loading.run(async () => {
    const [nextBalance, catalog] = await Promise.all([
      api<Balance>('GET', `/members/${encodeURIComponent(member.id)}/balance`), api<{ plans: Plan[] }>('GET', '/plans')
    ]);
    setBalance(nextBalance);
    setPlans(catalog.plans);
    const payment = unconfirmed.current;
    if (payment && paymentArrived(payment, nextBalance.memberships)) {
      // It did arrive. The next charge is a new payment, even for the same amount.
      settlePayment();
      setResult({ kind: 'done', text: `Falló la conexión, pero el cobro de ${money(payment.amountCentimos)} quedó registrado. No lo cobres otra vez.` });
    }
  });
  useEffect(() => { void load(); }, []);

  const attempt: Attempt = async (task, action, payment) => {
    if (busy) return;
    setBusy(true);
    setResult(null);
    const retrying = payment !== undefined && unconfirmed.current !== null;
    let answered = true;
    let applied = false;
    let stale = false;
    try {
      const text = await action();
      applied = true;
      setResult({ kind: 'done', text });
    } catch (error) {
      const failure = failureOf(error);
      if (failure?.status === 401) { onSignedOut(); return; }
      answered = !uncertain(error);
      stale = failure?.status === 409 && (task === 'cancelPlan' || task === 'reversePayment');
      setResult({ kind: 'failed', text: explain(task, answered ? failure : null) });
    } finally { setBusy(false); }
    if (payment && !answered) unconfirmed.current ??= payment;
    if (payment && applied) settlePayment();
    // A clear refusal keeps the form as typed. Otherwise the balance on screen may be old: never leave it there.
    if (applied || !answered || retrying || stale) { setBalance(null); await load(); }
    if (payment && answered && !applied) settlePayment();
  };

  return <section aria-labelledby="rx-member-name" className="mt-2 grid gap-5">
    <div className="flex flex-wrap justify-between gap-x-10 gap-y-5"><div className="min-w-0 flex-[1_1_20rem] wrap-anywhere">
      <h1 id="rx-member-name" className="mb-3 text-5xl">{member.name}</h1>
      <p>DNI {member.dni}, teléfono {member.phone}</p>
      <p>Emergencia: {member.emergencyContact.name}, {member.emergencyContact.phone}</p>
      <EntryPhoto memberId={member.id} initial={member.hasPhoto} onSignedOut={onSignedOut} />
    </div>
      <DniEntry dni={member.dni} name={member.name} onSignedOut={onSignedOut} />
    </div>
    {result && <Notice kind={result.kind === 'done' ? 'success' : 'destructive'}>{result.text}</Notice>}
    {loading.error && <Notice kind="destructive" action={<Button type="button" variant="outline" onClick={() => void load()}>Cargar otra vez</Button>}>{loading.error}</Notice>}
    <div className="grid items-start gap-5 md:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <Panel>
        <h2 className="text-3xl">Planes</h2>
        {!balance ? loading.busy && <p role="status">Cargando planes y saldo…</p> : <>
          {balance.memberships.length === 0 ? <p>Todavía no tiene planes. Véndele el primero aquí.</p>
            : <ul>{[...balance.memberships].reverse().map(period => <li key={period.id} className="border-t border-divider py-3 last:border-b"><div className="flex justify-between gap-4">
              <div><strong>{planNames[period.plan]}</strong>{period.promotionName && <p>Promoción: {period.promotionName}</p>}<p>Del {day(period.startDate)} al {day(period.endDateExclusive)}</p></div>
              <div className="grid content-start justify-items-end gap-1 text-right"><Badge variant={statusLooks[period.status]}>{statusNames[period.status]}</Badge>
                <p className={period.overdue ? 'font-medium text-destructive' : undefined}>{periodDebt(period)}</p></div></div>
              {admin && <PlanAdmin period={period} busy={busy} attempt={attempt} onSignedOut={onSignedOut} />}
            </li>)}</ul>}
          <Sell admin={admin} plans={plans} promotions={promotions} periods={balance.memberships} busy={busy} memberId={member.id} attempt={attempt} />
        </>}
      </Panel>
      {/* On a phone, money owed comes before the long plan list. */}
      <div className={`grid gap-5 ${(balance?.outstandingCentimos ?? 0) > 0 ? 'max-md:order-first' : ''}`}>
        {balance && <Panel>
          {balance.overdueCentimos > 0 && <Notice kind="destructive">No puede entrar hasta pagar {money(balance.overdueCentimos)} de deuda vencida.</Notice>}
          {balance.outstandingCentimos > 0
            ? <Charge periods={balance.memberships} busy={busy} paymentId={paymentId} attempt={attempt} />
            : <><h2 className="text-3xl">Cobrar</h2><p>Este socio no debe nada.</p></>}
        </Panel>}
        {/* Outside the balance, so an issued code stays visible while selling or charging. */}
        {!member.activated && <Activation member={member} onSignedOut={onSignedOut} />}
        <MemberTrainer memberId={member.id} onSignedOut={onSignedOut} />
      </div>
    </div>
  </section>;
}
