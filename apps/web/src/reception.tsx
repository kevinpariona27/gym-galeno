import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Notice } from '@/components/app';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, failureOf, useTask } from './api.js';
import { ScanEntry } from './entry-scan.js';
import ReceptionCash from './reception-cash.js';
import { MemberPanel, RegisterMember, type Member } from './reception-member.js';
import ReceptionPromotions from './reception-promotions.js';
import type { Promotion } from './reception-utils.js';
import { StaffPage } from './staff-page.js';

function Desk({ onSignedOut }: { onSignedOut: () => void }) {
  const [dni, setDni] = useState('');
  const [member, setMember] = useState<Member | null>(null);
  const [unknownDni, setUnknownDni] = useState('');
  const [scanning, setScanning] = useState(false);
  const { busy, error, run } = useTask('find', onSignedOut);
  const [offers, setOffers] = useState<{ canManage: boolean; promotions: Promotion[] }>({ canManage: false, promotions: [] });
  const loading = useTask('load', onSignedOut);
  const loadOffers = () => void loading.run(async () => setOffers(await api('GET', '/promotions')));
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
    {scanning && <ScanEntry onClose={() => setScanning(false)} onSignedOut={onSignedOut} />}
    {unknownDni && <RegisterMember key={unknownDni} dni={unknownDni} onSignedOut={onSignedOut}
      onRegistered={created => { setUnknownDni(''); setMember(created); }} />}
    {member && <MemberPanel key={member.id} member={member} admin={offers.canManage}
      promotions={offers.promotions.filter(item => item.status === 'active')} onSignedOut={onSignedOut} />}
    <div className="mt-6 border-b">
      <ReceptionCash onSignedOut={onSignedOut} />
      {offers.canManage && <ReceptionPromotions promotions={offers.promotions} onChanged={loadOffers} onSignedOut={onSignedOut} />}
      {offers.canManage && <a href="/admin" className="block border-t py-5 font-display text-2xl leading-none font-semibold underline-offset-8 hover:underline">Cuentas del personal</a>}
    </div>
  </>;
}

export default function Reception() {
  return <StaffPage name="Recepción" probe="/trainers" className="max-w-6xl" density="compact"
    links={[['/staff', 'Paneles']]} denied="Tu cuenta no atiende en recepción. Cierra sesión para usar otra."
    offline="No se puede registrar, vender, cobrar ni dejar entrar hasta que vuelva.">
    {onSignedOut => <Desk onSignedOut={onSignedOut} />}
  </StaffPage>;
}
