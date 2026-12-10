import { useEffect, useState, type FormEvent } from 'react';
import { Field, Notice, Panel, SolesInput } from '@/components/app';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { api, uncertain, useTask } from './api.js';
import { day } from './dates.js';
import { limaDate, parseSoles, planNames, type PlanCode, type Promotion } from './reception-utils.js';
import { money } from './staff-dashboard-utils.js';

type Changed = { onChanged: () => void; onSignedOut: () => void };

function NewPromotion({ onChanged, onSignedOut }: Changed) {
  const today = limaDate();
  const empty = { name: '', plan: 'monthly' as PlanCode, price: '', start: today, end: today, condition: '' };
  const [form, setForm] = useState(empty);
  const [created, setCreated] = useState('');
  const [unconfirmed, setUnconfirmed] = useState(false);
  const { busy, error, run, clearError } = useTask('createPromotion', onSignedOut);
  const centimos = parseSoles(form.price);
  const problem = form.price !== '' && !centimos;
  const field = (key: Exclude<keyof typeof form, 'plan'>) => ({
    value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value })
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!centimos || unconfirmed) return;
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
      } catch (caught) {
        if (uncertain(caught)) setUnconfirmed(true);
        else throw caught;
      } finally { onChanged(); }
    });
  };
  return <form onSubmit={submit} className="grid content-start gap-5">
    <h3 className="text-2xl">Crear una promoción</h3>
    <Field label="Nombre"><Input required pattern=".*\S.*" maxLength={80} autoComplete="off" {...field('name')} /></Field>
    <Field label="Plan"><NativeSelect value={form.plan} onChange={e => setForm({ ...form, plan: e.target.value as PlanCode })}>
      {(Object.keys(planNames) as PlanCode[]).map(code => <NativeSelectOption key={code} value={code}>{planNames[code]}</NativeSelectOption>)}
    </NativeSelect></Field>
    <Field label="Precio en soles"><SolesInput autoComplete="off" required {...field('price')} /></Field>
    {problem && <p className="text-destructive">Escribe un monto en soles, como 55 o 55.50.</p>}
    <div className="grid gap-5 sm:grid-cols-2">
      <Field label="Primer día"><Input type="date" required {...field('start')} /></Field>
      <Field label="Último día"><Input type="date" required min={form.start > today ? form.start : today} {...field('end')} /></Field>
    </div>
    <div className="grid gap-2">
      <Field label="Requisito (opcional)"><Input maxLength={200} autoComplete="off" aria-describedby="rx-condition-help" {...field('condition')} /></Field>
      <p id="rx-condition-help" className="text-sm text-muted-foreground">Recepción lo verá al vender. Por ejemplo: compra de proteína desde S/ 100.</p>
    </div>
    {error && <Notice kind="destructive">{error}</Notice>}
    {created && <Notice kind="success">Promoción creada: {created}.</Notice>}
    {unconfirmed ? <Notice kind="warning" action={<Button type="button" variant="outline" onClick={() => {
      setForm(empty); setUnconfirmed(false); clearError();
    }}>Preparar otra promoción</Button>}>
      El guardado quedó sin confirmar. Revisa las promociones vigentes y programadas antes de registrar otra.
    </Notice> : <Button variant="outline" className="justify-self-start" disabled={busy || problem}>Crear promoción</Button>}
  </form>;
}

function PromotionItem({ promotion, onChanged, onSignedOut }: Changed & { promotion: Promotion }) {
  const [confirming, setConfirming] = useState(false);
  const { busy, error, run } = useTask('endPromotion', onSignedOut);
  const end = () => void run(async () => {
    try { await api('POST', `/promotions/${encodeURIComponent(promotion.id)}/end`); } finally { onChanged(); }
  });
  return <li className="flex flex-wrap justify-between gap-4 border-t border-divider py-4 last:border-b">
    <div className="min-w-0 flex-[1_1_14rem] wrap-anywhere"><strong>{promotion.name}</strong>
      <p>{planNames[promotion.plan]} a {money(promotion.priceCentimos)}</p>
      <p>Del {day(promotion.startDate)} al {day(promotion.endDate)}</p>
      {promotion.condition && <p>Requisito: {promotion.condition}</p>}
      {confirming && <p>Ya no se podrá vender. Los planes vendidos conservan su precio.</p>}
      {error && <Notice kind="destructive">{error}</Notice>}</div>
    <div className="grid content-start justify-items-end gap-3"><Badge variant={promotion.status === 'active' ? 'success' : 'outline'}>{promotion.status === 'active' ? 'Vigente' : 'Programada'}</Badge>
      <div className="flex flex-wrap justify-end gap-2">{confirming ? <>
        <Button type="button" variant="destructive" disabled={busy} onClick={end}>Sí, terminar</Button>
        <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirming(false)}>No terminar</Button>
      </> : <Button type="button" variant="outline" aria-label={`Terminar ${promotion.name}`} onClick={() => setConfirming(true)}>Terminar</Button>}</div></div>
  </li>;
}

/** Only the administrator sees this panel. */
export default function AdminPromotions({ onSignedOut }: { onSignedOut: () => void }) {
  const [promotions, setPromotions] = useState<Promotion[] | null>(null);
  const { busy, error, run } = useTask('load', onSignedOut);
  const load = () => void run(async () => setPromotions((await api<{ promotions: Promotion[] }>('GET', '/promotions')).promotions));
  useEffect(load, []);
  return <div className="grid items-start gap-5 md:grid-cols-2">
      <Panel><NewPromotion onChanged={load} onSignedOut={onSignedOut} /></Panel>
      <Panel>
        <h3 className="mb-4 text-2xl">Vigentes y programadas</h3>
        {busy && <p role="status">Cargando promociones…</p>}
        {error && <Notice kind="destructive" action={<Button type="button" variant="outline" onClick={load}>Cargar otra vez</Button>}>{error}</Notice>}
        {promotions && (promotions.length === 0 ? <p>No hay promociones. Crea una para que recepción pueda venderla.</p>
          : <ul>{promotions.map(item => <PromotionItem key={item.id} promotion={item} onChanged={load} onSignedOut={onSignedOut} />)}</ul>)}
      </Panel>
  </div>;
}
