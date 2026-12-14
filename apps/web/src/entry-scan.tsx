import { useEffect, useRef, useState } from 'react';
import { CheckField, Notice, Panel } from '@/components/app';
import { Button } from '@/components/ui/button';
import { api, request, uncertain, useTask } from './api.js';
import { OpeningHoursAdvisory } from './opening-hours.js';
import { entryToken } from './entry-code.js';

type Check = { checkId: string; name: string };
const confirmEntry = (checkId: string) =>
  api('POST', `/entry/checks/${encodeURIComponent(checkId)}/confirmation`, { physicalIdentityConfirmed: true });

/** Reads entry codes until unmounted. `onText` decides what to do with each one. */
export function Camera({ hint, onText }: { hint: string; onText: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const latest = useRef(onText);
  latest.current = onText;
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let stopped = false;
    let timer = 0;
    let stream: MediaStream | undefined;
    const stop = () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach(track => track.stop()); };
    void (async () => {
      try {
        const [{ default: jsQR }, opened] = await Promise.all([
          import('jsqr'), navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } }).then(found => stream = found)
        ]);
        if (stopped) { stop(); return; }
        const view = video.current!;
        view.srcObject = opened;
        await view.play();
        const canvas = document.createElement('canvas');
        const context = canvas.getContext('2d', { willReadFrequently: true })!;
        const read = () => {
          if (stopped) return;
          if (view.videoWidth > 0) {
            const scale = Math.min(1, 640 / Math.max(view.videoWidth, view.videoHeight));
            canvas.width = Math.round(view.videoWidth * scale);
            canvas.height = Math.round(view.videoHeight * scale);
            context.drawImage(view, 0, 0, canvas.width, canvas.height);
            const found = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
            if (found) latest.current(found.data);
          }
          timer = window.setTimeout(read, 150);
        };
        read();
      } catch {
        if (stopped) return;
        stop();
        setProblem('No se pudo abrir la cámara. Permítela en el navegador y abre el lector otra vez. También puedes buscar al socio por DNI.');
      }
    })();
    return stop;
  }, []);
  return problem ? <Notice kind="destructive">{problem}</Notice>
    : <><p role="status">{hint}</p><video ref={video} className="aspect-4/3 w-full max-w-xl rounded-xl bg-foreground object-cover" muted playsInline aria-label="Vista de la cámara" /></>;
}

export function ScanEntry({ onClose, onEntry, onSignedOut }: { onClose: () => void; onEntry: () => void; onSignedOut: () => void }) {
  const [check, setCheck] = useState<Check & { photo: string } | null>(null);
  const [entered, setEntered] = useState('');
  const [strange, setStrange] = useState(false);
  // A code works once, and the camera keeps seeing it after it was sent.
  const sent = useRef('');
  const scan = useTask('scan', onSignedOut);
  const enter = useTask('enter', onSignedOut);
  useEffect(() => () => { if (check) URL.revokeObjectURL(check.photo); }, [check]);

  const read = (text: string) => {
    const token = entryToken(text);
    setStrange(!token);
    if (!token || token === sent.current) return;
    sent.current = token;
    setEntered('');
    enter.clearError();
    void scan.run(async () => {
      const found = await api<Check>('POST', '/entry/qr-scans', { token });
      const photo = await (await request('POST', `/entry/checks/${encodeURIComponent(found.checkId)}/photo`)).blob();
      setCheck({ ...found, photo: URL.createObjectURL(photo) });
    });
  };
  const letIn = (current: Check) => enter.run(async () => {
    try { await confirmEntry(current.checkId); }
    catch (error) { if (!uncertain(error)) setCheck(null); throw error; }
    onEntry();
    setEntered(current.name);
    setCheck(null);
  });
  const error = scan.error || enter.error;
  return <Panel role="region" aria-labelledby="rx-scan-title">
    <div className="flex flex-wrap items-center justify-between gap-4">
      <h1 id="rx-scan-title" className="text-4xl">Escanear QR de ingreso</h1>
      <Button type="button" variant="outline" onClick={onClose}>Cerrar lector</Button>
    </div>
    {entered && <Notice kind="success"><strong className="text-xl">{entered} puede entrar.</strong></Notice>}
    {error && <Notice kind="destructive">{error}</Notice>}
    {check ? <div className="flex flex-wrap gap-6">
      <img className="aspect-square w-full max-w-80 rounded-xl border bg-sand object-contain" src={check.photo} alt={`Foto de ${check.name}`} />
      <div className="grid flex-[1_1_16rem] content-start gap-4">
        <h2 className="text-4xl">{check.name}</h2>
        <p>Compara la foto con la persona que tienes delante.</p>
        <OpeningHoursAdvisory />
        <Button type="button" className="h-auto min-h-14 py-2 text-lg whitespace-normal" disabled={enter.busy} onClick={() => void letIn(check)}>Es la misma persona, puede entrar</Button>
        <Button type="button" variant="outline" className="h-14 text-lg" disabled={enter.busy} onClick={() => setCheck(null)}>No es la misma persona</Button>
      </div>
    </div> : <Camera onText={read}
      hint={scan.busy ? 'Revisando…' : strange ? 'Ese código no es de ingreso al gym.' : 'Pon el QR del socio frente a la cámara.'} />}
  </Panel>;
}

export function DniEntry({ dni, name, onEntry, onSignedOut }: { dni: string; name: string; onEntry: () => void; onSignedOut: () => void }) {
  const [compared, setCompared] = useState(false);
  const [entered, setEntered] = useState(false);
  const { busy, error, run } = useTask('enter', onSignedOut);
  return <form className="grid flex-[0_1_25rem] content-start gap-4" onSubmit={event => {
    event.preventDefault();
    void run(async () => {
      const { checkId } = await api<Check>('POST', '/entry/dni-lookups', { dni });
      await confirmEntry(checkId);
      onEntry();
      setEntered(true);
    });
  }}>
    {entered ? <Notice kind="success"><strong className="text-xl">{name} puede entrar.</strong></Notice> : <>
      <OpeningHoursAdvisory />
      <CheckField checked={compared} onChange={setCompared}>
        Comparé el DNI original con la persona.</CheckField>
      {error && <Notice kind="destructive">{error}</Notice>}
      <Button className="h-14 text-lg" disabled={busy}>Registrar ingreso con DNI</Button>
    </>}
  </form>;
}
