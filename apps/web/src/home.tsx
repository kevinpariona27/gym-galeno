import { useEffect, useRef, useState } from 'react';
import { CircleAlertIcon, MenuIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '@/components/ui/carousel';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Table, TableBody, TableCaption, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { api } from './api.js';
import { planFacts, publicNames, shortPrice, type CatalogPlan } from './home-utils.js';
import { coachPhoto, gymPhotos, heroPhoto } from './photos.js';
import './theme.css';
import './home-motion.css';
import '@fontsource/barlow-condensed/latin-700.css';

const links = [['#planes', 'Planes'], ['#gym', 'El gym'], ['#empezar', 'Cómo empezar'], ['#ubicacion', 'Ubicación']];
const steps = [
  ['Ven con tu DNI', 'En recepción registramos tus datos.'],
  ['Elige tu plan', 'Pagas ahí mismo y puedes entrenar ese día.'],
  ['Activa la app', 'Te damos un código para crear tu contraseña.']
];
const missing = [
  ['Dirección', 'Calle, número y una referencia'],
  ['Horario', 'De lunes a viernes, sábados y domingos'],
  ['WhatsApp', 'Número del gym']
];
const wrap = 'mx-auto w-full max-w-[1240px] px-5 md:px-8';
const title = 'text-5xl font-bold md:text-6xl';

function Bar() {
  const menu = useRef<HTMLButtonElement>(null);
  return <header className="sticky top-0 z-40 border-b bg-background">
    <div className={`${wrap} flex h-16 items-center justify-between gap-6`}>
      <a href="#inicio" className="font-display text-3xl leading-none font-semibold">Gym Galeno</a>
      <nav aria-label="Principal" className="hidden items-center gap-8 md:flex">
        {links.map(([href, text]) => <a key={href} href={href} className="underline-offset-8 hover:underline">{text}</a>)}
        <Button asChild variant="outline"><a href="/socios">Soy socio</a></Button>
      </nav>
      <Sheet>
        <SheetTrigger asChild><Button ref={menu} variant="ghost" size="icon" className="-mr-2.5 md:hidden" aria-label="Abrir el menú"><MenuIcon aria-hidden="true" /></Button></SheetTrigger>
        {/* A plain focus() would scroll the page away from the section just chosen. */}
        <SheetContent onCloseAutoFocus={event => { event.preventDefault(); menu.current?.focus({ preventScroll: true }); }}>
          <SheetHeader className="p-5">
            <SheetTitle>Gym Galeno</SheetTitle>
            <SheetDescription className="sr-only">Secciones de la página</SheetDescription>
          </SheetHeader>
          <nav aria-label="Menú" className="grid px-5">
            {links.map(([href, text]) => <SheetClose key={href} asChild>
              <a href={href} className="border-b border-divider py-4 text-lg">{text}</a></SheetClose>)}
            <Button asChild size="lg" className="mt-8"><a href="/socios">Soy socio</a></Button>
          </nav>
        </SheetContent>
      </Sheet>
    </div>
  </header>;
}

export function Hero({ daily }: { daily: CatalogPlan | undefined }) {
  return <section id="inicio" aria-labelledby="inicio-titulo" className="bg-sand">
    <div className={`${wrap} grid items-center gap-8 pt-9 pb-5 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-10 md:py-12 lg:gap-16`}>
      <div className="min-w-0">
        <h1 id="inicio-titulo" className="text-[clamp(3.75rem,10vw,5.25rem)] leading-[.88] font-bold lg:text-[clamp(5.25rem,8vw,7.5rem)]">
          Hoy toca<br /> entrenar
        </h1>
        <p className="mt-5 max-w-[31ch] text-lg text-muted-foreground md:mt-7 lg:text-xl">Entrena en Ayacucho con una rutina que puedes seguir desde tu celular.</p>
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1 md:mt-8">
          <Button asChild size="lg" shape="pill"><a href="#planes">Ver planes</a></Button>
          <Button asChild variant="editorial-link"><a href="#gym">Conoce el gym</a></Button>
        </div>
        {daily && <p className="mt-3 text-sm text-muted-foreground">Desde <strong className="font-semibold text-foreground">{shortPrice(daily.priceCentimos)}</strong> por día</p>}
      </div>
      <figure className="min-w-0">
        <picture className="block aspect-[5/4] overflow-hidden rounded-xl bg-foreground">
          <source media="(max-width: 767px)" srcSet={heroPhoto.narrow} />
          <img src={heroPhoto.wide} alt="Una mujer entrena con una barra de pesas" fetchPriority="high" className="size-full object-cover object-center" />
        </picture>
        <figcaption className="mt-2 text-right text-sm text-muted-foreground">Foto de muestra</figcaption>
      </figure>
    </div>
  </section>;
}

export function Plans({ plans, failed, retry }: { plans: CatalogPlan[] | null; failed: boolean; retry: () => void }) {
  return <section id="planes" aria-labelledby="planes-titulo" className={`${wrap} py-20 md:py-28`}>
    <h2 id="planes-titulo" className={title}>Elige tu plan</h2>
    <p className="mt-4 text-lg text-muted-foreground">Todos se pagan en recepción, con efectivo, Yape o Plin.</p>
    <div className="mt-10">
      {failed && <Alert variant="destructive" className="max-w-xl">
        <CircleAlertIcon aria-hidden="true" />
        <AlertTitle>No se cargaron los precios</AlertTitle>
        <AlertDescription><p>Revisa tu conexión a internet.</p><Button variant="outline" className="mt-3" onClick={retry}>Cargar otra vez</Button></AlertDescription>
      </Alert>}
      {!plans && !failed && <p role="status">Cargando precios…</p>}
      {plans && <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{plans.map(plan => {
        const facts = planFacts(plan);
        return <li key={plan.code}><Card className="h-full gap-0 p-6 max-sm:grid max-sm:grid-cols-[1fr_auto] max-sm:items-center max-sm:gap-x-4 max-sm:p-5">
          <h3 className="text-2xl">{publicNames[plan.code]}</h3>
          <strong className="font-display text-5xl leading-none font-bold whitespace-nowrap tabular-nums max-sm:row-span-2 sm:mt-8">{shortPrice(plan.priceCentimos)}</strong>
          <p className="text-muted-foreground max-sm:mt-1 sm:mt-4">{facts.map(fact =>
            <span key={fact} className={`block ${fact.startsWith('Ahorras') ? 'font-medium text-brand' : ''}`}>{fact}</span>)}</p>
        </Card></li>;
      })}</ul>}
    </div>
  </section>;
}

export function Gym() {
  return <section id="gym" aria-labelledby="gym-titulo" className="overflow-hidden bg-sand py-20 md:py-28">
    <Carousel opts={{ align: 'start' }} aria-label="Fotos del gimnasio" className={wrap}>
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <h2 id="gym-titulo" className={title}>Conoce el gym</h2>
          <p className="mt-4 text-lg">Fotos de muestra: aquí irán las del gym.</p>
        </div>
        <div className="flex gap-2"><CarouselPrevious /><CarouselNext /></div>
      </div>
      <div className="mt-10 [&_[data-slot=carousel-content]]:overflow-visible">
        <CarouselContent>{gymPhotos.map(photo => <CarouselItem key={photo.src} className="basis-[88%] md:basis-[46%]">
          <img src={photo.src} alt={photo.alt} width="1100" height="825" loading="lazy" className="aspect-4/3 w-full rounded-xl object-cover" />
        </CarouselItem>)}</CarouselContent>
      </div>
    </Carousel>
  </section>;
}

function Routine() {
  return <section aria-labelledby="rutina-titulo" className={`${wrap} grid items-center gap-10 py-20 md:grid-cols-2 md:gap-16 md:py-28`}>
    <img src={coachPhoto.src} alt={coachPhoto.alt} width="1100" height="825" loading="lazy" className="aspect-4/3 w-full rounded-xl object-cover md:aspect-4/5" />
    <div>
      <h2 id="rutina-titulo" className={title}>Tu rutina, en tu celular</h2>
      <p className="mt-6 max-w-[52ch] text-lg">Tu entrenador te asigna una rutina. Tú anotas el peso y las repeticiones de cada serie, y después ves cuánto avanzaste.</p>
      <p className="mt-4 max-w-[52ch] text-lg">Para entrar al gym, muestras el QR de la app en recepción.</p>
      <div className="mt-10"><Table>
        <TableCaption className="text-left">Ejemplo de un día anotado: press de banca</TableCaption>
        <TableHeader><TableRow><TableHead scope="col">Serie</TableHead><TableHead scope="col">Peso</TableHead><TableHead scope="col">Repeticiones</TableHead></TableRow></TableHeader>
        <TableBody>{[['1', '40 kg', '12'], ['2', '50 kg', '10'], ['3', '55 kg', '8']].map(([set, weight, count]) =>
          <TableRow key={set}><TableCell>{set}</TableCell><TableCell>{weight}</TableCell><TableCell>{count}</TableCell></TableRow>)}</TableBody>
      </Table></div>
    </div>
  </section>;
}

export default function Home() {
  const [plans, setPlans] = useState<CatalogPlan[] | null>(null);
  const [failed, setFailed] = useState(false);
  const load = () => {
    setFailed(false);
    api<{ plans: CatalogPlan[] }>('GET', '/plans').then(answer => setPlans(answer.plans), () => setFailed(true));
  };
  const pendingGymAnchor = useRef(window.location.hash === '#gym');
  useEffect(() => { document.title = 'Gym Galeno, en Ayacucho'; load(); }, []);
  useEffect(() => {
    if (!pendingGymAnchor.current || (!plans && !failed)) return;
    pendingGymAnchor.current = false;
    if (window.location.hash === '#gym') document.getElementById('gym')?.scrollIntoView();
  }, [plans, failed]);

  return <>
    <a href="#contenido-principal" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:font-medium focus:text-foreground focus:outline-2 focus:outline-offset-2 focus:outline-ring">Saltar al contenido</a>
    <Bar />
    <main id="contenido-principal" tabIndex={-1}>
      <Hero daily={plans?.find(plan => plan.code === 'daily')} />
      <Plans plans={plans} failed={failed} retry={load} />
      <Gym />
      <Routine />
      <section id="empezar" aria-labelledby="empezar-titulo" className={`${wrap} pb-20 md:pb-28`}>
        <h2 id="empezar-titulo" className={title}>Cómo empezar</h2>
        <ol className="mt-10 grid gap-8 md:grid-cols-3">{steps.map(([name, text], index) => <li key={name} className="border-t pt-5">
          <h3 className="text-3xl">{index + 1}. {name}</h3><p className="mt-3 text-lg text-muted-foreground">{text}</p></li>)}</ol>
      </section>
      <section id="ubicacion" aria-labelledby="ubicacion-titulo" className="bg-sand py-20 md:py-28">
        <div className={wrap}>
          <h2 id="ubicacion-titulo" className={title}>Estamos en Ayacucho</h2>
          <dl className="mt-10 grid gap-4 md:grid-cols-3">{missing.map(([name, hint]) =>
            <div key={name} className="rounded-lg border border-dashed p-6">
              <dt className="font-display text-2xl leading-none font-semibold">{name}</dt>
              <dd className="mt-4"><strong className="block font-medium">Falta este dato</strong>{hint}</dd>
            </div>)}</dl>
        </div>
      </section>
    </main>
    <footer className="border-t">
      <div className={`${wrap} flex flex-wrap items-center gap-x-8 gap-y-4 py-10`}>
        <strong className="mr-auto font-display text-3xl leading-none font-semibold">Gym Galeno</strong>
        <Button asChild variant="editorial-link"><a href="/socios">Soy socio</a></Button>
        <Button asChild variant="editorial-link"><a href="/staff">Soy del personal</a></Button>
        <Button asChild variant="editorial-link"><a href="/api-docs">Documentación de la API</a></Button>
      </div>
    </footer>
  </>;
}
