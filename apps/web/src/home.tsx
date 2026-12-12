import { useEffect, useRef, useState } from 'react';
import { ArrowDownIcon, ArrowLeftIcon, ArrowRightIcon, CheckIcon, CircleAlertIcon, MenuIcon, PauseIcon, PlayIcon, Volume2Icon, VolumeXIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { api } from './api.js';
import { planFacts, publicNames, shortPrice, type CatalogPlan } from './home-utils.js';
import { gymPhotos } from './photos.js';
import { Routine } from './home-routine.js';
import { Steps } from './home-steps.js';
import { Location } from './home-location.js';
import './theme.css';
import './home-motion.css';
import './home-hero.css';
import './home-plans.css';
import './home-gym.css';
import '@fontsource/barlow-condensed/latin-700.css';

const links = [['#planes', 'Planes'], ['#gym', 'El gym'], ['#empezar', 'Cómo empezar'], ['#ubicacion', 'Ubicación']];
const wrap = 'mx-auto w-full max-w-[1240px] px-5 md:px-8';
const title = 'text-5xl font-bold md:text-6xl';

function Bar() {
  const menu = useRef<HTMLButtonElement>(null);
  const [section, setSection] = useState(() => window.location.hash);

  useEffect(() => {
    const updateSection = () => setSection(window.location.hash);
    window.addEventListener('hashchange', updateSection);
    return () => window.removeEventListener('hashchange', updateSection);
  }, []);

  return <header className="fixed inset-x-0 top-0 z-40 pt-3 sm:pt-5">
    <div className={wrap}>
      <div className="flex min-h-14 items-center justify-between gap-2 rounded-xl border border-white/15 bg-black/35 px-2 text-[#faf8f5] backdrop-blur-md sm:px-4 md:grid md:grid-cols-[1fr_auto_1fr]">
        <a href="#inicio" className="shrink-0 justify-self-start text-sm leading-none font-semibold tracking-[0.16em] whitespace-nowrap uppercase">Gym Galeno</a>
        <nav aria-label="Principal" className="hidden items-center gap-4 text-sm md:flex lg:gap-8">
          {links.map(([href, text]) => <a key={href} href={href} aria-current={section === href ? 'location' : undefined} className="py-2 text-white/75 underline-offset-8 hover:text-white hover:underline aria-[current=location]:text-white aria-[current=location]:underline">{text}</a>)}
        </nav>
        <div className="flex shrink-0 items-center gap-1 justify-self-end">
          <Button asChild variant="outline" shape="pill" className="h-[var(--control)] border-white/20 bg-white/15 px-3 text-white hover:bg-white/25 hover:text-white sm:px-4"><a href="/socios">Soy socio</a></Button>
          <Sheet>
            <SheetTrigger asChild><Button ref={menu} variant="ghost" size="icon" className="size-[var(--control)] text-white hover:bg-white/10 hover:text-white md:hidden" aria-label="Abrir el menú"><MenuIcon /></Button></SheetTrigger>
            {/* A plain focus() would scroll the page away from the section just chosen. */}
            <SheetContent onCloseAutoFocus={event => { event.preventDefault(); menu.current?.focus({ preventScroll: true }); }}>
              <SheetHeader className="p-5">
                <SheetTitle>Gym Galeno</SheetTitle>
                <SheetDescription className="sr-only">Secciones de la página</SheetDescription>
              </SheetHeader>
              <nav aria-label="Menú" className="grid px-5">
                {links.map(([href, text]) => <SheetClose key={href} asChild>
                  <a href={href} aria-current={section === href ? 'location' : undefined} className="border-b border-divider py-4 text-lg">{text}</a></SheetClose>)}
              </nav>
            </SheetContent>
          </Sheet>
        </div>
      </div>
    </div>
  </header>;
}

export function Hero({ daily }: { daily: CatalogPlan | undefined }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const sectionRef = useRef<HTMLElement>(null);
  const wantsSound = useRef(false);
  const chosenByUser = useRef(false);
  const heroVisible = useRef(true);
  const [playing, setPlaying] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [mediaError, setMediaError] = useState(false);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

    const syncMedia = () => {
      setPlaying(!video.paused && !video.ended);
    };

    const handleError = () => {
      setMediaError(true);
      setPlaying(false);
    };

    const handleMotionChange = () => {
      if (motion.matches) {
        video.autoplay = false;
        video.pause();
        syncMedia();
      }
    };

    video.defaultMuted = true;
    video.muted = true;

    const mediaEvents = ['play', 'pause', 'ended', 'volumechange'] as const;
    for (const eventName of mediaEvents) {
      video.addEventListener(eventName, syncMedia);
    }
    video.addEventListener('error', handleError);
    motion.addEventListener('change', handleMotionChange);

    if (video.error) {
      handleError();
    } else if (!motion.matches) {
      video.autoplay = true;
      video.play().catch(syncMedia);
    } else {
      video.autoplay = false;
      video.pause();
    }
    syncMedia();

    return () => {
      for (const eventName of mediaEvents) {
        video.removeEventListener(eventName, syncMedia);
      }
      video.removeEventListener('error', handleError);
      motion.removeEventListener('change', handleMotionChange);
    };
  }, []);

  const handleTogglePlay = () => {
    const video = videoRef.current;
    if (!video || mediaError) return;
    if (video.paused || video.ended) {
      video.play().catch(() => {
        setPlaying(!video.paused && !video.ended);
      });
    } else {
      video.pause();
    }
  };

  const setSound = (on: boolean) => {
    const audio = audioRef.current;
    if (!audio) return;
    wantsSound.current = on;
    setSoundOn(on);
    if (!on) { audio.pause(); return; }
    audio.play().catch(() => { wantsSound.current = false; setSoundOn(false); });
  };

  const handleToggleMute = () => {
    chosenByUser.current = true;
    setSound(!wantsSound.current);
  };

  // Browsers only allow sound after a gesture: the first click or Enter/Space starts the music,
  // unless the person already chose, prefers reduced motion, or has scrolled past the hero.
  useEffect(() => {
    const audio = audioRef.current;
    const section = sectionRef.current;
    if (!audio || !section) return;
    audio.volume = 0.35;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const resume = () => { if (wantsSound.current && heroVisible.current && !document.hidden) audio.play().catch(() => undefined); };
    const pause = () => audio.pause();
    const onGesture = (event: Event) => {
      if (event instanceof KeyboardEvent && event.code !== 'Enter' && event.code !== 'Space') return;
      if (chosenByUser.current || motion.matches || !heroVisible.current) return;
      if (event.target instanceof Element && event.target.closest('.hero-media-controls')) return;
      setSound(true);
    };
    const observer = new IntersectionObserver(([entry]) => {
      heroVisible.current = entry.isIntersecting;
      if (entry.isIntersecting) resume(); else pause();
    }, { threshold: 0.25 });
    const onVisibility = () => { if (document.hidden) pause(); else resume(); };
    observer.observe(section);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pointerdown', onGesture);
    window.addEventListener('keydown', onGesture);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
      audio.pause();
    };
  }, []);

  return <section id="inicio" ref={sectionRef} aria-labelledby="inicio-titulo" className="hero-section">
    <img src="/videos/hero-gym-poster.jpg" alt="" aria-hidden="true" className="hero-poster" />
    <video
      id="hero-video"
      ref={videoRef}
      src="/videos/hero-gym.mp4"
      poster="/videos/hero-gym-poster.jpg"
      playsInline
      loop
      preload="metadata"
      aria-hidden="true"
      hidden={mediaError}
      className="hero-video"
    />
    {/* Music: "Deep Urban" by Eugenio Mininni, Mixkit Stock Music Free License (no attribution required). Replace with the gym's own track if there is one. */}
    <audio id="hero-audio" ref={audioRef} src="/audio/hero-ambient.mp3" loop preload="none" />
    <div className={`${wrap} hero-inner`}>
      <div className="hero-copy">
        <p className="hero-eyebrow">Ayacucho · Entrenamiento &amp; app</p>
        <h1 id="inicio-titulo">Hoy toca entrenar.</h1>
        <p className="hero-intro">Entrena en Ayacucho con una rutina que puedes seguir desde tu celular.</p>
        <div className="hero-actions">
          <Button asChild size="lg" shape="pill" className="hero-cta-primary"><a href="#planes">Ver planes</a></Button>
          <Button asChild variant="outline" size="lg" shape="pill" className="hero-cta-secondary"><a href="#gym">Conoce el gym</a></Button>
        </div>
        {daily && <p className="hero-price">Desde <strong>{shortPrice(daily.priceCentimos)}</strong> por día · Sin permanencia</p>}
      </div>
      <div className="hero-utilities">
        <div className="hero-media-controls" role="group" aria-label="Controles de video" data-playing={playing ? '' : undefined}>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            shape="pill"
            className="hero-icon-button"
            aria-controls="hero-video"
            aria-label={playing ? 'Pausar video' : 'Reproducir video'}
            disabled={mediaError}
            onClick={handleTogglePlay}
          >
            {playing ? <PauseIcon aria-hidden="true" className="size-[1.125rem]" /> : <PlayIcon aria-hidden="true" className="size-[1.125rem]" />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            shape="pill"
            className="hero-icon-button"
            aria-controls="hero-audio"
            aria-label={soundOn ? 'Silenciar música' : 'Activar música'}
            onClick={handleToggleMute}
          >
            {soundOn ? <Volume2Icon aria-hidden="true" className="size-[1.125rem]" /> : <VolumeXIcon aria-hidden="true" className="size-[1.125rem]" />}
          </Button>
          <span className="hero-meter" aria-hidden="true"><i /><i /><i /></span>
          <span className="hero-media-label" aria-hidden="true">AMBIENT VIDEO</span>
        </div>
        <a className="hero-discover" href="#planes">
          DESCUBRE
          <ArrowDownIcon aria-hidden="true" className="size-[1.125rem]" />
        </a>
      </div>
    </div>
  </section>;
}

export function Plans({ plans, failed, retry }: { plans: CatalogPlan[] | null; failed: boolean; retry: () => void }) {
  return <section id="planes" aria-labelledby="planes-titulo" className="pricing px-6 py-16 md:py-24">
    <div className="mx-auto max-w-6xl">
      <header className="mb-10 flex flex-col gap-5 md:mb-14 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="pricing-label mb-2">Gym Galeno · Planes</p>
          <h2 id="planes-titulo" className="text-4xl font-bold tracking-[-0.03em] md:text-5xl">Elige tu plan.</h2>
        </div>
        <div className="pricing-muted text-sm md:text-right">
          <p>Todos se pagan en recepción, con efectivo, Yape o Plin.</p>
          <div aria-hidden="true" className="mt-3 flex flex-wrap gap-2 md:justify-end">
            {['Efectivo', 'Yape', 'Plin'].map(method => <span className="pricing-method" key={method}>{method}</span>)}
          </div>
        </div>
      </header>
      {failed && <Alert variant="destructive" className="max-w-xl">
        <CircleAlertIcon aria-hidden="true" />
        <AlertTitle>No se cargaron los precios</AlertTitle>
        <AlertDescription><p>Revisa tu conexión a internet.</p><Button variant="outline" className="mt-3" onClick={retry}>Cargar otra vez</Button></AlertDescription>
      </Alert>}
      {!plans && !failed && <p role="status" className="pricing-muted">Cargando precios…</p>}
      {plans && <>
        <section aria-labelledby="planes-continuos">
          <div className="pricing-divider mb-6"><h3 id="planes-continuos" className="pricing-label">Rutina continua</h3></div>
          <ul className="grid gap-6 lg:grid-cols-3">{plans.filter(plan => plan.code !== 'daily' && plan.code !== 'traveler').map(plan => {
            const annual = plan.code === 'annual';
            const saving = plan.listPriceCentimos - plan.priceCentimos;
            const benefits = ['Acceso completo al gym', 'Rutina en tu celular'];
            if (saving > 0) benefits.push(annual ? 'Máximo ahorro anual' : 'Descuento incluido');
            return <li key={plan.code}>
              <Card className={`pricing-card flex h-full flex-col gap-0 rounded-2xl p-6 sm:p-8${annual ? ' pricing-featured' : ''}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-base font-semibold">{publicNames[plan.code]}</h4>
                  {saving > 0 && <span className="pricing-saving">Ahorras {shortPrice(saving)}</span>}
                </div>
                {annual && saving > 0 && <p className="pricing-recommendation mt-1">Más conveniente</p>}
                <p className="pricing-price mt-4 text-4xl font-bold">{shortPrice(plan.priceCentimos)}</p>
                <p className="pricing-muted mt-1 text-sm">{planFacts(plan)[0]}</p>
                <ul className="pricing-benefits mt-7 space-y-2.5 text-sm">
                  {benefits.map(benefit => <li key={benefit} className="flex items-start gap-2"><CheckIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} />{benefit}</li>)}
                </ul>
                <div className="mt-auto pt-8">
                  <Button asChild variant="outline" shape="pill" className="pricing-cta min-h-11 w-full px-3 text-sm">
                    <a href="#empezar">{annual ? <>Elegir plan anual <ArrowRightIcon aria-hidden="true" strokeWidth={1.75} /></> : 'Consultar en recepción'}</a>
                  </Button>
                </div>
              </Card>
            </li>;
          })}</ul>
        </section>
        <section aria-labelledby="planes-ocasionales" className="mt-12">
          <div className="pricing-divider mb-5">
            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <h3 id="planes-ocasionales" className="pricing-label">Visitas ocasionales</h3>
              <p className="pricing-muted text-xs">Para entrenar un día o algunos días de la semana</p>
            </div>
          </div>
          <ul className="grid gap-4 md:grid-cols-2">{plans.filter(plan => plan.code === 'daily' || plan.code === 'traveler').map(plan => (
            <li key={plan.code}>
              <Card className="pricing-card flex h-full flex-row flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl p-5 sm:px-6">
                <div className="min-w-0">
                  <h4 className="text-base font-semibold">{publicNames[plan.code]}</h4>
                  <p className="pricing-muted mt-1 text-sm">{planFacts(plan).join(' · ')}</p>
                </div>
                <p className="pricing-price text-2xl font-bold">{shortPrice(plan.priceCentimos)}</p>
              </Card>
            </li>
          ))}</ul>
        </section>
      </>}
    </div>
  </section>;
}

const gymCaptions = [
  ['Entrenamiento con barra', 'Peso libre y trabajo de fuerza'],
  ['Trabajo en polea', 'Ejercicios con máquinas guiadas y poleas'],
  ['Acondicionamiento', 'Fuerza funcional y trabajo cardiovascular'],
  ['Entrenamiento con mancuernas', 'Ejercicios con mancuernas y bancos']
];

export function Gym() {
  const [current, setCurrent] = useState(0);
  const total = gymPhotos.length;
  const move = (step: number) => setCurrent(index => (index + step + total) % total);
  const indexLabel = (index: number) => String(index).padStart(2, '0');

  return <section id="gym" aria-labelledby="gym-titulo" className="gym-gallery px-6 py-16 md:py-24">
    <div className="mx-auto max-w-6xl">
      <header className="mb-10 flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="gym-label mb-2">Gym Galeno · El gym</p>
          <h2 id="gym-titulo" className="text-4xl font-bold tracking-[-0.03em] md:text-5xl">Conoce el gym.</h2>
          <p className="gym-muted mt-3 max-w-xl text-sm sm:text-base">Una mirada a distintas formas de entrenar: pesas, poleas y acondicionamiento.</p>
        </div>
        <div role="group" aria-label="Navegación de la galería" className="flex items-center gap-3">
          <Button type="button" variant="outline" shape="pill" size="icon" className="gym-arrow" aria-label="Foto anterior" aria-controls="gym-fotos" onClick={() => move(-1)}><ArrowLeftIcon aria-hidden="true" strokeWidth={1.75} /></Button>
          <Button type="button" variant="outline" shape="pill" size="icon" className="gym-arrow" aria-label="Foto siguiente" aria-controls="gym-fotos" onClick={() => move(1)}><ArrowRightIcon aria-hidden="true" strokeWidth={1.75} /></Button>
          <span role="status" className="gym-muted ml-2 whitespace-nowrap text-xs font-medium tracking-[0.15em] tabular-nums">{indexLabel(current + 1)} / {indexLabel(total)}</span>
        </div>
      </header>
      <div id="gym-fotos" className="grid gap-5 lg:h-[540px] lg:grid-cols-12 lg:grid-rows-2">
        {[0, 1, 2].map(offset => {
          const index = (current + offset) % total;
          const photo = gymPhotos[index];
          const [name, caption] = gymCaptions[index];
          return <figure key={`${current}-${index}`} className={`gym-frame relative overflow-hidden rounded-2xl ${offset === 0 ? 'h-[340px] lg:col-span-7 lg:row-span-2 lg:h-full' : 'h-[240px] lg:col-span-5 lg:h-full'}`}>
            <img src={photo.src} alt={photo.alt} width="1100" height="825" loading="lazy" />
            <figcaption className="absolute inset-x-0 bottom-0 p-6">
              <p className="gym-label mb-1 tabular-nums">{indexLabel(index + 1)}</p>
              <h3 className="text-lg font-bold">{name}</h3>
              <p className="gym-muted mt-1 text-sm">{caption}</p>
            </figcaption>
          </figure>;
        })}
      </div>
      <p className="gym-muted mt-4 text-xs">Imágenes ilustrativas.</p>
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
      <Steps />
      <Location />
    </main>
    <footer className="bg-[#0a0a0a] px-6 pb-10 text-[#faf8f5]">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 border-t border-white/10 pt-8 sm:flex-row">
        <p className="text-center sm:text-left"><strong className="text-sm">Gym Galeno</strong><span className="block text-xs text-white/45">© 2026 Gym Galeno · Ayacucho, Perú</span></p>
        <nav aria-label="Enlaces del sitio" className="flex gap-5 text-xs text-white/65">
          <a href="/socios" className="inline-flex min-h-11 items-center underline hover:text-white">Soy socio</a>
          <a href="/staff" className="inline-flex min-h-11 items-center underline hover:text-white">Soy del personal</a>
        </nav>
      </div>
    </footer>
  </>;
}
