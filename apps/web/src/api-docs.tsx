import { useEffect } from 'react';
import { Button } from '@/components/ui/button';
import catalog from 'virtual:public-catalog-docs';
import './theme.css';

export default function ApiDocs() {
  useEffect(() => { document.title = 'Documentación de la API | Gym Galeno'; }, []);

  return <>
    <header className="border-b">
      <div className="mx-auto flex min-h-16 w-full max-w-4xl flex-wrap items-center justify-between gap-x-4 px-5 py-2 md:px-8">
        <span className="font-display text-3xl leading-none font-semibold">Gym Galeno</span>
        <Button asChild variant="editorial-link"><a href="/">Volver al inicio</a></Button>
      </div>
    </header>
    <main className="mx-auto w-full max-w-4xl px-5 py-12 md:px-8 md:py-20">
      <h1 className="text-5xl md:text-6xl">Catálogo de planes y precios</h1>
      <p className="mt-4 max-w-[58ch] text-lg text-muted-foreground">Consulta los precios vigentes y la duración de cada plan con la API de Gym Galeno. No necesitas iniciar sesión.</p>
      <section aria-labelledby="catalog-operation" className="mt-8 overflow-hidden rounded-lg border md:mt-10">
        <h2 id="catalog-operation" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b bg-sand px-5 py-4 text-lg md:px-6">
          <code className="rounded-sm bg-foreground px-2.5 py-1 text-sm font-semibold text-background">{catalog.method}</code>{' '}
          <code>{catalog.endpoint}</code>
        </h2>
        <div className="p-5 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-x-4">
            <div>
              <h3 className="text-2xl">Respuesta {catalog.status}</h3>
              <code className="text-sm text-muted-foreground">{catalog.mediaType}</code>
            </div>
            <Button asChild variant="editorial-link"><a href={catalog.endpoint}>Ver respuesta actual</a></Button>
          </div>
          <details className="mt-4 border-t border-divider">
            <summary className="min-h-11 cursor-pointer py-3 font-medium">Esquema de respuesta</summary>
            <pre className="rounded-sm bg-hover p-4 text-sm whitespace-pre-wrap break-words"><code>{JSON.stringify(catalog.schema, null, 2)}</code></pre>
          </details>
        </div>
      </section>
    </main>
  </>;
}
