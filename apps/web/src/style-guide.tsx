import { useEffect, useState, type ReactNode } from 'react';
import { ArrowDownIcon, CircleAlertIcon, CircleCheckIcon, TriangleAlertIcon } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Carousel, CarouselContent, CarouselItem, CarouselNext, CarouselPrevious } from '@/components/ui/carousel';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { gymPhotos } from './photos.js';
import './theme.css';
import '@fontsource/barlow-condensed/latin-700.css';

const colors = [
  ['background', 'Blanco cálido', 'Fondo de todo'],
  ['sand', 'Arena', 'Separa algunas secciones'],
  ['foreground', 'Casi negro', 'Texto, bordes y botones'],
  ['muted-foreground', 'Gris', 'Texto secundario'],
  ['divider', 'Línea suave', 'Filas de tablas y listas'],
  ['hover', 'Al pasar el mouse', 'Botones con borde y filas'],
  ['brand', 'Carmín', 'Ahorros y enlaces de apoyo'],
  ['success', 'Verde', 'Listo, pagado, al día'],
  ['warning', 'Ámbar', 'Atención, por vencer'],
  ['destructive', 'Rojo', 'Errores y deudas']
];

function Part({ id, name, note, children }: { id?: string; name: string; note: string; children: ReactNode }) {
  return <section id={id} className="grid scroll-mt-8 gap-6 border-t border-divider py-10 md:py-14 lg:grid-cols-[14rem_1fr] lg:gap-12">
    <div><h2 className="text-4xl">{name}</h2><p className="mt-3 text-muted-foreground">{note}</p></div>
    <div className="min-w-0">{children}</div>
  </section>;
}

function ActionSample({ editorial = false }: { editorial?: boolean }) {
  return <div className={editorial ? 'rounded-xl bg-sand p-5 sm:p-6' : 'rounded-xl border border-divider p-5 sm:p-6'}>
    <h3 className="text-3xl">{editorial ? 'Estilo editorial' : 'Estilo operativo'}</h3>
    <div className="mt-5 flex flex-wrap items-center gap-3">
      <Button asChild shape={editorial ? 'pill' : 'standard'}>
        <a href="#campos">Probar campos</a>
      </Button>
      <Button asChild variant="outline"><a href="#avisos">Ver avisos</a></Button>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
      <Button asChild variant={editorial ? 'editorial-link' : 'link'} className="px-0"><a href="#colores">Ver colores</a></Button>
      <Button size="sm" variant="outline" disabled>No disponible</Button>
    </div>
  </div>;
}

/** Development only: main.tsx leaves this page out of the production build. */
export default function StyleGuide() {
  const [compact, setCompact] = useState(false);
  const [values, setValues] = useState<Record<string, string>>({});
  useEffect(() => {
    document.title = 'Guía de estilos, Gym Galeno';
    const style = getComputedStyle(document.documentElement);
    setValues(Object.fromEntries(colors.map(([token]) => [token, style.getPropertyValue(`--${token}`).trim()])));
  }, []);
  useEffect(() => {
    if (compact) document.documentElement.dataset.density = 'compact';
    else delete document.documentElement.dataset.density;
  }, [compact]);

  return <>
    <header className="border-b border-divider">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-4 md:px-8">
        <a href="#inicio-guia" className="font-display text-3xl leading-none font-semibold">Gym Galeno</a>
        <nav aria-label="Secciones de la galería" className="flex flex-wrap gap-x-5 text-sm font-medium sm:gap-x-7">
          <a href="#botones" className="py-2 underline-offset-4 hover:underline">Botones</a>
          <a href="#campos" className="py-2 underline-offset-4 hover:underline">Campos</a>
          <a href="#avisos" className="py-2 underline-offset-4 hover:underline">Avisos</a>
        </nav>
      </div>
    </header>
    <main id="inicio-guia" className="mx-auto max-w-[1240px] px-5 pb-8 md:px-8">
      <div className="grid items-center gap-8 py-10 sm:grid-cols-[1.3fr_1fr] md:gap-12 md:py-16">
        <div>
          <h1 className="max-w-[8ch] text-[clamp(3.5rem,8vw,7rem)] leading-[.86] font-bold">Galería de componentes</h1>
          <p className="mt-5 max-w-[38ch] text-lg text-muted-foreground">Prueba las piezas de la portada y los controles del socio y del personal.</p>
          <a href="#botones" className="mt-5 inline-flex min-h-11 items-center gap-2 font-semibold text-brand underline underline-offset-4">
            Comparar botones <ArrowDownIcon className="size-4" aria-hidden="true" />
          </a>
        </div>
        <figure className="relative isolate grid min-h-52 content-end overflow-hidden rounded-xl bg-foreground px-6 py-5 text-background md:min-h-72 md:p-8">
          <img src={gymPhotos[0].src} alt="" width="640" height="480" className="absolute inset-0 -z-20 size-full object-cover object-center opacity-60" />
          <div className="absolute inset-0 -z-10 bg-linear-to-t from-foreground from-10% to-transparent" />
          <p className="font-display text-3xl leading-none font-semibold">Plan mensual</p>
          <p className="mt-1 font-display text-6xl leading-none font-bold md:text-7xl">S/ 70</p>
          <figcaption className="mt-3 text-sm">Ejemplo de precio sobre foto de muestra</figcaption>
        </figure>
      </div>

    <Part id="botones" name="Botones y enlaces" note="La píldora destaca la acción principal de una sección pública. El enlace carmín lleva a información de apoyo.">
      <div className="grid gap-3 md:grid-cols-2">
        <ActionSample />
        <ActionSample editorial />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button size="lg">Registrar entrada</Button><Button variant="ghost">Cancelar</Button><Button variant="destructive">Anular pago</Button><Button disabled>Guardando…</Button>
      </div>
    </Part>

    <Part id="campos" name="Campos" note="Conservamos las esquinas de 12 px. La etiqueta queda visible y el error explica cómo corregir el dato.">
      <div className="mb-6 flex items-center gap-3 rounded-lg bg-sand px-4 py-3">
        <Checkbox id="compact" checked={compact} onCheckedChange={value => setCompact(value === true)} />
        <Label htmlFor="compact">Probar el tamaño compacto de recepción</Label>
      </div>
      <div className="grid gap-6 sm:grid-cols-2">
        <div className="grid content-start gap-2"><Label htmlFor="g-name">Nombre</Label><Input id="g-name" autoComplete="off" /></div>
        <div className="grid content-start gap-2"><Label htmlFor="g-dni">DNI</Label>
          <Input id="g-dni" defaultValue="7012" inputMode="numeric" aria-invalid="true" aria-describedby="g-dni-error" />
          <p id="g-dni-error" className="flex items-center gap-1.5 text-sm text-destructive"><CircleAlertIcon className="size-4" aria-hidden="true" />Escribe los 8 números del DNI</p></div>
        <div className="grid content-start gap-2"><Label htmlFor="g-plan">Plan</Label>
          <NativeSelect id="g-plan"><NativeSelectOption>Mensual</NativeSelectOption><NativeSelectOption>Trimestral</NativeSelectOption></NativeSelect></div>
        <div className="grid content-start gap-2"><Label htmlFor="g-off">Código de socio</Label><Input id="g-off" disabled defaultValue="Se crea al guardar" /></div>
        <div className="grid gap-2 sm:col-span-2"><Label htmlFor="g-note">Motivo</Label><Textarea id="g-note" /></div>
        <div className="flex items-center gap-3"><Checkbox id="g-ok" defaultChecked /><Label htmlFor="g-ok">Revisé el DNI</Label></div>
        <RadioGroup defaultValue="yape" aria-label="Medio de pago" className="flex flex-wrap gap-6">{[['efectivo', 'Efectivo'], ['yape', 'Yape'], ['plin', 'Plin']].map(([value, text]) =>
          <div key={value} className="flex items-center gap-2.5"><RadioGroupItem id={`g-${value}`} value={value} /><Label htmlFor={`g-${value}`}>{text}</Label></div>)}</RadioGroup>
      </div>
    </Part>

    <Part id="avisos" name="Avisos y estados" note="Cada estado combina texto y color. En los avisos, el icono ayuda a reconocerlo de un vistazo.">
      <div className="grid gap-4">
        <Alert variant="success"><CircleCheckIcon aria-hidden="true" /><AlertTitle>Pago registrado</AlertTitle><AlertDescription>Se cobraron S/ 70 con Yape.</AlertDescription></Alert>
        <Alert variant="warning"><TriangleAlertIcon aria-hidden="true" /><AlertTitle>El plan vence en 3 días</AlertTitle><AlertDescription>Puedes renovarlo ahora.</AlertDescription></Alert>
        <Alert variant="destructive" role="status"><CircleAlertIcon aria-hidden="true" /><AlertTitle>Debe S/ 35</AlertTitle><AlertDescription>Cobra el saldo para completar el pago.</AlertDescription></Alert>
      </div>
      <div className="mt-6 flex flex-wrap gap-3">
        <Badge variant="success">Al día</Badge><Badge variant="warning">Por vencer</Badge><Badge variant="destructive">Debe</Badge>
        <Badge variant="outline">Programado</Badge><Badge variant="brand">Ahorras S/ 168</Badge>
      </div>
    </Part>

    <Part id="colores" name="Colores" note="El crema y el carbón sostienen la interfaz. El arena agrupa contenido y el carmín destaca detalles y enlaces editoriales.">
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 xl:grid-cols-5">{colors.map(([token, name, use]) => <li key={token}>
        <div className="h-24 rounded-lg border border-divider" style={{ background: `var(--${token})` }} />
        <strong className="mt-3 block font-medium">{name}</strong>
        <span className="block text-sm uppercase">{values[token]}</span>
        <span className="block text-sm text-muted-foreground">{use}</span>
      </li>)}</ul>
    </Part>

    <Part name="Letras" note="Barlow Condensed 700 en titulares de portada. Barlow Condensed 600 en títulos internos y Work Sans para leer y actuar.">
      <div className="grid gap-8">
        <p className="font-display text-6xl leading-[.9] font-bold md:text-8xl">Hoy toca entrenar</p>
        <p className="font-display text-5xl leading-none font-semibold md:text-6xl">Título de sección</p>
        <p className="font-display text-3xl leading-none font-semibold">Plan trimestral, S/ 189</p>
        <p className="max-w-[60ch] text-lg">Tu entrenador te asigna una rutina y tú anotas cada serie.</p>
        <p className="max-w-[60ch]">Recepción registra los datos y cobra el plan.</p>
        <p className="text-sm text-muted-foreground">Texto de ayuda o de apoyo</p>
      </div>
    </Part>

    <Part name="Tarjetas" note="Borde negro fino, esquinas de 12 px y sin sombra.">
      <div className="grid gap-4 sm:grid-cols-2">
        <Card><CardHeader><CardTitle>Plan mensual</CardTitle><CardDescription>Un mes, todos los días</CardDescription></CardHeader>
          <CardContent><strong className="font-display text-5xl leading-none font-semibold">S/ 70</strong></CardContent></Card>
        <Card><CardHeader><CardTitle>Rosa Quispe</CardTitle><CardDescription>Socia de ejemplo</CardDescription></CardHeader>
          <CardContent><Badge variant="success">Al día</Badge></CardContent><CardFooter><Button variant="outline">Ver ficha</Button></CardFooter></Card>
      </div>
    </Part>

    <Part name="Tablas" note="Una línea negra bajo los títulos y líneas suaves entre filas.">
      <Table><TableHeader><TableRow><TableHead>Socio de ejemplo</TableHead><TableHead>Plan</TableHead><TableHead>Estado</TableHead><TableHead className="text-right">Saldo</TableHead></TableRow></TableHeader>
        <TableBody>
          <TableRow><TableCell>Rosa Quispe</TableCell><TableCell>Mensual</TableCell><TableCell><Badge variant="success">Al día</Badge></TableCell><TableCell className="text-right">S/ 0</TableCell></TableRow>
          <TableRow><TableCell>Luis Huamán</TableCell><TableCell>Trimestral</TableCell><TableCell><Badge variant="destructive">Debe</Badge></TableCell><TableCell className="text-right">S/ 35</TableCell></TableRow>
        </TableBody></Table>
    </Part>

    <Part name="Ventanas" note="La ventana confirma algo importante. El panel lateral muestra el menú o detalles.">
      <div className="flex flex-wrap gap-3">
        <Dialog><DialogTrigger asChild><Button variant="outline">Abrir ventana</Button></DialogTrigger>
          <DialogContent><DialogHeader><DialogTitle>¿Anular este pago?</DialogTitle><DialogDescription>El saldo del socio volverá a S/ 70.</DialogDescription></DialogHeader>
            <DialogFooter><DialogClose asChild><Button variant="outline">Volver</Button></DialogClose><DialogClose asChild><Button variant="destructive">Anular pago</Button></DialogClose></DialogFooter></DialogContent></Dialog>
        <Sheet><SheetTrigger asChild><Button variant="outline">Abrir panel</Button></SheetTrigger>
          <SheetContent><SheetHeader className="p-5"><SheetTitle>Rosa Quispe</SheetTitle><SheetDescription>Plan mensual, al día</SheetDescription></SheetHeader></SheetContent></Sheet>
      </div>
    </Part>

    <Part name="Fotos" note="Gente entrenando de verdad, con luz natural. Esquinas de 16 px. Estas son de muestra.">
      <Carousel opts={{ align: 'start' }} aria-label="Fotos de muestra">
        <div className="mb-4 flex gap-2"><CarouselPrevious /><CarouselNext /></div>
        <CarouselContent>{gymPhotos.map(photo => <CarouselItem key={photo.src} className="basis-4/5 md:basis-1/2">
          <img src={photo.src} alt={photo.alt} className="aspect-4/3 w-full rounded-xl object-cover" /></CarouselItem>)}</CarouselContent>
      </Carousel>
    </Part>
    </main>
  </>;
}
