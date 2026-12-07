import { useEffect, useState, type FormEvent } from 'react';
import { Field, Notice, Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { api, failureOf, uncertain, useTask } from './api.js';

type Trainer = { id: string; name: string };
type Assignment = { trainerId: string | null; revision: number };

export function MemberTrainer({ memberId, onSignedOut }: { memberId: string; onSignedOut: () => void }) {
  const path = `/members/${encodeURIComponent(memberId)}/trainer-assignment`;
  const [trainers, setTrainers] = useState<Trainer[]>([]);
  const [current, setCurrent] = useState<Assignment | null>(null);
  const [choice, setChoice] = useState('');
  const [done, setDone] = useState('');
  const loading = useTask('load', onSignedOut);
  const saving = useTask('assignTrainer', onSignedOut);
  const show = (assignment: Assignment) => { setCurrent(assignment); setChoice(assignment.trainerId ?? ''); };
  const load = () => loading.run(async () => {
    const [list, assignment] = await Promise.all([api<{ trainers: Trainer[] }>('GET', '/trainers'), api<Assignment>('GET', path)]);
    setTrainers(list.trainers);
    show(assignment);
  });
  useEffect(() => { void load(); }, []);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setDone('');
    void saving.run(async () => {
      try { show(await api<Assignment>('PUT', path, { trainerId: choice || null, expectedRevision: current!.revision })); }
      catch (caught) {
        // Someone else changed it, or the answer was lost: show who is assigned now.
        if (failureOf(caught)?.status === 409 || uncertain(caught)) await load();
        throw caught;
      }
      setDone(choice ? `Entrenador asignado: ${trainers.find(item => item.id === choice)?.name}.` : 'El socio quedó sin entrenador.');
    });
  };
  return <form onSubmit={submit}><Panel>
    <h2 className="text-3xl">Entrenador</h2>
    {loading.busy && !current && <p role="status">Cargando entrenador…</p>}
    {loading.error && <Notice kind="destructive" action={<Button type="button" variant="outline" onClick={() => void load()}>Cargar otra vez</Button>}>{loading.error}</Notice>}
    {current && <>
      <Field label="Quién lo entrena"><NativeSelect value={choice} disabled={saving.busy} onChange={e => { setChoice(e.target.value); setDone(''); }}>
        <NativeSelectOption value="">Sin entrenador</NativeSelectOption>
        {trainers.map(item => <NativeSelectOption key={item.id} value={item.id}>{item.name}</NativeSelectOption>)}
      </NativeSelect></Field>
      {saving.error && <Notice kind="destructive">{saving.error}</Notice>}
      {done && <Notice kind="success">{done}</Notice>}
      <Button variant="outline" disabled={saving.busy || choice === (current.trainerId ?? '')}>Guardar entrenador</Button>
    </>}
  </Panel></form>;
}
