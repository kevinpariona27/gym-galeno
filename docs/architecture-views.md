# Architecture views

Gym Galeno is one system for one location. These C4 views explain its users, runtime containers and API components without presenting the academic target as already deployed. The [architecture overview](architecture.md) explains design rationale; [requirements](requirements.md) and [permissions](permissions.md) remain the policy sources. Diagrams never grant access.

## Reading guide

| View | Question answered | Scope |
| --- | --- | --- |
| [Context](#context) | Who uses the system? | People, Gym Galeno and pending external services |
| [Containers](#containers) | Where does code run and data live? | Academic target, with environment differences below |
| [Components](#components) | Which code handles a request? | Components inside the single API Worker |

The diagrams use Mermaid flowcharts with C4 element types in their labels. Solid arrows show implemented interactions; dashed arrows show pending external integrations. Boxes identify system, runtime or trust boundaries, not repositories. Text below each diagram provides a reading alternative.

## Context

```mermaid
flowchart LR
  visitor["Visitor / Person<br/>Reads public plans"]
  member["Member / Person<br/>Own membership, QR and workouts"]
  reception["Reception / Person<br/>Front desk and identity checks"]
  trainer["Trainer / Person<br/>Assigned members and training"]
  admin["Administrator / Person<br/>Administration and reporting"]
  operator["Infrastructure operator / Person<br/>Local bootstrap and sole-Admin recovery"]
  gym["Gym Galeno / Software system<br/>One-location gym management"]
  mail["Resend / External system<br/>Selected; real delivery pending"]
  backup["External S3-compatible backup / External system<br/>Provider/account and automation pending"]
  visitor -->|Read catalog| gym
  member -->|Own-account operations| gym
  reception -->|Front desk and supervised entry| gym
  trainer -->|Assigned-member operations| gym
  admin -->|Administrative operations| gym
  operator -->|Local CLI; no public bootstrap endpoint| gym
  gym -.->|Planned verified-email delivery| mail
  gym -.->|Required independent backup copy| backup
```

People use the browser; the infrastructure operator uses a separate local CLI. Reception verifies the person against the original DNI or member photo: software does not replace that human check. Yape and Plin are manually verified payment methods, not provider API integrations (B09, B10). GitHub hosts source, not the application runtime or member records.

Real email delivery and scheduled external backup copying remain pending. The [local restore drill](synthetic-restore-drill.md) demonstrates synthetic restoration, not daily backup automation (B43, B74, B75). No kiosk, door relay, payment gateway or multi-gym service is implied.

## Containers

This is the **academic target implemented for local rehearsal**, not the current hosted topology. See [ADR 0001](adr/0001-same-origin-pages-gateway.md) and the [rehearsal evidence](academic-demo-rehearsal.md).

```mermaid
flowchart TB
  person["Member, staff or visitor / Person"]
  subgraph gym["Gym Galeno / System boundary - academic target"]
    subgraph device["Untrusted user device"]
      web["Web app / Container<br/>React, Vite, Tailwind; member PWA<br/>Static-only service-worker cache"]
    end
    pages["Web host and API gateway / Container<br/>Cloudflare Pages + Function"]
    subgraph server["Server-side authority / Trust boundary"]
      api["API / Container<br/>Single Hono / TypeScript Worker<br/>Authentication, permissions, validation and audit"]
      db[("Relational store / Container<br/>D1 binding: DB")]
      photos[("Private photo store / Container<br/>R2 binding: ENTRY_PHOTOS")]
    end
  end
  person -->|Uses| web
  web -->|HTTPS; assets and same-origin API requests| pages
  pages -->|Original Request via GYM_API service binding| api
  api -->|D1 statements and guarded batches| db
  api -->|Authorized photo upload and retrieval| photos
```

The browser calls `/api/v1` on its own origin with a session cookie. The Pages Function passes the original request to `GYM_API.fetch` and returns its response; it does not decide permissions. Only the API uses `DB`, `ENTRY_PHOTOS` and server secrets. Private photos are not public asset URLs. The service worker does not cache API responses; offline check-ins/payments are not queued (B42, B71).

### Environment differences

| Environment | Browser/API path | Storage and limitations |
| --- | --- | --- |
| Local development | Vite dev/preview proxies `/api/v1` to the loopback API runner | Miniflare simulates D1/R2; synthetic data only |
| Hosted synthetic demo | Worker Static Assets serves the web; `/api/*` runs the API Worker first | D1; no private R2 or QR/medical keys in the documented release |
| Academic target / local rehearsal | Pages static host → Function → `GYM_API` → API Worker | Worker owns `DB` and `ENTRY_PHOTOS`; hosted resources, secrets and release verification remain pending |
| Production | No production deployment | Separate approval, privacy/legal readiness and operational controls required |

Checked-in Wrangler configs contain local sentinel database IDs, not proof of provisioned cloud resources. The [demo record](cloudflare-demo.md) owns hosted release status. Authentication CPU and hosted capacity remain release gates under [ADR 0002](adr/0002-measure-authentication-before-free-cloud-release.md).

### Browser routes

These routes belong to the same web container, not separate services. A screen is not authorization to call its API.

| Route | Browser entry |
| --- | --- |
| `/`, `/inicio` | Public home and catalog |
| `/socios` | Member app / PWA |
| `/staff`, `/resumen`, `/reception`, `/trainer`, `/admin` | Shared staff shell and role screens |
| `/clave` | Staff password setup/recovery |
| `/estilos` | Development-only style guide |

The web entry falls back to the member app for unknown paths; this does not create API routes.

## Components

This view zooms into the **single API Worker**. Components group existing TypeScript modules by responsibility, not separately deployed services or newly enforced import boundaries.

```mermaid
flowchart TB
  caller["Same-origin browser request<br/>Via local proxy, demo host or Pages gateway"]
  subgraph worker["API Worker / Container boundary"]
    entry["Composition and HTTP boundary / Component<br/>index.ts: createStaffIdentityApp<br/>No-store responses; route registration"]
    identity["Identity and profiles / Component<br/>Sessions, activation and recovery<br/>Profiles, medical consent and deactivation"]
    commercial["Membership and finance / Component<br/>Plans, promotions, sales and debt<br/>Payments, reversals and blind cash close"]
    access["Supervised entry / Component<br/>QR, scan or DNI preflight<br/>Photo and same-staff confirmation"]
    training["Training / Component<br/>Catalog, templates, assignments and routines<br/>Workout sessions, sets and history"]
    desk["Front-desk support / Component<br/>DNI lookup, staff lists, payment reads<br/>Sign-out and photo upload"]
    dashboards["Staff dashboards / Component<br/>Role-scoped snapshots<br/>Finance withheld while cash is open"]
  end
  db[("D1 / DB<br/>Shared relational records and audit")]
  photos[("Private R2 / ENTRY_PHOTOS")]
  caller -->|/api/v1| entry
  entry --> identity
  entry --> commercial
  entry --> access
  entry --> training
  entry --> desk
  entry --> dashboards
  identity --> db
  commercial --> db
  access --> db
  training --> db
  desk --> db
  dashboards --> db
  access -->|Protected photo read| photos
  desk -->|Validated photo upload| photos
```

Authentication, role/ownership checks, same-origin write checks and temporary-password restrictions live at route/module boundaries, not in browser navigation. Staff and member sessions use distinct server-side stores. The shared staff authenticator is not a universal guard: member and mixed-actor modules resolve their own actor. Missing permissions remain denials (B38).

Entry preflight does not grant attendance. Confirmation rechecks eligibility after the initiating staff member confirms identity. Owning operations write audit records in D1; there is no separate audit service or broker. The local operator CLI uses database helpers for bootstrap/recovery outside HTTP.

### Source and contract map

| Component | Owning source | Contract |
| --- | --- | --- |
| Composition / staff identity | [index.ts](../apps/api/src/index.ts) | [Identity](api/identity.openapi.json) |
| Member identity / profiles | [Onboarding](../apps/api/src/member-onboarding.ts), [profile](../apps/api/src/member-profile.ts), [recovery](../apps/api/src/member-recovery.ts), [email verification](../apps/api/src/email-verification.ts), [medical](../apps/api/src/member-medical.ts), [staff deactivation](../apps/api/src/staff-deactivation.ts) | [Identity](api/identity.openapi.json), [front desk](api/front-desk.openapi.yaml) |
| Membership / finance | [Memberships](../apps/api/src/memberships.ts), [promotions](../apps/api/src/promotions.ts), [payments and cash](../apps/api/src/payments-cash.ts) | [Memberships](api/memberships.openapi.yaml), [payments and cash](api/payments-cash.openapi.yaml) |
| Supervised entry | [QR](../apps/api/src/entry-qr.ts), [preflight](../apps/api/src/entry-preflight.ts), [confirmation](../apps/api/src/entry-confirmation.ts) | [Entry and attendance](api/entry-attendance.openapi.yaml) |
| Training | [Catalog](../apps/api/src/training-catalog.ts), [assignment](../apps/api/src/training-assignment.ts), [routines](../apps/api/src/training-routines.ts), [sessions](../apps/api/src/workout-sessions.ts), [history](../apps/api/src/workout-history.ts) | [Routines](api/training-routines.openapi.yaml), [workouts](api/workout-sessions.openapi.yaml) |
| Front-desk support | [front-desk.ts](../apps/api/src/front-desk.ts) | [Front desk](api/front-desk.openapi.yaml) |
| Dashboards | [staff-dashboards.ts](../apps/api/src/staff-dashboards.ts) | [Staff dashboards](api/staff-dashboards.openapi.yaml) |

## Review and maintenance

1. Compare browser routes with [main.tsx](../apps/web/src/main.tsx) and the [staff shell](../apps/web/src/app-shell.tsx).
2. Compare routing/bindings with the [Pages Function](../apps/web/functions/api/v1/[[path]].js), [Pages config](../apps/web/wrangler.jsonc), [academic API config](../wrangler.academic-api.jsonc), [demo config](../wrangler.demo.jsonc) and [local runner](../scripts/local-identity.mjs).
3. Compare registration with [index.ts](../apps/api/src/index.ts), storage with [database sources](../packages/db/src/index.ts) and offline behavior with [sw.js](../apps/web/public/sw.js).
4. Check role and policy claims against permissions and requirements. New behavior needs contract, permission and acceptance links before implementation (B38).
5. Run `npm run check:docs`. Its fixed document list does not scan this file's outgoing links; separately check these links and requirement IDs. Run `npm run check:api` when changing contract references. Preview all three Mermaid blocks before claiming rendering is verified.

This documentation adds no endpoint, permission, business decision or cloud resource. Real-service setup and legal validation remain pending; the [delivery plan](delivery-plan.md) tracks those gates.
