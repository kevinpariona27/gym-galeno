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
const title = 'text-5xl md:text-6xl';

function Bar() {
  const menu = useRef<HTMLButtonElement>(null);
  return <header className="sticky top-0 z-40 border-b bg-background">
    <div className={`${wrap} flex h-16 items-center justify-between gap-6`}>
      <a href="#inicio" className="font-display text-3xl leading-none font-semibold">Gym Galeno</a>
      <nav aria-label="Principal" className="hidden items-center gap-8 md:flex">
        {links.map(([href, text]) => <a key={href} href={href} className="underline-offset-8 hover:underline">{text}</a>)}
        <Button asChild variant="outline"><a href="/">Soy socio</a></Button>
      </nav>
      <Sheet>
        <SheetTrigger asChild><Button ref={menu} variant="ghost" size="icon" className="-mr-2.5 md:hidden" aria-label="Abrir el menú"><MenuIcon /></Button></SheetTrigger>
        {/* A plain focus() would scroll the page away from the section just chosen. */}
        <SheetContent onCloseAutoFocus={event => { event.preventDefault(); menu.current?.focus({ preventScroll: true }); }}>
          <SheetHeader className="p-5">
            <SheetTitle>Gym Galeno</SheetTitle>
            <SheetDescription className="sr-only">Secciones de la página</SheetDescription>
          </SheetHeader>
          <nav aria-label="Menú" className="grid px-5">
            {links.map(([href, text]) => <SheetClose key={href} asChild>
              <a href={href} className="border-b border-divider py-4 text-lg">{text}</a></SheetClose>)}
            <Button asChild size="lg" className="mt-8"><a href="/">Soy socio</a></Button>
          </nav>
        </SheetContent>
      </Sheet>
    </div>
  </header>;
}

function Hero({ daily }: { daily: CatalogPlan | undefined }) {
  return <section id="inicio" className="relative isolate flex min-h-[min(46rem,calc(100svh-7rem))] items-end bg-foreground text-white">
    <picture>
      <source media="(max-width: 700px)" srcSet={heroPhoto.narrow} />
      <img src={heroPhoto.wide} alt="" fetchPriority="high" className="absolute inset-0 -z-20 size-full object-cover" />
    </picture>
    <div className="absolute inset-0 -z-10 bg-linear-to-t from-black/85 via-black/45 via-45% to-transparent to-80%" />
    <div className={`${wrap} pt-72 pb-12 md:pb-16`}>
      <h1 className="max-w-[9ch] text-[clamp(4.25rem,10vw,8.5rem)] leading-[.88]">Hoy toca entrenar</h1>
      <p className="mt-5 min-h-8 text-xl">{daily ? `Desde ${shortPrice(daily.priceCentimos)} el día, en Ayacucho` : 'En Ayacucho'}</p>
      <Button asChild size="lg" className="mt-7 bg-background text-foreground hover:bg-sand focus-visible:outline-white"><a href="#planes">Ver planes</a></Button>
    </div>
  </section>;
}

function Plans({ plans, failed, retry }: { plans: CatalogPlan[] | null; failed: boolean; retry: () => void }) {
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
          <strong className="font-display text-5xl leading-none font-semibold whitespace-nowrap tabular-nums max-sm:row-span-2 sm:mt-8">{shortPrice(plan.priceCentimos)}</strong>
          <p className="text-muted-foreground max-sm:mt-1 sm:mt-4">{facts.map(fact =>
            <span key={fact} className={`block ${fact.startsWith('Ahorras') ? 'font-medium text-brand' : ''}`}>{fact}</span>)}</p>
        </Card></li>;
      })}</ul>}
    </div>
  </section>;
}

function Gym() {
  return <section id="gym" aria-labelledby="gym-titulo" className="overflow-hidden bg-sand py-20 md:py-28">
    <Carousel opts={{ align: 'start' }} aria-labelledby="gym-titulo" className={wrap}>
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
  useEffect(() => { document.title = 'Gym Galeno, en Ayacucho'; load(); }, []);

  return <>
    <Bar />
    <main>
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
        <a href="/" className="py-2 underline underline-offset-4">Soy socio</a>
        <a href="/reception" className="py-2 underline underline-offset-4">Soy del personal</a>
      </div>
    </footer>
  </>;
}
