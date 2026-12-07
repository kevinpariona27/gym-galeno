import { useEffect, useRef, useState } from 'react';
import { api, request, uncertain, useTask } from './api.js';
import { entryToken } from './entry-code.js';

type Check = { checkId: string; name: string };
const confirmEntry = (checkId: string) =>
  api('POST', `/entry/checks/${encodeURIComponent(checkId)}/confirmation`, { physicalIdentityConfirmed: true });

/** Reads entry codes until unmounted. `onText` decides what to do with each one. */
function Camera({ hint, onText }: { hint: string; onText: (text: string) => void }) {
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
        const [{ default: { default: jsQR } }, opened] = await Promise.all([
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
  return problem ? <p className="alert" role="alert">{problem}</p>
    : <><p role="status">{hint}</p><video ref={video} className="rx-camera" muted playsInline aria-label="Vista de la cámara" /></>;
}

export function ScanEntry({ onClose, onSignedOut }: { onClose: () => void; onSignedOut: () => void }) {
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
    setEntered(current.name);
    setCheck(null);
  });
  const error = scan.error || enter.error;
  return <section className="rx-panel rx-scan" aria-labelledby="rx-scan-title">
    <div className="section-heading">
      <h1 id="rx-scan-title">Escanear QR de ingreso</h1>
      <button type="button" className="secondary" onClick={onClose}>Cerrar lector</button>
    </div>
    {entered && <p className="notice rx-entered" role="status">{entered} puede entrar.</p>}
    {error && <p className="alert" role="alert">{error}</p>}
    {check ? <div className="rx-identity">
      <img src={check.photo} alt={`Foto de ${check.name}`} />
      <div>
        <h2>{check.name}</h2>
        <p>Compara la foto con la persona que tienes delante.</p>
        <button type="button" disabled={enter.busy} onClick={() => void letIn(check)}>Es la misma persona, puede entrar</button>
        <button type="button" className="secondary" disabled={enter.busy} onClick={() => setCheck(null)}>No es la misma persona</button>
      </div>
    </div> : <Camera onText={read}
      hint={scan.busy ? 'Revisando…' : strange ? 'Ese código no es de ingreso al gym.' : 'Pon el QR del socio frente a la cámara.'} />}
  </section>;
}

export function DniEntry({ dni, name, onSignedOut }: { dni: string; name: string; onSignedOut: () => void }) {
  const [compared, setCompared] = useState(false);
  const [entered, setEntered] = useState(false);
  const { busy, error, run } = useTask('enter', onSignedOut);
  return <form className="rx-entry" onSubmit={event => {
    event.preventDefault();
    void run(async () => {
      const { checkId } = await api<Check>('POST', '/entry/dni-lookups', { dni });
      await confirmEntry(checkId);
      setEntered(true);
    });
  }}>
    {entered ? <p className="notice rx-entered" role="status">{name} puede entrar.</p> : <>
      <label className="rx-check"><input type="checkbox" required checked={compared} onChange={e => setCompared(e.target.checked)} />
        Comparé el DNI original con la persona.</label>
      {error && <p className="alert" role="alert">{error}</p>}
      <button disabled={busy}>Registrar ingreso con DNI</button>
    </>}
  </form>;
}
