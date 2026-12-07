import { useEffect, useState } from 'react';
import '@fontsource-variable/archivo/wdth.css';
import { api } from './api.js';
import { planFacts, publicNames, shortPrice, type CatalogPlan } from './home-utils.js';
import './home.css';

function Plate({ x, y, r, text }: { x: number; y: number; r: number; text: string }) {
  const id = `plate-${r}`;
  const at = r * 0.79;
  return <g transform={`translate(${x} ${y})`}>
    <circle r={r} className="iron" />
    <circle r={r * 0.93} className="ring" />
    <circle r={r * 0.64} className="iron" />
    <circle r={r * 0.24} className="ring" />
    <circle r={r * 0.09} className="hole" />
    <path id={id} d={`M ${-at} 0 A ${at} ${at} 0 0 1 ${at} 0 A ${at} ${at} 0 0 1 ${-at} 0`} fill="none" />
    <text className="mark" fontSize={r * 0.17} dominantBaseline="central">
      <textPath href={`#${id}`} startOffset="25%" textAnchor="middle">{text}</textPath></text>
    <text className="mark" fontSize={r * 0.17} dominantBaseline="central">
      <textPath href={`#${id}`} startOffset="75%" textAnchor="middle">{text}</textPath></text>
  </g>;
}

/** Drawn twice: in shade, then in sunlight masked to the shape of a window. A real photo can replace it. */
function Scene() {
  const room = <>
    <rect width="1440" height="820" className="wall" />
    <rect y="690" width="1440" height="130" className="floor" />
    <ellipse cx="1000" cy="737" rx="330" ry="20" className="shade" />
    <ellipse cx="1330" cy="727" rx="190" ry="14" className="shade" />
    <Plate x={1300} y={545} r={180} text="10 KG" />
    <Plate x={1010} y={436} r={300} text="GALENO" />
  </>;
  return <svg className="home-scene" viewBox="0 0 1440 820" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">
    <defs>
      <filter id="home-soft" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="3.5" /></filter>
      <linearGradient id="home-fade" x1="1" y1="0" x2=".1" y2="1">
        <stop stopColor="#fff" /><stop offset="1" stopColor="#fff" stopOpacity=".6" />
      </linearGradient>
      <mask id="home-window" maskUnits="userSpaceOnUse" x="0" y="0" width="1440" height="820">
        <g transform="matrix(1 .34 -.42 1 0 0)" filter="url(#home-soft)">
          <g>{[0, 1, 2].flatMap(column => [0, 1, 2].map(row => <rect key={`${column}${row}`} fill="url(#home-fade)"
            x={930 + column * 178} y={-260 + row * 236} width="160" height="218" opacity={1 - row * 0.1} />))}</g>
        </g>
      </mask>
    </defs>
    <g className="home-shade">{room}</g>
    <g className="home-sun" mask="url(#home-window)">{room}</g>
  </svg>;
}

const photos = ['La sala de pesas', 'Un entrenador con un socio', 'La entrada, vista desde la calle'];
const missing = [['Dirección', 'Calle, número y una referencia'], ['Horario', 'De lunes a viernes, sábados y domingos'], ['WhatsApp', 'Número del gym']];

export default function Home() {
  const [plans, setPlans] = useState<CatalogPlan[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    api<{ plans: CatalogPlan[] }>('GET', '/plans').then(answer => setPlans(answer.plans), () => setFailed(true));
  };
  useEffect(() => { document.title = 'Gym Galeno, en Ayacucho'; load(); }, []);
  const daily = plans?.find(plan => plan.code === 'daily');

  return <div className="home">
    <div className="home-hero">
      <Scene />
      <header>
        <strong>Gym Galeno</strong>
        <nav aria-label="Principal"><a href="#planes">Planes</a><a href="#ubicacion">Ubicación</a><a href="/">Soy socio</a></nav>
      </header>
      <div className="home-pitch">
        <h1>Entrena hoy<span>{daily ? `por ${shortPrice(daily.priceCentimos)}` : ' '}</span></h1>
        <p>Gym Galeno está en Ayacucho. Ven un día a probar o elige un plan por mes o por año.</p>
        <a className="home-action" href="#planes">Ver planes</a>
      </div>
    </div>

    <main>
      <section id="planes" className="home-plans" aria-labelledby="home-plans-title">
        <h2 id="home-plans-title">Elige cuánto cargar</h2>
        <p>Todos se pagan en recepción, con efectivo, Yape o Plin.</p>
        {failed && <p role="alert">No se cargaron los precios. <button type="button" onClick={load}>Cargar otra vez</button></p>}
        {!plans && !failed && <p role="status">Cargando precios…</p>}
        {plans && <ul>{plans.map(plan => <li key={plan.code}>
          <h3>{publicNames[plan.code]}</h3>
          <strong>{shortPrice(plan.priceCentimos)}</strong>
          {planFacts(plan).map(fact => <span key={fact}>{fact}</span>)}
        </li>)}</ul>}
      </section>

      <section className="home-photos" aria-labelledby="home-photos-title">
        <h2 id="home-photos-title">Conoce el gym</h2>
        {photos.map(photo => <div key={photo} className="home-missing"><strong>Falta una foto</strong><span>{photo}</span></div>)}
      </section>

      <section className="home-routine" aria-labelledby="home-routine-title">
        <div>
          <h2 id="home-routine-title">Tu rutina, en tu celular</h2>
          <p>Tu entrenador te asigna una rutina. Tú anotas el peso y las repeticiones de cada serie, y después ves cuánto avanzaste.</p>
          <p>Para entrar al gym, muestras el QR de la app en recepción.</p>
        </div>
        <table>
          <caption>Ejemplo de un día anotado: press de banca</caption>
          <thead><tr><th scope="col">Serie</th><th scope="col">Peso</th><th scope="col">Repeticiones</th></tr></thead>
          <tbody>{[['1', '40 kg', '12'], ['2', '50 kg', '10'], ['3', '55 kg', '8']].map(([set, weight, count]) =>
            <tr key={set}><th scope="row">{set}</th><td>{weight}</td><td>{count}</td></tr>)}</tbody>
        </table>
      </section>

      <section className="home-start" aria-labelledby="home-start-title">
        <h2 id="home-start-title">Cómo empezar</h2>
        <ol>
          <li><h3>Ven con tu DNI</h3><p>En recepción registramos tus datos.</p></li>
          <li><h3>Elige tu plan</h3><p>Pagas ahí mismo y puedes entrenar ese día.</p></li>
          <li><h3>Activa la app</h3><p>Te damos un código para crear tu contraseña.</p></li>
        </ol>
      </section>

      <section id="ubicacion" className="home-place" aria-labelledby="home-place-title">
        <h2 id="home-place-title">Estamos en Ayacucho</h2>
        <dl>{missing.map(([name, hint]) => <div key={name}><dt>{name}</dt><dd className="home-missing"><strong>Falta este dato</strong><span>{hint}</span></dd></div>)}</dl>
      </section>
    </main>
    <footer><strong>Gym Galeno</strong><a href="/">Soy socio</a><a href="/reception">Soy del personal</a></footer>
  </div>;
}
