import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { api, failureOf, uncertain } from './api.js';
import { entryToken } from './entry-code.js';
import { Camera } from './entry-scan.js';

type Count = { occupied: number; capacity: number };

export function Occupancy({ revision, scanning, onSignedOut }: {
  revision: number; scanning: boolean; onSignedOut: () => void;
}) {
  const [count, setCount] = useState<Count | null>(null);
  const [failed, setFailed] = useState(false);
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState(false);
  const [camera, setCamera] = useState(false);
  const [dni, setDni] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const refresh = () => setReload(value => value + 1);

  useEffect(() => {
    let current = true;
    setCount(null);
    setFailed(false);
    void api<Count>('GET', '/entry/occupancy').then(result => {
      if (current) setCount(result);
    }).catch(error => {
      if (!current) return;
      if (failureOf(error)?.status === 401) onSignedOut();
      else setFailed(true);
    });
    return () => { current = false; };
  }, [revision, reload, onSignedOut]);

  useEffect(() => {
    if (scanning) { setOpen(false); setCamera(false); setDni(''); setMessage(''); }
  }, [scanning]);

  async function exit(body: { dni: string } | { token: string }) {
    if (busy) return;
    setBusy(true);
    setCamera(false);
    setMessage('');
    try {
      await api('POST', '/entry/exits', body);
      setDni('');
      setMessage('Salida registrada.');
    } catch (error) {
      if (failureOf(error)?.status === 401) { onSignedOut(); return; }
      setMessage(uncertain(error)
        ? 'No se pudo confirmar la salida. Verifica el aforo antes de volver a intentarlo.'
        : 'No se registró la salida. Verifica el DNI o usa un QR nuevo.');
    } finally {
      setBusy(false);
      refresh();
    }
  }

  return <section className="my-4 grid gap-3 rounded-lg border p-4" aria-labelledby="rx-occupancy">
    <div className="flex flex-wrap items-center gap-3">
      <h2 id="rx-occupancy" className="text-xl">Aforo</h2>
      <span role="status" className="mr-auto font-semibold tabular-nums">
        {count ? `${count.occupied} de ${count.capacity}${count.occupied === count.capacity ? ' · Completo' : ''}`
          : failed ? 'No se pudo actualizar el aforo.' : 'Consultando…'}
      </span>
      <Button type="button" variant="outline" onClick={refresh}>Actualizar aforo</Button>
      {!scanning && <Button type="button" variant="outline" aria-expanded={open} disabled={busy}
        onClick={() => { setOpen(!open); setCamera(false); setDni(''); setMessage(''); }}>
        {open ? 'Cerrar salida' : 'Registrar salida'}
      </Button>}
    </div>
    {open && !scanning && <>
      <form className="flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault();
        void exit({ dni });
      }}>
        <div className="min-w-0 flex-[1_1_12rem]">
          <label htmlFor="exit-dni">DNI para registrar salida</label>
          <Input id="exit-dni" inputMode="numeric" autoComplete="off" pattern="[0-9]{8}" maxLength={8}
            required disabled={busy} value={dni} onChange={event => {
              setDni(event.target.value.replace(/\D/g, '')); setCamera(false); setMessage('');
            }} />
        </div>
        <Button disabled={busy}>Registrar salida con DNI</Button>
        <Button type="button" disabled={busy} variant="outline"
          onClick={() => { setCamera(!camera); setDni(''); setMessage(''); }}>
          {camera ? 'Cerrar cámara de salida' : 'Leer QR de salida'}
        </Button>
      </form>
      {camera && <Camera hint="Muestra el QR del socio para registrar su salida." onText={text => {
        const token = entryToken(text);
        if (token) void exit({ token });
        else setMessage('El código no corresponde al gimnasio.');
      }} />}
    </>}
    <p role="status" className="empty:hidden">{busy ? 'Registrando salida…' : message}</p>
  </section>;
}
