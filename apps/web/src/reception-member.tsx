import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, failureOf, uncertain, useTask } from './api.js';
import { currentPeriodEnd, explain, limaDate, oldestUnpaid, parseSoles, planNames, solesInput,
  type Period, type PlanCode, type Promotion, type Task } from './reception-utils.js';
import { EntryPhoto } from './entry-photo.js';
import { DniEntry } from './entry-scan.js';
import { day, moment } from './dates.js';
import { money } from './staff-dashboard-utils.js';

type Contact = { name: string; phone: string; relationship?: string };
export type Member = {
  id: string; dni: string; name: string; phone: string; email: string | null;
  emergencyContact: Contact; activated: boolean; hasPhoto: boolean;
};
type Plan = { code: PlanCode; priceCentimos: number };
type Membership = Period & { plan: PlanCode; promotionName?: string; totalCentimos: number; paymentDeadline: string; overdue: boolean };
type Balance = { outstandingCentimos: number; overdueCentimos: number; memberships: Membership[] };
type Method = 'cash' | 'yape' | 'plin';
type Result = { kind: 'done' | 'failed'; text: string };
type Payment = { periodId: string; amountCentimos: number; balanceBefore: number };
type Attempt = (task: Task, action: () => Promise<string>, payment?: Payment) => Promise<void>;

const methodNames: Record<Method, string> = { cash: 'Efectivo', yape: 'Yape', plin: 'Plin' };
const statusNames: Record<Period['status'], string> = { active: 'Vigente', scheduled: 'Programado', expired: 'Vencido', cancelled: 'Cancelado' };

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
  return <form className="rx-panel" onSubmit={submit}>
    <h2>Registrar DNI {dni}</h2>
    <p>Ningún socio tiene este DNI. Revisa el número y completa sus datos.</p>
    <div className="rx-fields">
      <label>Nombre completo<input required pattern=".*\S.*" autoComplete="off" {...field('name')} /></label>
      <label>Teléfono<input required pattern=".*\S.*" type="tel" autoComplete="off" {...field('phone')} /></label>
      <label>Contacto de emergencia<input required pattern=".*\S.*" autoComplete="off" {...field('contactName')} /></label>
      <label>Teléfono de emergencia<input required pattern=".*\S.*" type="tel" autoComplete="off" {...field('contactPhone')} /></label>
      <label>Correo (opcional)<input type="email" autoComplete="off" {...field('email')} /></label>
    </div>
    <label className="rx-check"><input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} />
      El socio acepta que el gym guarde estos datos.</label>
    {error && <p className="alert" role="alert">{error}</p>}
    <button disabled={busy}>Registrar socio</button>
  </form>;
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
  return <form className="rx-panel rx-activation" onSubmit={submit}>
    <h2>Acceso a la app</h2>
    {issued ? <p role="status">Dale este código a {member.name}: <strong className="rx-code">{issued.code}</strong>
      Sirve una sola vez, hasta el {moment(issued.expiresAt)}.</p>
      : <p>Este socio todavía no tiene contraseña. Dale un código para que la cree.</p>}
    <label className="rx-check"><input type="checkbox" required checked={checked} onChange={e => setChecked(e.target.checked)} />
      Comparé el DNI original con la persona y estos datos.</label>
    {error && <p className="alert" role="alert">{error}</p>}
    <button className="secondary" disabled={busy}>{issued ? 'Cambiar código' : 'Crear código de acceso'}</button>
  </form>;
}

function Sell({ plans, promotions: current, periods, busy, memberId, attempt }: {
  plans: Plan[]; promotions: Promotion[]; periods: Membership[]; busy: boolean; memberId: string; attempt: Attempt;
}) {
  const today = limaDate();
  const continues = currentPeriodEnd(periods);
  const promotions = continues ? [] : current;
  // A plan code or a promotion id. If a chosen promotion ends, nothing stays selected, so it never sells at another price.
  const [choice, setChoice] = useState<string>('monthly');
  const promotion = promotions.find(item => item.id === choice);
  const [start, setStart] = useState(today);
  const [deadline, setDeadline] = useState(today);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void attempt('sell', async () => {
      const sold = await api<Membership>('POST', `/members/${encodeURIComponent(memberId)}/memberships${continues ? '/renewals' : ''}`,
        { ...(promotion ? { plan: promotion.plan, promotionId: promotion.id } : { plan: choice }), paymentDeadline: deadline, ...(continues ? {} : { startDate: start }) });
      return `Plan vendido: ${planNames[sold.plan]}${sold.promotionName ? `, promoción ${sold.promotionName}` : ''}, ${money(sold.totalCentimos)}, desde el ${day(sold.startDate)}.`;
    });
  };
  return <form onSubmit={submit}>
    <h3>{continues ? 'Renovar' : 'Vender un plan'}</h3>
    <fieldset className="rx-plans">
      <legend>Plan</legend>
      {plans.map(item => <label key={item.code}>
        <input type="radio" name="plan" value={item.code} required checked={choice === item.code} onChange={() => setChoice(item.code)} />
        <span>{planNames[item.code]}</span><strong>{money(item.priceCentimos)}</strong>
      </label>)}
      {promotions.length > 0 && <p className="rx-promotions">Promociones de hoy</p>}
      {promotions.map(item => <label key={item.id}>
        <input type="radio" name="plan" value={item.id} required checked={choice === item.id} onChange={() => setChoice(item.id)} />
        <span>{item.name}<small>{planNames[item.plan]}, hasta el {day(item.endDate)}</small>
          {item.condition && <small>Requisito: {item.condition}</small>}</span><strong>{money(item.priceCentimos)}</strong>
      </label>)}
    </fieldset>
    {continues && current.length > 0 && <p>Las promociones son solo para ventas nuevas.</p>}
    {continues && <p>Empieza el {day(continues)}, cuando termina el plan anterior.</p>}
    <div className="rx-fields">
      {!continues && <label>Empieza el<input type="date" required min={today} value={start} onChange={e => setStart(e.target.value)} /></label>}
      <label>Fecha límite de pago<input type="date" required min={today} value={deadline} onChange={e => setDeadline(e.target.value)} /></label>
    </div>
    <button disabled={busy}>{continues ? 'Renovar plan' : 'Vender plan'}</button>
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
    }, { periodId: target.id, amountCentimos: centimos, balanceBefore: target.balanceCentimos });
  };
  return <form className="rx-charge" onSubmit={submit}>
    <h2>Cobrar</h2>
    {unpaid.length > 1 && <label>Plan por cobrar<select value={target.id} onChange={e => {
      const next = unpaid.find(period => period.id === e.target.value)!;
      setTarget(next);
      setAmount(solesInput(next.balanceCentimos));
    }}>{unpaid.map(period => <option key={period.id} value={period.id}>
      {planNames[period.plan]} desde el {day(period.startDate)}, debe {money(period.balanceCentimos)}</option>)}</select></label>}
    <label className="rx-amount">Monto en soles<input inputMode="decimal" autoComplete="off" required value={amount}
      aria-invalid={problem !== ''} aria-describedby="rx-amount-help" onChange={e => setAmount(e.target.value)} /></label>
    <p id="rx-amount-help" className={problem ? 'rx-problem' : undefined}>{problem || (remaining > 0
      ? `Quedará debiendo ${money(remaining)}, con plazo hasta el ${day(target.paymentDeadline)}.` : 'Paga todo el plan.')}</p>
    <fieldset className="rx-methods">
      <legend>Medio de pago</legend>
      {(Object.keys(methodNames) as Method[]).map(item => <label key={item}>
        <input type="radio" name="method" checked={method === item} onChange={() => { setMethod(item); setSeen(false); setReference(''); }} />
        <span>{methodNames[item]}</span></label>)}
    </fieldset>
    {method !== 'cash' && <>
      <label>Número de operación<input required pattern=".*\S.*" maxLength={100} autoComplete="off" value={reference} onChange={e => setReference(e.target.value)} /></label>
      <label className="rx-check"><input type="checkbox" required checked={seen} onChange={e => setSeen(e.target.checked)} />
        Vi este dinero en la cuenta {methodNames[method]} del gym.</label>
    </>}
    <button disabled={busy || problem !== ''}>{problem ? 'Cobrar' : `Cobrar ${money(centimos)}`}</button>
  </form>;
}

function periodDebt(period: Membership) {
  if (period.balanceCentimos > 0) {
    return `Debe ${money(period.balanceCentimos)}, ${period.overdue ? 'venció el' : 'hasta el'} ${day(period.paymentDeadline)}`;
  }
  return period.status === 'cancelled' ? 'Sin deuda' : 'Pagado';
}

export function MemberPanel({ member, promotions, onSignedOut }: { member: Member; promotions: Promotion[]; onSignedOut: () => void }) {
  const [balance, setBalance] = useState<Balance | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const loading = useTask('load', onSignedOut);
  // Kept until the outcome is known, so a retry can never record the same payment twice.
  const paymentId = useRef<string>(crypto.randomUUID());
  const unconfirmed = useRef<Payment | null>(null);
  const settlePayment = () => { paymentId.current = crypto.randomUUID(); unconfirmed.current = null; };

  const load = () => loading.run(async () => {
    const [nextBalance, catalog] = await Promise.all([
      api<Balance>('GET', `/members/${encodeURIComponent(member.id)}/balance`), api<{ plans: Plan[] }>('GET', '/plans')
    ]);
    setBalance(nextBalance);
    setPlans(catalog.plans);
    const payment = unconfirmed.current;
    const period = payment && nextBalance.memberships.find(item => item.id === payment.periodId);
    if (payment && period?.balanceCentimos === payment.balanceBefore - payment.amountCentimos) {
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
    try {
      const text = await action();
      applied = true;
      setResult({ kind: 'done', text });
    } catch (error) {
      const failure = failureOf(error);
      if (failure?.status === 401) { onSignedOut(); return; }
      answered = !uncertain(error);
      setResult({ kind: 'failed', text: explain(task, answered ? failure : null) });
    } finally { setBusy(false); }
    if (payment && !answered) unconfirmed.current ??= payment;
    if (payment && applied) settlePayment();
    // A clear refusal keeps the form as typed. Otherwise the balance on screen may be old: never leave it there.
    if (applied || !answered || retrying) { setBalance(null); await load(); }
    if (payment && answered && !applied) settlePayment();
  };

  return <section aria-labelledby="rx-member-name">
    <div className="rx-person"><div>
      <h1 id="rx-member-name">{member.name}</h1>
      <p>DNI {member.dni}, teléfono {member.phone}</p>
      <p>Emergencia: {member.emergencyContact.name}, {member.emergencyContact.phone}</p>
      <EntryPhoto memberId={member.id} initial={member.hasPhoto} onSignedOut={onSignedOut} />
    </div>
      <DniEntry dni={member.dni} name={member.name} onSignedOut={onSignedOut} />
    </div>
    {result && <p className={result.kind === 'done' ? 'notice' : 'alert'} role={result.kind === 'done' ? 'status' : 'alert'}>{result.text}</p>}
    {loading.error && <p className="alert" role="alert">{loading.error} <button type="button" className="secondary" onClick={() => void load()}>Cargar otra vez</button></p>}
    <div className="rx-columns">
      <div className="rx-panel">
        <h2>Planes</h2>
        {!balance ? loading.busy && <p role="status">Cargando planes y saldo…</p> : <>
          {balance.memberships.length === 0 ? <p>Todavía no tiene planes. Véndele el primero aquí.</p>
            : <ul className="rx-periods">{[...balance.memberships].reverse().map(period => <li key={period.id} data-status={period.status}>
              <div><strong>{planNames[period.plan]}</strong>{period.promotionName && <p>Promoción: {period.promotionName}</p>}<p>Del {day(period.startDate)} al {day(period.endDateExclusive)}</p></div>
              <div><span>{statusNames[period.status]}</span>
                <p className={period.overdue ? 'rx-problem' : undefined}>{periodDebt(period)}</p></div>
            </li>)}</ul>}
          <Sell plans={plans} promotions={promotions} periods={balance.memberships} busy={busy} memberId={member.id} attempt={attempt} />
        </>}
      </div>
      <div className="rx-till" data-owes={(balance?.outstandingCentimos ?? 0) > 0}>
        {balance && <div className="rx-panel">
          {balance.overdueCentimos > 0 && <p className="alert">No puede entrar hasta pagar {money(balance.overdueCentimos)} de deuda vencida.</p>}
          {balance.outstandingCentimos > 0
            ? <Charge periods={balance.memberships} busy={busy} paymentId={paymentId} attempt={attempt} />
            : <><h2>Cobrar</h2><p>Este socio no debe nada.</p></>}
        </div>}
        {/* Outside the balance, so an issued code stays visible while selling or charging. */}
        {!member.activated && <Activation member={member} onSignedOut={onSignedOut} />}
      </div>
    </div>
  </section>;
}
