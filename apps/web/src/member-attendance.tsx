import { useEffect, useState } from 'react';
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { Notice, Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { api, failureOf } from './api.js';

type Calendar = { month: string; dates: string[]; currentStreak: number };
const monthLabel = new Intl.DateTimeFormat('es-PE', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const weekdays = [
  ['Lu', 'Lunes'], ['Ma', 'Martes'], ['Mi', 'Miércoles'], ['Ju', 'Jueves'],
  ['Vi', 'Viernes'], ['Sá', 'Sábado'], ['Do', 'Domingo']
];

function monthStart(month: string) {
  return new Date(`${month}-01T00:00:00Z`);
}

function shiftMonth(month: string, offset: number) {
  const start = monthStart(month);
  start.setUTCMonth(start.getUTCMonth() + offset);
  return start.toISOString().slice(0, 7);
}

function MonthGrid({ month, dates }: Pick<Calendar, 'month' | 'dates'>) {
  const start = monthStart(month);
  const leading = (start.getUTCDay() + 6) % 7;
  const end = new Date(start);
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  const days = end.getUTCDate();
  const confirmed = new Set(dates);
  return <table className="w-full table-fixed border-separate border-spacing-1 text-center text-sm" aria-labelledby="attendance-month">
    <thead>
      <tr>{weekdays.map(([short, full]) => <th key={short} scope="col" className="pb-1 font-medium text-muted-foreground">
        <span aria-hidden="true">{short}</span><span className="sr-only">{full}</span>
      </th>)}</tr>
    </thead>
    <tbody>{Array.from({ length: Math.ceil((leading + days) / 7) }, (_, week) => <tr key={week}>
      {weekdays.map(([short], weekday) => {
        const day = week * 7 + weekday - leading + 1;
        if (day < 1 || day > days) return <td key={short} />;
        const date = `${month}-${String(day).padStart(2, '0')}`;
        const attended = confirmed.has(date);
        return <td key={short} className={attended ? 'rounded-md bg-success-soft font-semibold text-success' : 'rounded-md bg-hover'}>
          <div className="flex min-h-10 flex-col items-center justify-center gap-0.5 py-1 sm:flex-row sm:gap-2">
            <time dateTime={date}>{day}</time>
            {attended && <><CheckIcon className="size-4" aria-hidden="true" /><span className="sr-only">Ingreso confirmado</span></>}
          </div>
        </td>;
      })}
    </tr>)}</tbody>
  </table>;
}

export function MemberAttendance({ onSignedOut }: { onSignedOut: () => void }) {
  const [month, setMonth] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Calendar | 'error' | 'signed-out' | null>(null);
  useEffect(() => {
    let ignore = false;
    const path = month ? `/me/attendance?month=${encodeURIComponent(month)}` : '/me/attendance';
    void api<Calendar>('GET', path).then(calendar => {
      if (!ignore) setResult(calendar);
    }, error => {
      if (!ignore) setResult(failureOf(error)?.status === 401 ? 'signed-out' : 'error');
    });
    return () => { ignore = true; };
  }, [month, attempt]);

  useEffect(() => {
    if (result === 'signed-out') onSignedOut();
  }, [result, onSignedOut]);

  const calendar = result && typeof result === 'object' ? result : null;
  const shownMonth = month ?? calendar?.month;
  function browse(offset: number) {
    if (!shownMonth) return;
    setResult(null);
    setMonth(shiftMonth(shownMonth, offset));
  }
  function refresh() {
    setResult(null);
    setAttempt(value => value + 1);
  }

  return <Panel id="member-attendance" role="region" aria-labelledby="attendance-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 id="attendance-title" className="text-3xl">Calendario de ingresos</h2>
      <Button type="button" variant="outline" onClick={refresh} disabled={!result}>Actualizar ingresos</Button>
    </div>
    {calendar && <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-md bg-sand px-4 py-3">
      <p className="font-medium">Racha actual</p>
      <p className="font-display text-2xl font-semibold">
        {calendar.currentStreak === 1 ? '1 día consecutivo' : `${calendar.currentStreak} días consecutivos`}
      </p>
    </div>}
    <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 text-center">
      <Button type="button" variant="outline" size="icon" aria-label="Mes anterior" onClick={() => browse(-1)}
        disabled={!shownMonth || shownMonth === '0001-01'}><ChevronLeftIcon aria-hidden="true" /></Button>
      <h3 id="attendance-month" className="text-xl capitalize" aria-live="polite">
        {shownMonth ? monthLabel.format(monthStart(shownMonth)) : 'Mes en Lima'}
      </h3>
      <Button type="button" variant="outline" size="icon" aria-label="Mes siguiente" onClick={() => browse(1)}
        disabled={!shownMonth || shownMonth === '9999-12'}><ChevronRightIcon aria-hidden="true" /></Button>
    </div>
    {calendar ? <>
      <MonthGrid month={calendar.month} dates={calendar.dates} />
      {calendar.dates.length ? <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <CheckIcon className="size-4 text-success" aria-hidden="true" /> Ingreso confirmado · hora de Lima
      </p> : <p role="status" className="text-sm text-muted-foreground">No tienes ingresos confirmados en este mes.</p>}
    </> : result === 'error' ? <Notice kind="destructive">No pudimos cargar tus ingresos. Usa «Actualizar ingresos» para volver a intentar.</Notice>
      : result === null && <p role="status" className="text-sm text-muted-foreground">Cargando ingresos…</p>}
  </Panel>;
}
