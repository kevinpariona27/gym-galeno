# Gym Galeno

Sistema web para administrar un gimnasio de un solo local en Ayacucho, Perú. Reúne membresías, pagos, caja, control de ingreso y rutinas de entrenamiento. Es un proyecto integrador académico y, a la vez, el piloto para un gimnasio real.

**[Abrir la demostración](https://gym-galeno-demo.kevin-pariona-27.workers.dev/)**

**Estado:** hay una demostración en Cloudflare con datos inventados. El ingreso con QR y los datos médicos funcionan solo en la versión local. El sistema todavía no usa datos reales; más abajo está [lo que falta](#qué-falta).

## Qué hace

| Quién | Qué puede hacer | Pantalla |
| --- | --- | --- |
| Socio | Mostrar su QR de ingreso, seguir su rutina, anotar series y pesos, y ver su historial | `/socios` |
| Recepción | Registrar socios, vender y renovar planes, cobrar (efectivo, Yape o Plin), abrir y cerrar caja, y controlar el ingreso | `/reception` |
| Entrenador | Manejar ejercicios y plantillas, asignar rutinas y revisar los entrenamientos de sus socios | `/trainer` |
| Administrador | Consultar el resumen y gestionar precios, promociones y cuentas del personal | `/resumen` y `/admin` |
| Personal | Iniciar sesión y abrir la pantalla de su rol | `/staff` |

La página principal (`/`) muestra los beneficios y los planes. **Soy socio** abre `/socios`. La portada también está disponible en `/inicio`.

## Tecnología

| Parte | Herramientas |
| --- | --- |
| Web | React, Vite y Tailwind; la app del socio está preparada como PWA |
| API | Cloudflare Workers con Hono y TypeScript |
| Datos | Cloudflare D1 (base de datos) y R2 (fotos privadas) |
| Contratos y pruebas | OpenAPI y el ejecutor de pruebas de Node.js |

En desarrollo, Miniflare simula D1 y R2 en tu computadora. No necesitas una cuenta de Cloudflare.

## Cómo probarlo

Necesitas Git, Node.js 24.21.0 y npm 11.19.0. Los comandos son para Git Bash, que viene con Git para Windows. Usa solo datos inventados.

### 1. Instala y compila

```sh
git clone https://github.com/kevinpariona27/gym-galeno.git
cd gym-galeno
npm ci
npm run build
```

### 2. Prepara la base de datos local

```sh
mkdir -p .gym-local/identity
node scripts/identity-operator.mjs migrate --state-dir .gym-local/identity
```

Debe responder `{"migrated":true}`.

### 3. Crea el primer administrador

Guarda este contenido en `.gym-local/admin.json`, en UTF-8. Git ignora esa carpeta. Cambia la clave por una temporal de 15 a 128 caracteres.

```json
{
  "name": "Admin de Prueba",
  "dni": "00000001",
  "email": "admin@example.test",
  "password": "CAMBIA-ESTA-CLAVE"
}
```

Luego crea la cuenta y borra el archivo:

```sh
node scripts/identity-operator.mjs bootstrap --state-dir .gym-local/identity < .gym-local/admin.json
rm .gym-local/admin.json
```

Debe responder con `"created":true`.

### 4. Inicia la API

La primera línea genera una clave local para firmar los QR de ingreso.

```sh
export QR_SIGNING_KEY_HEX=$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
npm run dev:api -- --state-dir .gym-local/identity --port 8787
```

Deja esta terminal abierta.

### 5. Inicia la web

En otra terminal, dentro de `gym-galeno`:

```sh
npm run dev --workspace @gym/web
```

Abre la dirección que aparece en la terminal y agrega `/staff`. Ingresa con el correo y la clave temporal. Cambia la clave cuando se te pida y vuelve a ingresar para abrir **Resumen**.

### 6. Recorre el sistema

1. En **Administración → Personal**, usa **Nueva cuenta** para crear una cuenta de recepción y otra de entrenador. Al darles acceso, elige **Crearla en este equipo** si haces la prueba en la misma computadora.
2. En `/reception`, registra un socio, véndele un plan, abre la caja y cobra.
3. Entrega al socio su código de acceso para que cree su clave en `/socios`.
4. En `/trainer`, asígnale una rutina. Recepción o administración debe asignarle antes ese entrenador.

Para detener la API o la web, presiona `Ctrl+C` en su terminal. Detén la API antes de volver a usar `identity-operator.mjs`, porque ambos usan la misma base de datos. Más detalles en la [guía de identidad local](docs/api/staff-local.md).

## Cómo verificarlo

| Comando | Qué revisa |
| --- | --- |
| `npm test` | Compila y ejecuta todas las pruebas |
| `npm run typecheck` | Tipos de TypeScript |
| `npm run check:api` | Contratos OpenAPI |
| `npm run check:docs` | Enlaces y trazabilidad de los requisitos |

Si alguna prueba se queda sin tiempo, ejecútalas de una en una después de compilar: `node --test --test-concurrency=1 tests/*.test.mjs`.

## Qué falta

- **Cloudflare:** habilitar las fotos y el QR en la demostración, y medir el rendimiento con una carga realista. El inicio de sesión supera los 10 ms de procesador que indica el plan gratuito.
- **Datos personales:** validación legal según la Ley 29733, registro de la versión de la política aceptada y aplicación de los plazos de conservación.
- **Pruebas en celulares reales:** cámara, lectura de QR y teclado.
- **Pantallas de administración:** plazos de deuda, corrección del DNI de socios y datos médicos, entre otras. La edición de precios está disponible en la versión local.
- **Servicios externos:** envío de correos y copias de seguridad fuera de Cloudflare.
- **Contenido del gimnasio:** logo, fotos con permiso, dirección, WhatsApp y horario confirmado.

## Documentación

El proyecto se desarrolla a partir de especificaciones: primero se escriben las reglas y los contratos, después el código. Estos documentos están en inglés, salvo las citas del cliente.

| Para conocer | Lee |
| --- | --- |
| Reglas del negocio y casos de aceptación | [Requisitos](docs/requirements.md) |
| Qué puede hacer cada rol | [Permisos](docs/permissions.md) |
| Diseño técnico | [Arquitectura](docs/architecture.md) |
| Orden de trabajo y pendientes | [Plan de entrega](docs/delivery-plan.md) |
| Contratos de la API | [Guía de la API](docs/api/README.md) |
| Diseño de las pantallas | [Guía de estilo](docs/style-guide.md) |
| Protección de datos | [Estado de privacidad](docs/privacy-readiness.md) |
| Evidencia técnica | [Restauración de datos](docs/synthetic-restore-drill.md) y [medición de ingresos](docs/synthetic-checkin-benchmark.md) |
| Informe académico | [Borrador del proyecto integrador](docs/integrative-project-draft.md) |
| Demostración y piloto | [Guion de la demostración](docs/academic-demo-rehearsal.md) y [lista para recepción](docs/reception-pilot.md) |
| Operación por rol, incidentes y restauración local | [Manual de operaciones](docs/operations-manual.md) |
| Estado detallado y reglas de trabajo | [MEMORY.md](MEMORY.md) y [AGENTS.md](AGENTS.md) |

## Organización del código

```text
apps/web      Pantallas
apps/api      API
packages/db   Base de datos y migraciones
docs          Especificaciones y contratos
scripts       Herramientas locales
tests         Pruebas automáticas
```

Nunca subas claves, archivos `.env` ni datos de personas reales a este repositorio.
