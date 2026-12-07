import { useEffect, useRef, useState, type FormEvent } from 'react';
import { api, failureOf, uncertain, useTask } from './api.js';
import { currentPeriodEnd, explain, limaDate, oldestUnpaid, parseSoles, solesInput, type Period, type Task } from './reception-utils.js';
import { EntryPhoto } from './entry-photo.js';
import { DniEntry } from './entry-scan.js';
import { money } from './staff-dashboard-utils.js';

type Contact = { name: string; phone: string; relationship?: string };
export type Member = {
  id: string; dni: string; name: string; phone: string; email: string | null;
  emergencyContact: Contact; activated: boolean; hasPhoto: boolean;
};
type PlanCode = 'daily' | 'traveler' | 'monthly' | 'quarterly' | 'annual';
type Plan = { code: PlanCode; priceCentimos: number };
type Membership = Period & { plan: PlanCode; totalCentimos: number; paymentDeadline: string; overdue: boolean };
type Balance = { outstandingCentimos: number; overdueCentimos: number; memberships: Membership[] };
type Method = 'cash' | 'yape' | 'plin';
type Result = { kind: 'done' | 'failed'; text: string };
type Payment = { periodId: string; amountCentimos: number; balanceBefore: number };
type Attempt = (task: Task, action: () => Promise<string>, payment?: Payment) => Promise<void>;

const planNames: Record<PlanCode, string> = {
  daily: 'Daily', traveler: 'Traveler (3 days a week)', monthly: 'Monthly', quarterly: 'Quarterly', annual: 'Annual'
};
const methodNames: Record<Method, string> = { cash: 'Cash', yape: 'Yape', plin: 'Plin' };
const day = (date: string) => new Date(`${date}T12:00:00Z`)
  .toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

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
    <h2>Register DNI {dni}</h2>
    <p>No member has this DNI. Check the number, then fill in their details.</p>
    <div className="rx-fields">
      <label>Full name<input required pattern=".*\S.*" autoComplete="off" {...field('name')} /></label>
      <label>Phone<input required pattern=".*\S.*" type="tel" autoComplete="off" {...field('phone')} /></label>
      <label>Emergency contact name<input required pattern=".*\S.*" autoComplete="off" {...field('contactName')} /></label>
      <label>Emergency contact phone<input required pattern=".*\S.*" type="tel" autoComplete="off" {...field('contactPhone')} /></label>
      <label>Email (optional)<input type="email" autoComplete="off" {...field('email')} /></label>
    </div>
    <label className="rx-check"><input type="checkbox" required checked={consent} onChange={e => setConsent(e.target.checked)} />
      The member agrees to the gym keeping these details.</label>
    {error && <p className="alert" role="alert">{error}</p>}
    <button disabled={busy}>Register member</button>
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
    <h2>App access</h2>
    {issued ? <p role="status">Give this code to {member.name}: <strong className="rx-code">{issued.code}</strong>
      It works once, until {new Date(issued.expiresAt).toLocaleString('en-GB', { timeZone: 'America/Lima', dateStyle: 'medium', timeStyle: 'short' })}.</p>
      : <p>This member has no password yet. Give them a code to create one.</p>}
    <label className="rx-check"><input type="checkbox" required checked={checked} onChange={e => setChecked(e.target.checked)} />
      I compared the original DNI with the person and these details.</label>
    {error && <p className="alert" role="alert">{error}</p>}
    <button className="secondary" disabled={busy}>{issued ? 'Replace code' : 'Create access code'}</button>
  </form>;
}

function Sell({ plans, periods, busy, memberId, attempt }: {
  plans: Plan[]; periods: Membership[]; busy: boolean; memberId: string; attempt: Attempt;
}) {
  const today = limaDate();
  const continues = currentPeriodEnd(periods);
  const [plan, setPlan] = useState<PlanCode>('monthly');
  const [start, setStart] = useState(today);
  const [deadline, setDeadline] = useState(today);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void attempt('sell', async () => {
      const sold = await api<Membership>('POST', `/members/${encodeURIComponent(memberId)}/memberships${continues ? '/renewals' : ''}`,
        { plan, paymentDeadline: deadline, ...(continues ? {} : { startDate: start }) });
      return `${planNames[sold.plan]} sold for ${money(sold.totalCentimos)}, from ${day(sold.startDate)}.`;
    });
  };
  return <form onSubmit={submit}>
    <h3>{continues ? 'Renew' : 'Sell a plan'}</h3>
    <fieldset className="rx-plans">
      <legend>Plan</legend>
      {plans.map(item => <label key={item.code}>
        <input type="radio" name="plan" value={item.code} checked={plan === item.code} onChange={() => setPlan(item.code)} />
        <span>{planNames[item.code]}</span><strong>{money(item.priceCentimos)}</strong>
      </label>)}
    </fieldset>
    {continues && <p>Starts on {day(continues)}, when the current period ends.</p>}
    <div className="rx-fields">
      {!continues && <label>Starts on<input type="date" required min={today} value={start} onChange={e => setStart(e.target.value)} /></label>}
      <label>Pay in full by<input type="date" required min={today} value={deadline} onChange={e => setDeadline(e.target.value)} /></label>
    </div>
    <button disabled={busy}>{continues ? 'Renew plan' : 'Sell plan'}</button>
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
  const problem = centimos === 0 ? 'Enter an amount in soles, such as 70 or 35.50.'
    : remaining < 0 ? `The most you can charge is ${money(target.balanceCentimos)}.` : '';
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (problem) return;
    void attempt('charge', async () => {
      await api('POST', `/memberships/${encodeURIComponent(target.id)}/payments`, {
        paymentId: paymentId.current, amountCentimos: centimos, method,
        ...(method === 'cash' ? {} : { reference: reference.trim(), fundsVerified: true })
      });
      return `${money(centimos)} charged with ${methodNames[method]}.`;
    }, { periodId: target.id, amountCentimos: centimos, balanceBefore: target.balanceCentimos });
  };
  return <form className="rx-charge" onSubmit={submit}>
    <h2>Charge</h2>
    {unpaid.length > 1 && <label>For<select value={target.id} onChange={e => {
      const next = unpaid.find(period => period.id === e.target.value)!;
      setTarget(next);
      setAmount(solesInput(next.balanceCentimos));
    }}>{unpaid.map(period => <option key={period.id} value={period.id}>
      {planNames[period.plan]} from {day(period.startDate)}, owes {money(period.balanceCentimos)}</option>)}</select></label>}
    <label className="rx-amount">Amount in soles<input inputMode="decimal" autoComplete="off" required value={amount}
      aria-invalid={problem !== ''} aria-describedby="rx-amount-help" onChange={e => setAmount(e.target.value)} /></label>
    <p id="rx-amount-help" className={problem ? 'rx-problem' : undefined}>{problem || (remaining > 0
      ? `${money(remaining)} will still be owed, due ${day(target.paymentDeadline)}.` : 'Pays this plan in full.')}</p>
    <fieldset className="rx-methods">
      <legend>Paid with</legend>
      {(Object.keys(methodNames) as Method[]).map(item => <label key={item}>
        <input type="radio" name="method" checked={method === item} onChange={() => { setMethod(item); setSeen(false); setReference(''); }} />
        <span>{methodNames[item]}</span></label>)}
    </fieldset>
    {method !== 'cash' && <>
      <label>Operation number<input required pattern=".*\S.*" maxLength={100} autoComplete="off" value={reference} onChange={e => setReference(e.target.value)} /></label>
      <label className="rx-check"><input type="checkbox" required checked={seen} onChange={e => setSeen(e.target.checked)} />
        I saw this money in the gym's {methodNames[method]} account.</label>
    </>}
    <button disabled={busy || problem !== ''}>{problem ? 'Charge' : `Charge ${money(centimos)}`}</button>
  </form>;
}

function periodDebt(period: Membership) {
  if (period.balanceCentimos > 0) {
    return `Owes ${money(period.balanceCentimos)}, ${period.overdue ? 'overdue since' : 'due'} ${day(period.paymentDeadline)}`;
  }
  return period.status === 'cancelled' ? 'Nothing owed' : 'Paid';
}

export function MemberPanel({ member, onSignedOut }: { member: Member; onSignedOut: () => void }) {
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
      setResult({ kind: 'done', text: `The connection failed, but ${money(payment.amountCentimos)} was recorded. Do not charge it again.` });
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
      <p>DNI {member.dni}, phone {member.phone}</p>
      <p>Emergency: {member.emergencyContact.name}, {member.emergencyContact.phone}</p>
      <EntryPhoto memberId={member.id} initial={member.hasPhoto} onSignedOut={onSignedOut} />
    </div>
      <DniEntry dni={member.dni} name={member.name} onSignedOut={onSignedOut} />
    </div>
    {result && <p className={result.kind === 'done' ? 'notice' : 'alert'} role={result.kind === 'done' ? 'status' : 'alert'}>{result.text}</p>}
    {loading.error && <p className="alert" role="alert">{loading.error} <button type="button" className="secondary" onClick={() => void load()}>Load again</button></p>}
    <div className="rx-columns">
      <div className="rx-panel">
        <h2>Plans</h2>
        {!balance ? loading.busy && <p role="status">Loading plans and balance…</p> : <>
          {balance.memberships.length === 0 ? <p>No plans yet. Sell the first one here.</p>
            : <ul className="rx-periods">{[...balance.memberships].reverse().map(period => <li key={period.id} data-status={period.status}>
              <div><strong>{planNames[period.plan]}</strong><p>{day(period.startDate)} to {day(period.endDateExclusive)}</p></div>
              <div><span>{period.status[0].toUpperCase() + period.status.slice(1)}</span>
                <p className={period.overdue ? 'rx-problem' : undefined}>{periodDebt(period)}</p></div>
            </li>)}</ul>}
          <Sell plans={plans} periods={balance.memberships} busy={busy} memberId={member.id} attempt={attempt} />
        </>}
      </div>
      <div className="rx-till" data-owes={(balance?.outstandingCentimos ?? 0) > 0}>
        {balance && <div className="rx-panel">
          {balance.overdueCentimos > 0 && <p className="alert">Entry is blocked until {money(balance.overdueCentimos)} overdue is paid.</p>}
          {balance.outstandingCentimos > 0
            ? <Charge periods={balance.memberships} busy={busy} paymentId={paymentId} attempt={attempt} />
            : <><h2>Charge</h2><p>This member owes nothing.</p></>}
        </div>}
        {/* Outside the balance, so an issued code stays visible while selling or charging. */}
        {!member.activated && <Activation member={member} onSignedOut={onSignedOut} />}
      </div>
    </div>
  </section>;
}
