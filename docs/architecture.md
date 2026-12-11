# Gym Galeno architecture

The application runs locally on synthetic data. The public demo uses Worker Static Assets and D1. The academic target adds Pages and private R2, and the local Pages-to-Worker rehearsal is complete. Business rules in [requirements](requirements.md) govern all environments. [Demo status](cloudflare-demo.md) · [Rehearsal](academic-demo-rehearsal.md)

## Architecture views

Read the [C4 context, container and component views](architecture-views.md) for users, runtime and trust boundaries, environment differences, and a source/contract review map. They distinguish the hosted synthetic demo from the locally rehearsed academic target and add no permissions or deployment authority.

## Components

```text
Browser / mobile PWA
        |
Cloudflare Pages — React / Vite / Tailwind
        |
Cloudflare Workers — Hono / TypeScript / validation
        |                         |
D1 / Drizzle                  R2 private files
```

| Component | Responsibility |
| --- | --- |
| Web | Role-oriented UI, with shadcn components and Tailwind under the [style guide](style-guide.md) (B100, B101); no authoritative access or financial decisions in the browser |
| API | Authentication, authorization, business validation, transactional operations and auditing |
| D1 | Relational records and integrity constraints |
| R2 | Profile photos, references and other approved files; private objects accessed through authorization |
| Wrangler | Local simulation, bindings and migrations; project-local version to be selected |
| GitHub | Proposed version control, checks and separately authorized delivery |

Email-based recovery requires a transactional mail provider. Resend is the selected provider (B75). Verify capacity, sender/domain requirements, pricing and privacy terms; free-tier sufficiency is not guaranteed. Email remains optional for member login. KV is not required for the initial baseline and must not be the sole authority for immediate revocation or membership decisions.

## Repository

```text
apps/web/             Web application
apps/api/             API Worker
packages/db/          Schema and migrations
docs/                 Requirements, architecture and delivery plan
```

The React/Vite web app and Hono API are implemented in these workspaces. The API uses D1 statements and guarded batches for writes, with schema and migrations in `packages/db`.

## Domain boundaries

| Boundary | Main records |
| --- | --- |
| Identity | Accounts, roles, member profiles, sessions, activation/recovery tokens |
| Membership | Plans, sold memberships, scheduled periods and debt deadlines |
| Finance | Confirmed payments, reversals, daily cash sessions, movements and close snapshots |
| Access | Scan attempts, decisions and authorized daily attendance |
| Training | Exercises, templates, assigned routines, completed sessions and performed sets |
| Audit | Actor, operation, target, timestamp and reason where required |

Required core concepts (B38): Member, Plan, Membership, Payment, CashSession, CheckIn, Workout and User/Role. These conceptual names do not freeze SQL/API field names; audit, reversals, routines, set records and consent records may require additional entities.

Proposed relationships: a member has memberships; payments identify the membership they settle; cash movements link to the originating financial event. Training assignments identify the member and responsible trainer. A member profile may exist before portal activation.

### API module imports

[Issue #6](https://github.com/kevinpariona27/gym-galeno/issues/6) records the decision “Impedir nuevos imports internos entre dominios y registrar los imports actuales como excepciones”. Within `apps/api/src`, modules can import other files in their own domain. Workout sessions and history belong to Training, promotions belong to Membership, and entry QR, preflight and confirmation belong to Access. Identity owns account, member profile and credential modules. Payments and cash belong to Finance. Front desk and staff dashboards each have their own import scope because they span several workflows. The [check](../scripts/check-api-imports.mjs) lists every file's domain so new files are assigned explicitly.

| Interface | Approved use |
| --- | --- |
| `AppEnv` from `index.js` | Type-only use for the Worker bindings and request context. |
| `apiResponseHeaders` from `response-headers.js` | Shared response header defaults. |
| Feature route registration and wiring | `index.ts` is the composition root. It imports feature modules to register routes and connect their dependencies. |
| `@gym/db` | Use the database workspace's package entry point for its exported helpers. |

New dependencies between domains must go through a documented public interface. A named TypeScript export alone does not make a helper public across domains. The [exception list](../scripts/check-api-imports.mjs) records each existing internal dependency by importing file, target file and imported bindings. Remove the relevant record when an import is retired. The check rejects stale records and reports the importing file, line, target and binding for new violations.

Run `node --test --test-concurrency=1 tests/package-boundary.test.mjs`. The check covers relative TypeScript module references, including type-only imports, re-exports and literal dynamic imports. Computed module specifiers are outside its static scope. The API domain rule is scoped to `apps/api/src`. The existing package test continues to check the built database entry point for operator tooling and tests.

## Confirmed account and cash flows

- Member activation (B25): reception hands over an expiring, single-use code in person. The member supplies DNI and code and chooses a password; email is not required.
- Staff login (B26): administrator-created staff accounts use email/password. Members continue to use DNI/password. First administrator uses an operator-only command/seed and a unique temporary password changed on first login (B40). Bootstrap and sole-admin recovery are operator CLI commands with no HTTP route (B50).
- Cash permissions (B27): reception and administrator may open and close the shared daily cash session; each action records its actor. Payment reversal remains administrator-only under B12.
- Member identity (B28, B29): only Peruvian DNI is supported; reception checks the original document against the person and profile before activation or assisted recovery, without retaining a document copy by default.
- Staff assisted recovery (B30): administrator authorization only; reception cannot reset staff accounts. Staff identity is verified in person by an administrator (B51); sole-administrator recovery uses an audited operator CLI with no in-app recovery path (B50).
- Recovery tokens are single-use and expire in 30 minutes; activation codes last 72 hours with 5 attempts; logins lock 15 minutes after 5 failures (B41, B48, B49). The application stores only hashes of codes and tokens. See the [first-administrator procedure](delivery-plan.md#first-administrator-lifecycle).

## Revised operation requirements

- Plans: Daily S/7, Traveler S/30 (3 days per week), Monthly S/70, Quarterly S/189 and Annual S/672 (B03, B45). The Traveler entry limit needs a per-week entry counter on top of B16. Manual discounts are whole percentages up to 15% without stacking (B32, B56).
- Blind cash close: server keeps expected cash out of the cashier-facing pre-count workflow; store the submitted count and signed difference, require reason when absolute difference exceeds S/10, preserve closed snapshots and use new adjustments for errors.
- Cancellation preserves date/reason/actor, never issues a refund and does not introduce freezing. Only administrators cancel; effect is immediate and the unpaid balance is voided through a recorded event, not by deleting the debt.
- In-progress training may finish after membership expiry (B37). Do not implement the former blanket training-write block. Debt becoming overdue mid-session uses the same exception; sessions auto-close after 4 hours (B65).
- Seven-day member editing and trainer editing of any workout age require actor/field-level change history; trainer assignment limits stay (B64); members edit only the last 7 local dates and never while blocked (B63).
- Connectivity is required: no offline queue or authorization for check-ins/payments, and a clear offline banner. Do not silently replay financial or attendance writes on reconnect.

## Technical defaults (accepted with B48–B75)

- QR tokens: HMAC-SHA256 with a server secret, payload = member ID + expiry + random token ID; consumed token IDs are stored until expiry. Rotate the secret every 90 days.
- Passwords: the current credential format uses PBKDF2-SHA256 through Web Crypto, 100,000 iterations and a unique salt per account. The hosted demo measured 16 ms median sign-in CPU against the Workers Free 10 ms allowance. Verify CPU again in the authorized synthetic release environment. [Authentication decision](adr/0002-measure-authentication-before-free-cloud-release.md)
- Backups: scheduled Worker (cron) exports D1 and copies R2 daily to an encrypted bucket plus an external S3-compatible provider, 30-day lifecycle (B74).
- Sessions: HTTP-only, secure, same-site cookies; recovery invalidates all sessions (P08).

## Integrity and security recommendations

- Represent money as integer centimos, never floating-point balances.
- Compute the authoritative balance from valid financial events or a transactionally maintained projection.
- Store technical instants in UTC; calculate local days and calendar-month boundaries using America/Lima.
- Enforce one authorized attendance per member/local date at the database boundary.
- Keep attendance creation and its authoritative decision consistent under concurrency.
- Use runtime-supported atomic operations for related financial records; confirm D1/Drizzle transaction behavior in a local spike before choosing APIs.
- Retry protection must distinguish a repeated request from a legitimate new payment.
- Check roles and record ownership on the server for every protected operation.
- Hash passwords using a reviewed Workers-compatible approach; do not store or log passwords, session secrets or recovery tokens in plaintext.
- Avoid account enumeration; rate-limit login, recovery and QR validation.
- Verify identity in person before assisted recovery. A DNI alone is not proof.
- Use signed QR credentials valid for 60 seconds and consumed on first scan (B39), storing consumed token IDs at least until expiry; the server checks signature, expiry, membership, debt and daily-entry eligibility. A screenshot can still be valid within the token window; rotation is not screenshot-proof.
- Do not cache sensitive API responses or recovery credentials in the PWA service worker.
- Keep R2 files private by default; validate uploads and authorize reads.

These recommendations require implementation tests and independent security/concurrency verification; this document supplies no execution evidence.

## API contract preparation

Write an OpenAPI contract before implementing behavior (B38), with a versioned API namespace `/api/v1`. Specify routes only after operation semantics are settled. The [permission matrix](permissions.md) is fully decided; any action missing from it is denied. Each operation needs actor, input schema, output schema, permission, business errors, idempotency behavior and acceptance links.

Initial operation groups: account activation/login/recovery; members; plans/memberships/renewals; payments/reversals; daily cash opening/closing; check-in; exercises/templates/assignments; training sessions/sets; dashboard aggregates.

The [API contract index](api/README.md) covers the implemented local slices, including mandatory staff DNI and the public catalog with Admin-only changes. External delivery is tracked in the [delivery plan](delivery-plan.md).

## Environments and delivery safeguards

- Local: synthetic data and local Cloudflare simulations.
- Academic: Pages serves the web and forwards the API namespace to the Worker through `GYM_API`. The Worker owns the D1 and private R2 bindings. The released Worker-hosted demo remains available during the Pages rehearsal. [Routing decision](adr/0001-same-origin-pages-gateway.md)
- Preview/test: isolated database, bucket, secrets and access controls; no production data copied by default.
- Production: separately authorized resources, migrations, backups and deployment.
- A preview URL alone does not establish API/data isolation.
- PR checks must not automatically run migrations against production.
- Production migrations need a tested recovery plan before execution.
- Never commit credentials or put service secrets in frontend variables.

## Backup and privacy delivery requirements

- Daily automatic backups, 30-day retention, a separately stored external copy and at least one isolated restoration demonstration are required (B43). D1-native recovery alone must not be assumed to satisfy independent-copy and retention requirements.
- Define backup scope for D1 records and R2 objects, encryption/key custody, destination/provider ownership, scheduling and restoration consistency before production. No backup infrastructure exists yet.
- Required profile: name, unique DNI, phone and emergency contact person. Photo, birth date and medical data are optional (B35); optional medical collection still needs justified purpose, restricted access and legal validation.
- B44 requests registration consent, sensitive-data encryption and compliance with applicable Peruvian personal-data obligations. Validate the legal basis, notices, consent evidence, applicable regulation and processing/transfer arrangements before production; this is not a legal opinion.
- B73 records two years of inactivity for member anonymization and five years for financial and audit records, subject to legal validation before production.

## Source references

Previously consulted official documentation:

- [Wrangler installation](https://developers.cloudflare.com/workers/wrangler/install-and-update/)
- [KV consistency](https://developers.cloudflare.com/kv/concepts/how-kv-works/)
- [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)

Recheck runtime compatibility, limits, pricing and deployment integration during implementation preparation. No zero-cost or latency guarantee is made.
