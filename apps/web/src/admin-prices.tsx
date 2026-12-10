import { useEffect, useState, type FormEvent } from 'react';
import { Field, Notice, Panel, SolesInput } from '@/components/app';
import { Button } from '@/components/ui/button';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { api, uncertain, useTask } from './api.js';
import { publicNames, shortPrice, type CatalogPlan } from './home-utils.js';
import { catalogPricePreview, solesInput, type BasePlan } from './reception-utils.js';

const basePlans: BasePlan[] = ['daily', 'traveler', 'monthly'];

export function AdminPrices({ onSignedOut }: { onSignedOut: () => void }) {
  const [plans, setPlans] = useState<CatalogPlan[] | null>(null);
  const [selected, setSelected] = useState<BasePlan>('monthly');
  const [draft, setDraft] = useState<string | null>(null);
  const [saved, setSaved] = useState('');
  const { busy, error, run, clearError } = useTask('load', onSignedOut);
  const reload = async () => setPlans((await api<{ plans: CatalogPlan[] }>('GET', '/plans')).plans);
  useEffect(() => { void run(reload); }, []);
  const current = plans?.find(plan => plan.code === selected);
  const input = draft ?? (current ? solesInput(current.priceCentimos) : '');
  const preview = plans ? catalogPricePreview(plans, selected, input) : null;
  const amount = preview?.find(row => row.code === selected)?.nextCentimos;

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (amount === undefined || !current || amount === current.priceCentimos) return;
    setSaved('');
    void run(async () => {
      try {
        const result = await api<{ plans: CatalogPlan[] }>('PATCH', `/plans/${selected}/price`, { basePriceCentimos: amount });
        setPlans(result.plans);
        setDraft(null);
        setSaved(`Precio de ${publicNames[selected]} guardado.`);
      } catch (error) {
        // A lost answer can follow a successful write. Require a fresh catalog before editing again.
        if (uncertain(error)) {
          setPlans(null);
          setDraft(null);
        }
        throw error;
      }
    });
  };

  return <section aria-labelledby="admin-prices-title"><Panel>
    <h2 id="admin-prices-title" className="text-3xl">Precios de planes</h2>
    <p>El nuevo precio se aplica a las próximas ventas. Las ventas registradas conservan su importe.</p>
    {error && <Notice kind="destructive">{error}</Notice>}
    {saved && <Notice kind="success">{saved}</Notice>}
    {!plans && (busy ? <p role="status">Consultando precios…</p> : error && <Button type="button" variant="outline" onClick={() => void run(reload)}>Consultar precios vigentes</Button>)}
    {plans && <div className="grid items-start gap-6 md:grid-cols-2">
      <dl aria-label="Catálogo vigente" className="grid gap-2">
        {plans.map(plan => <div key={plan.code} className="flex flex-wrap justify-between gap-x-4 border-b border-divider pb-2">
          <dt>{publicNames[plan.code]}{(plan.code === 'quarterly' || plan.code === 'annual') && <span className="block text-sm text-muted-foreground">Derivado del Mensual</span>}</dt>
          <dd className="tabular-nums [overflow-wrap:anywhere]">{shortPrice(plan.priceCentimos)}</dd>
        </div>)}
      </dl>
      <form onSubmit={save} className="grid gap-3">
        <span id="admin-base-plan">Plan base</span>
        <RadioGroup aria-labelledby="admin-base-plan" className="flex flex-wrap gap-4" value={selected} disabled={busy} onValueChange={value => {
          const next = basePlans.find(code => code === value);
          if (next) { setSelected(next); setDraft(null); setSaved(''); clearError(); }
        }}>
          {basePlans.map(code => <label key={code} className="flex items-center gap-2">
            <RadioGroupItem value={code} />{publicNames[code]}
          </label>)}
        </RadioGroup>
        <Field label="Precio en soles">
          <SolesInput autoComplete="off" required disabled={busy}
            value={input} onChange={event => { setDraft(event.target.value); setSaved(''); clearError(); }}
            aria-invalid={draft !== null && amount === undefined} aria-describedby="admin-price-help" />
        </Field>
        <p id="admin-price-help" className="text-sm">{draft !== null && amount === undefined
          ? 'Ingresa un precio válido mayor que cero, con hasta dos decimales.'
          : 'Puedes usar coma o punto para los céntimos.'}</p>
        <div aria-live="polite">
          {preview && <dl aria-label="Vista previa de precios" className="grid gap-2">
            {preview.map(row => <div key={row.code}>
              <dt>{publicNames[row.code]}{row.fixedDiscountPercent > 0 && ` (−${row.fixedDiscountPercent} %)`}</dt>
              <dd className="tabular-nums [overflow-wrap:anywhere]">
                {shortPrice(row.previousCentimos)} → {shortPrice(row.nextCentimos)}
              </dd>
            </div>)}
          </dl>}
        </div>
        <Button disabled={busy || amount === undefined || !current || amount === current.priceCentimos}>Guardar precio</Button>
      </form>
    </div>}
  </Panel></section>;
}
