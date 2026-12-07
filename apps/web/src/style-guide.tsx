import { useEffect, useState, type ReactNode } from 'react';
import { CircleAlertIcon, CircleCheckIcon, TriangleAlertIcon } from 'lucide-react';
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

const colors = [
  ['background', 'Blanco cálido', 'Fondo de todo'],
  ['sand', 'Arena', 'Separa algunas secciones'],
  ['foreground', 'Casi negro', 'Texto, bordes y botones'],
  ['muted-foreground', 'Gris', 'Texto secundario'],
  ['divider', 'Línea suave', 'Filas de tablas y listas'],
  ['hover', 'Al pasar el mouse', 'Botones con borde y filas'],
  ['brand', 'Carmín', 'Solo detalles, como el ahorro'],
  ['success', 'Verde', 'Listo, pagado, al día'],
  ['warning', 'Ámbar', 'Atención, por vencer'],
  ['destructive', 'Rojo', 'Errores y deudas']
];

function Part({ name, note, children }: { name: string; note: string; children: ReactNode }) {
  return <section className="grid gap-6 border-t py-12 lg:grid-cols-[16rem_1fr] lg:gap-12">
    <div><h2 className="text-4xl">{name}</h2><p className="mt-3 text-muted-foreground">{note}</p></div>
    <div className="min-w-0">{children}</div>
  </section>;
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

  return <main className="mx-auto max-w-[1240px] px-5 py-16 md:px-8">
    <h1 className="text-6xl md:text-7xl">Guía de estilos</h1>
    <p className="mt-5 max-w-[60ch] text-lg">Colores, letras y componentes de Gym Galeno. Todas las pantallas se arman con estas piezas.</p>
    <div className="mt-8 mb-14 flex items-center gap-3">
      <Checkbox id="compact" checked={compact} onCheckedChange={value => setCompact(value === true)} />
      <Label htmlFor="compact">Ver con el tamaño compacto de recepción</Label>
    </div>

    <Part name="Colores" note="El blanco y el negro hacen casi todo. El carmín aparece poco.">
      <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:grid-cols-3 xl:grid-cols-5">{colors.map(([token, name, use]) => <li key={token}>
        <div className="h-24 rounded-lg border" style={{ background: `var(--${token})` }} />
        <strong className="mt-3 block font-medium">{name}</strong>
        <span className="block text-sm uppercase">{values[token]}</span>
        <span className="block text-sm text-muted-foreground">{use}</span>
      </li>)}</ul>
    </Part>

    <Part name="Letras" note="Barlow Condensed para títulos y precios. Work Sans para todo lo demás. Nunca todo en mayúsculas.">
      <div className="grid gap-8">
        <p className="font-display text-7xl leading-[.9] font-semibold md:text-8xl">Hoy toca entrenar</p>
        <p className="font-display text-5xl leading-none font-semibold md:text-6xl">Título de sección</p>
        <p className="font-display text-3xl leading-none font-semibold">Título de tarjeta, S/ 189</p>
        <p className="max-w-[60ch] text-lg">Texto principal de la página pública. Tu entrenador te asigna una rutina y tú anotas cada serie.</p>
        <p className="max-w-[60ch]">Texto normal de las pantallas. Recepción registra los datos y cobra el plan.</p>
        <p className="text-sm text-muted-foreground">Texto de ayuda o de apoyo</p>
      </div>
    </Part>

    <Part name="Botones" note="Uno negro por formulario o panel, para la acción principal. El resto lleva borde.">
      <div className="flex flex-wrap items-center gap-3">
        <Button>Registrar entrada</Button><Button variant="outline">Ver planes</Button><Button variant="ghost">Cancelar</Button>
        <Button variant="destructive">Anular pago</Button><Button disabled>Guardando…</Button>
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3"><Button size="lg">Grande</Button><Button>Normal</Button><Button size="sm">Pequeño</Button></div>
    </Part>

    <Part name="Campos" note="La etiqueta siempre se ve, arriba del campo. El error dice cómo corregirlo.">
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

    <Part name="Avisos" note="El color nunca va solo: siempre hay un texto o un icono.">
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
  </main>;
}
