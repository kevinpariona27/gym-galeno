import { useEffect, useState, type FormEvent } from 'react';
import { Panel, Notice } from '@/components/app';
import { Button } from '@/components/ui/button';
import { api } from './api.js';

type Interval = { weekday: number; opensAt: string; closesAt: string };
type Schedule = { weeklyHours: Interval[]; closedDates: string[] };
const days = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export function OpeningHoursEditor() {
  const [schedule, setSchedule] = useState<Schedule | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [message, setMessage] = useState('');
  const [date, setDate] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    try { setSchedule((await api<{ schedule: Schedule | null }>('GET', '/opening-hours')).schedule); setLoaded(true); setMessage(''); }
    catch { setMessage('No se pudo consultar el horario. Inténtalo de nuevo.'); }
  }
  useEffect(() => { void load(); }, []);
  async function save(event: FormEvent) {
    event.preventDefault(); if (!schedule || busy) return;
    setBusy(true); setMessage('');
    try { await api('PUT', '/opening-hours', schedule); setMessage('Horario guardado.'); }
    catch { setMessage('No se pudo confirmar el guardado. Vuelve a consultar el horario antes de intentar otra vez.'); setLoaded(false); }
    finally { setBusy(false); }
  }
  return <Panel><h2 className="text-3xl">Horario de atención</h2>
    {message && <p role="status">{message}</p>}
    {!loaded ? <Button type="button" onClick={() => void load()}>Consultar horario</Button> : !schedule ? <><p>Aún no hay un horario configurado.</p><Button type="button" onClick={() => setSchedule({ weeklyHours: [], closedDates: [] })}>Configurar horario</Button></> :
    <form className="grid gap-4" onSubmit={event => void save(event)}>
      <p>Agrega intervalos para cada día. Para horarios que cruzan medianoche, divídelos en dos días. Puedes cerrar a las 24:00.</p>
      {days.map((day, index) => <fieldset key={day} className="grid gap-2"><legend className="font-semibold">{day}</legend>
        {schedule.weeklyHours.map((item, i) => item.weekday !== index + 1 ? null : <div key={i} className="flex flex-wrap items-end gap-2">
          <label>Apertura<input className="block border rounded p-2" required type="time" value={item.opensAt} onChange={e => setSchedule({ ...schedule, weeklyHours: schedule.weeklyHours.map((v, n) => n === i ? { ...v, opensAt: e.target.value } : v) })} /></label>
          <label>Cierre (HH:MM)<input className="block border rounded p-2" required pattern="([01][0-9]|2[0-3]):[0-5][0-9]|24:00" value={item.closesAt} onChange={e => setSchedule({ ...schedule, weeklyHours: schedule.weeklyHours.map((v, n) => n === i ? { ...v, closesAt: e.target.value } : v) })} /></label>
          <Button type="button" variant="outline" onClick={() => setSchedule({ ...schedule, weeklyHours: schedule.weeklyHours.filter((_, n) => n !== i) })}>Quitar intervalo</Button></div>)}
        <Button type="button" variant="outline" onClick={() => setSchedule({ ...schedule, weeklyHours: [...schedule.weeklyHours, { weekday: index + 1, opensAt: '', closesAt: '' }] })}>Agregar intervalo para {day}</Button>
      </fieldset>)}
      <h3 className="text-xl">Fechas de cierre</h3>
      {schedule.closedDates.map(d => <div key={d}>{d} <Button type="button" variant="outline" onClick={() => setSchedule({ ...schedule, closedDates: schedule.closedDates.filter(v => v !== d) })}>Quitar {d}</Button></div>)}
      <label>Fecha de cierre <input type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
      <Button type="button" variant="outline" disabled={!date || schedule.closedDates.includes(date)} onClick={() => { setSchedule({ ...schedule, closedDates: [...schedule.closedDates, date] }); setDate(''); }}>Agregar fecha</Button>
      <Button disabled={busy}>Guardar horario</Button>
    </form>}
  </Panel>;
}

export function OpeningHoursAdvisory() {
  const [status, setStatus] = useState('Consultando horario…');
  useEffect(() => {
    let active = true; let sequence = 0;
    const refresh = async () => { const current = ++sequence; try {
      const { warning } = await api<{ warning: 'closed_date' | 'outside_opening_hours' | null }>('GET', '/entry/opening-hours-advisory');
      if (active && current === sequence) setStatus(warning === 'closed_date' ? 'Aviso: hoy es una fecha de cierre.' : warning === 'outside_opening_hours' ? 'Aviso: estás fuera del horario de atención.' : 'Sin aviso de horario.');
    } catch { if (active && current === sequence) setStatus('No se pudo consultar el horario. Puedes continuar con la verificación de ingreso.'); } };
    void refresh(); const timer = window.setInterval(refresh, 30000);
    window.addEventListener('focus', refresh);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, []);
  return <Notice kind="warning"><span role="status">{status}</span></Notice>;
}
