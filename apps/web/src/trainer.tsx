import { useEffect, useRef, useState } from 'react';
import { Notice, Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { api, useTask } from './api.js';
import { StaffPage } from './staff-page.js';
import { TrainingOf, type AssignedMember } from './trainer-member.js';
import { Exercises, Templates, type Exercise, type Template } from './trainer-plans.js';

type Data = { trainerId: string; members: AssignedMember[]; exercises: Exercise[]; templates: Template[] };
const views = { members: 'Mis socios', templates: 'Plantillas', exercises: 'Ejercicios' };
type View = keyof typeof views;

function Training({ onSignedOut }: { onSignedOut: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [view, setView] = useState<View>('members');
  const [memberId, setMemberId] = useState('');
  const loading = useTask('load', onSignedOut);
  const load = () => loading.run(async () => {
    const [own, catalog, plans] = await Promise.all([
      api<{ trainerId: string; members: AssignedMember[] }>('GET', '/me/assigned-members'),
      api<{ exercises: Exercise[] }>('GET', '/exercises'), api<{ templates: Template[] }>('GET', '/training-templates')
    ]);
    setData({ ...own, ...catalog, ...plans });
  });
  useEffect(() => { void load(); }, []);
  const heading = useRef<HTMLHeadingElement>(null);
  const returning = useRef(false);
  useEffect(() => { if (returning.current) heading.current?.focus(); returning.current = memberId !== ''; }, [memberId]);
  const member = data?.members.find(item => item.id === memberId);
  const shared = { onChanged: load, onSignedOut };
  return <>
    <nav aria-label="Secciones" className="flex gap-6 border-b">{(Object.keys(views) as View[]).map(item =>
      <button key={item} type="button" aria-current={view === item ? 'page' : undefined} onClick={() => setView(item)}
        className="-mb-px min-h-12 cursor-pointer border-b-3 border-transparent font-medium text-muted-foreground hover:text-foreground aria-[current]:border-brand aria-[current]:text-foreground">{views[item]}</button>)}</nav>
    {loading.error && <Notice kind="destructive" action={<Button type="button" variant="outline" onClick={() => void load()}>Cargar otra vez</Button>}>{loading.error}</Notice>}
    {!data ? loading.busy && <p role="status">Cargando…</p> : <>
      {/* Hidden, not removed: a half-written plan survives a look at another section. */}
      <div hidden={view !== 'members'}>
        {member ? <TrainingOf key={member.id} member={member} exercises={data.exercises} templates={data.templates} onBack={() => { setMemberId(''); void load(); }} {...shared} />
          : <Panel>
            <div className="flex items-center justify-between gap-4"><h1 ref={heading} tabIndex={-1} className="text-4xl">Mis socios</h1>
              <Button type="button" variant="outline" disabled={loading.busy} onClick={() => void load()}>Actualizar</Button></div>
            {data.members.length === 0 ? <p>Todavía no tienes socios. Recepción o Administración te los asigna.</p>
              : <ul>{data.members.map(item => <li key={item.id} className="flex items-center justify-between gap-4 border-t border-divider py-3">
                <div className="min-w-0 wrap-anywhere"><strong>{item.name}</strong><p className="text-muted-foreground">{item.routineName ?? 'Sin rutina'}</p></div>
                <Button type="button" variant="outline" aria-label={`Abrir a ${item.name}`} onClick={() => setMemberId(item.id)}>Abrir</Button>
              </li>)}</ul>}
          </Panel>}
      </div>
      <div hidden={view !== 'templates'}><Templates templates={data.templates} trainerId={data.trainerId} exercises={data.exercises} {...shared} /></div>
      <div hidden={view !== 'exercises'}><Exercises exercises={data.exercises} {...shared} /></div>
    </>}
  </>;
}

export default function Trainer() {
  return <StaffPage name="Entrenamiento" probe="/me/assigned-members" className="max-w-6xl" links={[['/staff', 'Paneles']]}
    denied="Tu cuenta no es de entrenador. Cierra sesión para usar otra." offline="No se puede guardar hasta que vuelva.">
    {onSignedOut => <Training onSignedOut={onSignedOut} />}
  </StaffPage>;
}
