import { useState } from 'react';
import { api, useTask } from './api.js';

const longestSide = 800;
/** Phone photos exceed the upload limit. Redrawing also drops the location stored in the file. */
async function shrink(file: File): Promise<Blob | null> {
  const image = await createImageBitmap(file).catch(() => null);
  if (!image) return null;
  const scale = Math.min(1, longestSide / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
}

export function EntryPhoto({ memberId, initial, onSignedOut }: { memberId: string; initial: boolean; onSignedOut: () => void }) {
  const [saved, setSaved] = useState(initial);
  const [message, setMessage] = useState('');
  const [unreadable, setUnreadable] = useState(false);
  const { busy, error, run } = useTask('photo', onSignedOut);
  const choose = (file: File) => {
    setMessage('');
    setUnreadable(false);
    void run(async () => {
      const photo = await shrink(file);
      if (!photo) { setUnreadable(true); return; }
      await api('PUT', `/members/${encodeURIComponent(memberId)}/photo`, photo);
      setSaved(true);
      setMessage('Photo saved.');
    });
  };
  return <div className="rx-photo">
    <label>{saved ? 'Replace entry photo' : 'Add entry photo (needed to enter with QR)'}
      <input type="file" accept="image/*" disabled={busy} onChange={event => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) choose(file);
      }} /></label>
    {busy && <p role="status">Saving photo…</p>}
    {message && <p className="notice" role="status">{message}</p>}
    {(error || unreadable) && <p className="alert" role="alert">{error || 'This browser cannot open that file. Choose a JPEG or PNG photo.'}</p>}
  </div>;
}
