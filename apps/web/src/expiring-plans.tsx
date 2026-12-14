import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api, failureOf } from './api.js';
import { day } from './dates.js';
import { planNames, type PlanCode } from './reception-utils.js';

type Page = {
  asOfDate: string;
  hasMore: boolean;
  plans: { memberId: string; memberName: string; planCode: PlanCode; endDateExclusive: string }[];
};

export function ExpiringPlans({ onSignedOut, onOpen, opening }: {
  onSignedOut: () => void; onOpen: (id: string) => void; opening: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [revision, refresh] = useState(0);
  const [result, setResult] = useState<{ page: number; data: Page } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let current = true;
    setError('');
    setResult(null);
    void api<Page>('GET', `/memberships/expiring?page=${page}`).then(data => {
      if (current) setResult({ page, data });
    }).catch(caught => {
      if (!current) return;
      const status = failureOf(caught)?.status;
      if (status === 401) onSignedOut();
      else setError(status === 403 ? 'No tienes acceso a los planes por vencer.' : 'No se pudieron cargar los planes por vencer.');
    });
    return () => { current = false; };
  }, [open, page, revision, onSignedOut]);

  const data = result?.page === page ? result.data : null;
  return <details className="rounded-lg border p-4" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary className="cursor-pointer font-semibold">Planes por vencer</summary>
    {open && <section aria-label="Planes por vencer" className="mt-3 grid gap-3">
      {error ? <p role="status">{error}</p> : !data ? <p role="status">Cargando planes por vencer…</p> :
        data.plans.length === 0 ? <p role="status">No hay planes por vencer en esta página.</p> :
        <ul className="grid gap-2">{data.plans.map(plan => <li key={plan.memberId} className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="link" disabled={opening} onClick={() => onOpen(plan.memberId)}>
            {plan.memberName}<span className="sr-only"> · Abrir ficha</span>
          </Button>
          <span>{planNames[plan.planCode]} · Ya no cubre desde el {day(plan.endDateExclusive)}</span>
        </li>)}</ul>}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="outline" onClick={() => refresh(value => value + 1)}>Actualizar planes</Button>
        <Button type="button" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Anterior</Button>
        <span role="status">Página {page}</span>
        <Button type="button" variant="outline" disabled={!data?.hasMore} onClick={() => setPage(page + 1)}>Siguiente</Button>
      </div>
    </section>}
  </details>;
}
