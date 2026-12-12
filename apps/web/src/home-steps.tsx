import { ArrowRight, Clock, CreditCard, IdCard, Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';
import './home-steps.css';

const steps = [
  { name: 'Ven con tu DNI', text: 'En recepción registramos tus datos.', note: 'Registro en recepción', Icon: IdCard },
  { name: 'Elige tu plan', text: 'Pagas ahí mismo y puedes entrenar ese día.', note: 'Efectivo · Yape · Plin', Icon: CreditCard },
  { name: 'Activa la app', text: 'Te damos un código para crear tu contraseña.', note: 'Código de activación', Icon: Smartphone }
];

export function Steps() {
  return <section id="empezar" aria-labelledby="empezar-titulo" className="steps-section relative overflow-hidden px-6 py-16 md:py-24">
    <div className="relative mx-auto max-w-6xl">
      <header className="mb-10 flex flex-col gap-6 md:mb-14 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="steps-label mb-2">Gym Galeno · Primeros pasos</p>
          <h2 id="empezar-titulo" className="text-4xl font-bold tracking-[-0.03em] md:text-5xl">Cómo empezar.</h2>
          <p className="steps-muted mt-3">De tu primera visita a la activación de la app.</p>
        </div>
        <p className="steps-pill"><Clock aria-hidden="true" size={14} strokeWidth={1.75} /> Entrena desde hoy</p>
      </header>
      <div aria-hidden="true" className="steps-timeline">{steps.map((step, index) => <span key={step.name} className={index === 2 ? 'steps-node steps-node-goal' : 'steps-node'}>0{index + 1}</span>)}</div>
      <ol className="grid gap-6 lg:grid-cols-3">{steps.map(({ name, text, note, Icon }, index) => <li key={name} className={index === 2 ? 'steps-card steps-card-goal' : 'steps-card'}>
        <div className="mb-6 flex items-center justify-between">
          <span className="steps-label tabular-nums text-sm" aria-hidden="true">0{index + 1}</span>
          <span className="steps-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.75} /></span>
        </div>
        <h3 className="text-xl font-bold">{name}</h3>
        <p className="steps-muted mt-2 text-sm">{text}</p>
        <p className="steps-pill mt-5 w-fit text-xs">{note}</p>
      </li>)}</ol>
      <div className="steps-bar mt-8">
        <p className="steps-muted text-sm">Empieza hoy mismo en recepción.</p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button asChild shape="pill" className="steps-primary"><a href="#ubicacion">Ver ubicación <ArrowRight aria-hidden="true" strokeWidth={1.75} /></a></Button>
          <Button asChild variant="outline" shape="pill" className="steps-secondary"><a href="#planes">Ver planes</a></Button>
        </div>
      </div>
    </div>
  </section>;
}
