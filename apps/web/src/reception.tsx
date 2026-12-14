import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Notice } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, failureOf, useTask } from './api.js';
import { ExpiringPlans } from './expiring-plans.js';
import { ScanEntry } from './entry-scan.js';
import { Occupancy } from './occupancy.js';
import ReceptionCash from './reception-cash.js';
import { MemberPanel, RegisterMember, type Member } from './reception-member.js';
import type { Promotion } from './reception-utils.js';

export default function Reception({ admin, onSignedOut }: { admin: boolean; onSignedOut: () => void }) {
  const [dni, setDni] = useState('');
  const [member, setMember] = useState<Member | null>(null);
  const [unknownDni, setUnknownDni] = useState('');
  const [scanning, setScanning] = useState(false);
  const [revision, setRevision] = useState(0);
  const onEntry = () => setRevision(value => value + 1);
  const { busy, error, run } = useTask('find', onSignedOut);
  const [promotions, setPromotions] = useState<Promotion[]>([]);
  const loading = useTask('load', onSignedOut);
  const loadOffers = () => void loading.run(async () => {
    const offers = await api<{ promotions: Promotion[] }>('GET', '/promotions');
    setPromotions(offers.promotions.filter(item => item.status === 'active'));
  });
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { input.current?.focus(); loadOffers(); }, []);

  const clear = () => { setMember(null); setUnknownDni(''); setScanning(false); };
  const find = (event: FormEvent) => {
    event.preventDefault();
    clear();
    loadOffers();
    void run(async () => {
      try { setMember(await api<Member>('POST', '/members/lookups', { dni })); }
      catch (caught) {
        if (failureOf(caught)?.status !== 404) throw caught;
        setUnknownDni(dni);
      }
    });
  };
  return <>
    {!scanning && !member && <h1 className="sr-only">Recepción</h1>}
    {/* The DNI is the one loud element: every task at the desk starts here. */}
    <form className="rounded-lg bg-sand p-5 md:p-6" onSubmit={find}>
      <label htmlFor="rx-dni" className="font-medium">DNI del socio</label>
      <div className="mt-2 flex flex-wrap gap-3">
        <Input id="rx-dni" className="h-16 flex-[1_1_16rem] px-4 font-display text-4xl font-semibold tracking-wider tabular-nums placeholder:tracking-normal" ref={input} inputMode="numeric" autoComplete="off" required pattern="[0-9]{8}" maxLength={8}
          title="8 dígitos" placeholder="8 dígitos" readOnly={busy} value={dni}
          onChange={e => { setDni(e.target.value.replace(/\D/g, '')); clear(); }} />
        <Button className="h-16 px-8 text-lg max-sm:flex-1" disabled={busy}>Buscar socio</Button>
        <Button type="button" variant="outline" className="h-16 px-6 text-lg max-sm:flex-1" disabled={busy} onClick={() => { clear(); setDni(''); setScanning(true); }}>Escanear QR</Button>
      </div>
    </form>
    {error && <Notice kind="destructive">{error}</Notice>}
    {loading.error && <Notice kind="destructive" action={<Button type="button" variant="outline" onClick={loadOffers}>Cargar otra vez</Button>}>No se cargaron las promociones. {loading.error}</Notice>}
    {!admin && <Occupancy revision={revision} scanning={scanning} onSignedOut={onSignedOut} />}
    {!admin && !scanning && <ExpiringPlans onSignedOut={onSignedOut} opening={busy} onOpen={id => {
      clear();
      setDni('');
      void run(async () => setMember(await api<Member>('GET', `/members/${encodeURIComponent(id)}/summary`)));
    }} />}
    {scanning && <ScanEntry onEntry={onEntry} onClose={() => setScanning(false)} onSignedOut={onSignedOut} />}
    {unknownDni && <RegisterMember key={unknownDni} dni={unknownDni} onSignedOut={onSignedOut}
      onRegistered={created => { setUnknownDni(''); setMember(created); }} />}
    {member && <MemberPanel key={member.id} member={member} admin={admin}
      onEntry={onEntry} promotions={promotions} onSignedOut={onSignedOut} />}
    <div className="mt-6 border-b">
      <ReceptionCash onSignedOut={onSignedOut} />
    </div>
  </>;
}
