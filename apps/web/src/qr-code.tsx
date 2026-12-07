import { qrModules } from './entry-code.js';

/** Blank modules around the code that cameras need to find it. */
const quiet = 4;

export function QrCode({ text, label }: { text: string; label: string }) {
  const modules = qrModules(text);
  const side = modules.length + quiet * 2;
  return <svg viewBox={`0 0 ${side} ${side}`} role="img" aria-label={label} className="w-full max-w-85 rounded-lg border" shapeRendering="crispEdges">
    <rect width={side} height={side} fill="#fff" />
    <path d={modules.flatMap((row, y) => row.map((dark, x) => dark ? `M${x + quiet} ${y + quiet}h1v1h-1z` : '')).join('')} fill="#000" />
  </svg>;
}
