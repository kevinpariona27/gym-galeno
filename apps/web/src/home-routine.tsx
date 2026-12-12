import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight, Check, QrCode, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import './home-routine.css';

const motionQuery = '(prefers-reduced-motion: reduce)';
const steps = [
  ['Rutina asignada', 'Tu entrenador carga tu plan semanal en tu perfil.'],
  ['Registra tus cargas', 'Anota peso y repeticiones y mira tu avance.'],
  ['Acceso con QR', 'Muestra tu pase digital en recepción.'],
] as const;
const series = ['40 kg × 12', '50 kg × 10', '55 kg × 8'];

export function Routine() {
  const [active, setActive] = useState(1);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [reduced, setReduced] = useState(() => matchMedia(motionQuery).matches);
  const rotating = !paused && !hovered && !focused && !reduced;

  useEffect(() => {
    const motion = matchMedia(motionQuery);
    const update = () => setReduced(motion.matches);
    motion.addEventListener('change', update);
    return () => motion.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!rotating) return;
    const timer = window.setInterval(() => setActive(step => (step + 1) % steps.length), 5000);
    return () => window.clearInterval(timer);
  }, [rotating]);

  return <section className="routine-preview px-6 py-20 lg:py-28" aria-labelledby="rutina-titulo" data-paused={paused || reduced}>
    <div className="mx-auto grid max-w-6xl min-w-0 items-center gap-12 lg:grid-cols-2 lg:gap-14">
      <div className="min-w-0">
        <p className="routine-label mb-3">Gym Galeno · App &amp; acceso</p>
        <h2 id="rutina-titulo" className="mb-8 text-4xl font-bold tracking-[-0.03em] md:text-5xl">Tu rutina, en tu celular.</h2>
        <ol className="routine-steps" onPointerEnter={event => { if (event.pointerType === 'mouse') setHovered(true); }} onPointerLeave={() => setHovered(false)} onFocus={() => setFocused(true)} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
          {steps.map(([title, description], index) => <li key={title} className="routine-step" style={{ gridRow: index + 1 }}>
            <button type="button" aria-pressed={active === index} aria-controls="routine-screen" onClick={() => { setPaused(true); setActive(index); }}>
              <span className="flex items-center justify-between gap-2 font-semibold">0{index + 1} · {title}{active === index && <Check aria-hidden="true" size={16} strokeWidth={1.75} />}</span>
              <span className="routine-muted mt-1 block text-sm">{description}</span>
            </button>
          </li>)}
        </ol>
        {!reduced && <button type="button" className="routine-toggle mt-4 ml-7 text-sm" onClick={() => setPaused(value => !value)}>{paused ? 'Reanudar animaciones' : 'Pausar animaciones'}</button>}
        <div className="mt-8 flex flex-wrap gap-3">
          <Button asChild shape="pill" size="lg" className="routine-primary"><a href="/socios">Abrir aplicación <ArrowRight aria-hidden="true" strokeWidth={1.75} /></a></Button>
          <Button asChild variant="outline" shape="pill" size="lg" className="routine-secondary"><a href="#empezar">Ver cómo funciona <ArrowUpRight aria-hidden="true" strokeWidth={1.75} /></a></Button>
        </div>
      </div>
      <div className="routine-stage" aria-label="Vista ilustrativa de la aplicación">
        <div className="routine-phone">
          <div className="routine-island" aria-hidden="true" />
          <div id="routine-screen" aria-live={paused ? 'polite' : 'off'}>
            <div key={active} className="routine-screen-content">
              <p className="routine-label mb-4">Gym Galeno · Tu rutina</p>
              {active === 0 && <><h3>Tu semana</h3><ul className="routine-series"><li>Lunes · Tren superior</li><li>Miércoles · Tren inferior</li><li>Viernes · Cuerpo completo</li></ul></>}
              {active === 1 && <><h3>Press de banca</h3><ul className="routine-series">{series.map((value, index) => <li key={value} style={{ animationDelay: `${index * 120}ms` }}><span>Serie {index + 1} · {value}</span><Check aria-hidden="true" size={15} strokeWidth={1.75} /></li>)}</ul></>}
              {active === 2 && <><h3>Pase digital</h3><div className="routine-qr mx-auto my-6"><QrCode size="100%" strokeWidth={1.75} aria-hidden="true" /></div><p className="routine-muted text-sm">Ejemplo visual. No válido para ingresar.</p></>}
            </div>
          </div>
          <div className="routine-phone-bar" aria-hidden="true" />
        </div>
        <aside className="routine-widget routine-progress">
          <p><Sparkles aria-hidden="true" size={15} strokeWidth={1.75} /> +12% progreso</p>
          <svg viewBox="0 0 144 66" aria-hidden="true"><defs><linearGradient id="routine-chart-fill" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="currentColor" stopOpacity=".25" /><stop offset="1" stopColor="currentColor" stopOpacity="0" /></linearGradient></defs><path fill="url(#routine-chart-fill)" d="M4 57 Q27 31 43 44 T76 32 T109 29 T140 8 V66 H4Z" /><path className="routine-trend" pathLength="1" fill="none" stroke="currentColor" strokeWidth="2" d="M4 57 Q27 31 43 44 T76 32 T109 29 T140 8" /><circle cx="140" cy="8" r="3" fill="currentColor" /></svg>
          <span className="routine-muted text-xs">Ejemplo</span>
        </aside>
        <aside className="routine-widget routine-access">
          <p><QrCode aria-hidden="true" size={15} strokeWidth={1.75} /> Acceso QR · Recepción</p>
          <div className="routine-qr mx-auto mt-2" aria-hidden="true"><QrCode size="100%" strokeWidth={1.75} /><span className="routine-scan" /></div>
        </aside>
      </div>
    </div>
  </section>;
}
