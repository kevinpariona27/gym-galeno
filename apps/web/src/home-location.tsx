import { useEffect, useState } from 'react';
import { ArrowRight, ExternalLink, MapPin, Clock } from 'lucide-react';
import './home-location.css';

const coordinates = '-13.1682048,-74.2166045';
const placeUrl = 'https://www.google.com/maps/place/Gym+Galeno/@-13.168203,-74.2175149,18z/data=!4m6!3m5!1s0x911287e3b7c68fad:0x29052ab46a473298!8m2!3d-13.1682048!4d-74.2166045!16s%2Fg%2F11wncg3z7z';
const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${coordinates}`;
const embedUrl = `https://maps.google.com/maps?q=Gym+Galeno&ll=${coordinates}&z=17&output=embed`;
// Location from the Gym Galeno Google Maps place; hours from its listing, confirmed by the owner.
const hours: [string, string][] = [['Lunes a viernes', '06:00 – 22:00'], ['Sábados', '06:30 – 22:00'], ['Domingos', 'Cerrado']];
const windows: Record<string, [number, number] | null> = { Mon: [360, 1320], Tue: [360, 1320], Wed: [360, 1320], Thu: [360, 1320], Fri: [360, 1320], Sat: [390, 1320], Sun: null };

function isOpen(now: Date) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Lima', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(now);
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
  const window = windows[part('weekday')];
  const minutes = Number(part('hour')) * 60 + Number(part('minute'));
  return !!window && minutes >= window[0] && minutes < window[1];
}

export function Location() {
  const [open, setOpen] = useState(() => isOpen(new Date()));
  useEffect(() => {
    const timer = window.setInterval(() => setOpen(isOpen(new Date())), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return <section id="ubicacion" aria-labelledby="ubicacion-titulo" className="location-section px-6 py-16 md:py-24">
    <div className="mx-auto grid max-w-6xl items-stretch gap-10 lg:grid-cols-12">
      <div className="flex min-w-0 flex-col gap-6 lg:col-span-5">
        <header>
          <p className="location-label mb-2">Ubicación · Ayacucho</p>
          <h2 id="ubicacion-titulo" className="text-4xl font-bold tracking-[-0.03em] md:text-5xl">Estamos en Ayacucho.</h2>
          <p className="location-muted mt-3 text-sm">Ven a entrenar hoy mismo. Encuéntranos en Jr. Basilio Auqui, cerca de la Av. Los Incas.</p>
        </header>
        <div className="location-card">
          <h3><MapPin aria-hidden="true" size={16} strokeWidth={1.75} /> Dirección</h3>
          <p className="font-semibold">Jr. Basilio Auqui, Ayacucho</p>
          <p className="location-muted text-xs">Cerca de la Av. Los Incas.</p>
          <a className="location-link" href={directionsUrl} target="_blank" rel="noopener noreferrer">Cómo llegar en Google Maps <ArrowRight aria-hidden="true" size={14} strokeWidth={1.75} /><span className="sr-only"> (abre una pestaña nueva)</span></a>
        </div>
        <div className="location-card">
          <div className="flex items-center justify-between gap-3">
            <h3><Clock aria-hidden="true" size={16} strokeWidth={1.75} /> Horario</h3>
            <span role="status" className={open ? 'location-badge location-open' : 'location-badge'}>{open ? 'Abierto ahora' : 'Cerrado ahora'}</span>
          </div>
          <dl className="location-hours">{hours.map(([day, time]) => <div key={day}><dt>{day}</dt><dd>{time}</dd></div>)}</dl>
        </div>
      </div>
      <div className="location-map lg:col-span-7">
        <iframe title="Mapa de la ubicación de Gym Galeno en Ayacucho" src={embedUrl} loading="lazy" referrerPolicy="no-referrer-when-downgrade" allowFullScreen />
        <a className="location-map-link" href={placeUrl} target="_blank" rel="noopener noreferrer"><ExternalLink aria-hidden="true" size={14} strokeWidth={1.75} /> Ver en Google Maps<span className="sr-only"> (abre una pestaña nueva)</span></a>
      </div>
    </div>
  </section>;
}
