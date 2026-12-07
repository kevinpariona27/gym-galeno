import { useState, type FormEvent } from 'react';
import { api, useTask } from './api.js';
import { day } from './dates.js';
import { limaDate, parseSoles, planNames, type PlanCode, type Promotion } from './reception-utils.js';
import { money } from './staff-dashboard-utils.js';

type Changed = { onChanged: () => void; onSignedOut: () => void };

function NewPromotion({ onChanged, onSignedOut }: Changed) {
  const today = limaDate();
  const empty = { name: '', plan: 'monthly' as PlanCode, price: '', start: today, end: today, condition: '' };
  const [form, setForm] = useState(empty);
  const [created, setCreated] = useState('');
  const { busy, error, run } = useTask('createPromotion', onSignedOut);
  const centimos = parseSoles(form.price);
  const problem = form.price !== '' && !centimos;
  const field = (key: Exclude<keyof typeof form, 'plan'>) => ({
    value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!centimos) return;
    setCreated('');
    void run(async () => {
      // Reload even after a lost answer: the list shows whether it was created.
      try {
        const promotion = await api<Promotion>('POST', '/promotions', {
          name: form.name.trim(), plan: form.plan, priceCentimos: centimos, startDate: form.start, endDate: form.end,
          ...(form.condition.trim() ? { condition: form.condition.trim() } : {})
        });
        setCreated(promotion.name);
        setForm(empty);
      } finally { onChanged(); }
    });
  };
  return <form onSubmit={submit}>
    <h3>Crear una promoción</h3>
    <label>Nombre<input required pattern=".*\S.*" maxLength={80} autoComplete="off" {...field('name')} /></label>
    <label>Plan<select value={form.plan} onChange={e => setForm({ ...form, plan: e.target.value as PlanCode })}>
      {(Object.keys(planNames) as PlanCode[]).map(code => <option key={code} value={code}>{planNames[code]}</option>)}
    </select></label>
    <label>Precio en soles<input inputMode="decimal" autoComplete="off" required {...field('price')} /></label>
    {problem && <p className="rx-problem">Escribe un monto en soles, como 55 o 55.50.</p>}
    <div className="rx-fields">
      <label>Primer día<input type="date" required {...field('start')} /></label>
      <label>Último día<input type="date" required min={form.start > today ? form.start : today} {...field('end')} /></label>
    </div>
    <label>Requisito (opcional)<input maxLength={200} autoComplete="off" aria-describedby="rx-condition-help" {...field('condition')} /></label>
    <p id="rx-condition-help">Recepción lo verá al vender. Por ejemplo: compra de proteína desde S/ 100.</p>
    {error && <p className="alert" role="alert">{error}</p>}
    {created && <p className="notice" role="status">Promoción creada: {created}.</p>}
    <button className="secondary" disabled={busy || problem}>Crear promoción</button>
  </form>;
}

function PromotionItem({ promotion, onChanged, onSignedOut }: Changed & { promotion: Promotion }) {
  const [confirming, setConfirming] = useState(false);
  const { busy, error, run } = useTask('endPromotion', onSignedOut);
  const end = () => void run(async () => {
    try { await api('POST', `/promotions/${encodeURIComponent(promotion.id)}/end`); } finally { onChanged(); }
  });
  return <li data-status={promotion.status}>
    <div><strong>{promotion.name}</strong>
      <p>{planNames[promotion.plan]} a {money(promotion.priceCentimos)}</p>
      <p>Del {day(promotion.startDate)} al {day(promotion.endDate)}</p>
      {promotion.condition && <p>Requisito: {promotion.condition}</p>}
      {confirming && <p>Ya no se podrá vender. Los planes vendidos conservan su precio.</p>}
      {error && <p className="alert" role="alert">{error}</p>}</div>
    <div><span>{promotion.status === 'active' ? 'Vigente' : 'Programada'}</span>
      <div className="rx-end">{confirming ? <>
        <button type="button" disabled={busy} onClick={end}>Sí, terminar</button>
        <button type="button" className="secondary" disabled={busy} onClick={() => setConfirming(false)}>No terminar</button>
      </> : <button type="button" className="secondary" aria-label={`Terminar ${promotion.name}`} onClick={() => setConfirming(true)}>Terminar</button>}</div></div>
  </li>;
}

/** Only the administrator sees this panel. */
export default function ReceptionPromotions({ promotions, ...changed }: Changed & { promotions: Promotion[] }) {
  return <details className="rx-cash">
    <summary>Promociones</summary>
    <div className="rx-columns">
      <NewPromotion {...changed} />
      <div>
        <h3>Vigentes y programadas</h3>
        {promotions.length === 0 ? <p>No hay promociones. Crea una para que recepción pueda venderla.</p>
          : <ul className="rx-periods">{promotions.map(item => <PromotionItem key={item.id} promotion={item} {...changed} />)}</ul>}
      </div>
    </div>
  </details>;
}
