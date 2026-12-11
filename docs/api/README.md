# API contracts

- [U8 staff dashboards OpenAPI](staff-dashboards.openapi.yaml) defines the three local read-only aggregate dashboards. Three GETs are exclusively Admin, Reception and Trainer respectively; public and members are denied, and the password-change gate remains. Admin and Trainer may select both inclusive Lima dates or omit both for today (maximum 31 days, no future dates: technical bounds); Reception accepts no query filters. Trainer aggregates are scoped to current assignments, never a supplied trainer. Admin's authorized attendance and rejected-entry counts are separate; active today counts distinct valid uncancelled members, not debt-adjusted eligibility. Sales use the sale-date cohort and immutable booked total, with current cancellations separately subtotalled; collections use payment and reversal dates independently by original method. When any cash session is open, including retained count, Admin receives an explicit finance-unavailable shape and no financial figures, while non-finance remains. Atomic snapshot and cash-state recheck are required. No lists, profiles, raw audit records, drawer float or expected values are exposed. Verify with `npm run check:api -- docs/api/staff-dashboards.openapi.yaml`; contract validation is not runtime proof.
- [Front-desk support OpenAPI](front-desk.openapi.yaml) defines member lookup by DNI, staff and trainer lists, one membership's payments, sign-out and member photo upload.

- [U7 workout sessions OpenAPI](workout-sessions.openapi.yaml) defines the local start/resume flow, running sets and finish, bounded protected history, audited edits, and one all-time personal best per exercise for the signed-in member. Verify with `npm run check:api -- docs/api/workout-sessions.openapi.yaml`. The authenticated same-origin PWA requires connectivity, an offline banner on offline or connectivity failure, static-only caching and no private response cache or replay queue. Its rest timer is local only and never changes the server deadline. Technical request limits and revision checks are contract choices, not additional business permissions.

### Run the local staff dashboards

Start the loopback Worker and built Vite preview as below. Open `/staff` on the preview URL and sign in with a synthetic Admin, Reception or Trainer account. Choose a role dashboard and select **Load dashboard**; the server checks the role, even if a different role is selected in the page. Admin and Trainer can choose a Lima date range instead of today. Reception has no date filter.

Results are snapshots. Refresh the dashboard for current data. While any cash session is open, Admin receives no finance values (sales or collections), including while a retained count awaits justification. The page clears figures on role or range changes, failed requests and offline transitions. No dashboard data is stored in browser storage.

### Run the local web app

1. With synthetic data, build the Worker (`npm run build`), migrate the existing local state directory and start `npm run dev:api -- --state-dir <existing-local-directory> --port 8787`.
2. Build the PWA with `npm run build --workspace @gym/web` and serve it with `npm run preview --workspace @gym/web`. Open the loopback URL Vite prints. The dev/preview API proxy defaults to port 8787 (`GYM_API_PORT` overrides the port, never the host).
3. For QR entry, set `QR_SIGNING_KEY_HEX` to at least 32 random bytes in hexadecimal before starting the API. Open `/reception` as Admin or Reception to register, sell, charge and check in members. A new member creates a password with the access code from reception, then chooses **Mostrar mi QR**. Browsers allow the camera only on HTTPS or on this computer's loopback address.
4. Sign in as a synthetic member with an active routine and an authorized U5 entry for today in Lima. Choose **Empezar o continuar entrenamiento**, save sets, then finish. The member can read protected history and correct eligible records.
5. To check offline behavior, load the built PWA once online. Disconnect: the app shell can load, but writes stay disabled and no private responses are cached. Use **Comprobar conexión** after reconnecting; no pending write is replayed.

The browser preview does not provision a Cloudflare project or supply real member data. Staff accounts are managed at `/admin`; other administration screens are pending.

- [U6 training routines OpenAPI](training-routines.openapi.yaml) documents the local catalog, templates, trainer assignment and active member routine API; verify with `npm run check:api -- docs/api/training-routines.openapi.yaml`. Admin and Trainers manage catalog entries; Trainers read all templates but edit only their own. Admin/Reception manage Trainer-role assignment; only Admin and currently assigned Trainers manage member routines. Members read only their own active routine even while blocked. Replacement archives a stable independent snapshot. No media provisioning, upload, remote URL handling or destructive deletion is defined. U7 owns workouts, actual sets, history, timers, in-progress UI and expiry; The workout, actual-set and history portions of A15/A32/A53 remain U7 work. Revisions and atomic conflict handling are technical contract choices, not new business policy.
- [U2 identity OpenAPI](identity.openapi.json) covers the local identity operations.
- [U3 memberships OpenAPI](memberships.openapi.yaml) defines plans, sales, renewals, individual balances, deadline changes and cancellation. Verify it with `npm run check:api -- docs/api/memberships.openapi.yaml`.
- [U4 payments and cash OpenAPI](payments-cash.openapi.yaml) defines confirmed payments, a shared blind drawer close and audited reversals. Verify it with `npm run check:api -- docs/api/payments-cash.openapi.yaml`. It does not define physical refunds, provider calls or financial dashboards.
- [U5 entry and attendance OpenAPI](entry-attendance.openapi.yaml) defines own-member QR issuance and the private monthly attendance calendar, staff scan or DNI lookup, private photo and same-staff identity confirmation, plus Admin-only rejection audit. A scan or DNI lookup starts a check. Only the initiating staff member can confirm it, and confirmation rechecks eligibility before recording attendance. Verify with `npm run check:api -- docs/api/entry-attendance.openapi.yaml`. QR and check handles are sensitive and must not be logged.

Local loopback QR signing requires the optional `QR_SIGNING_KEY_HEX` environment variable, containing at least 32 random bytes encoded as hexadecimal. No key is supplied by default. Miniflare binds a synthetic private `ENTRY_PHOTOS` bucket; test objects must have `customMetadata.memberId` matching the member and JPEG or PNG content type. Only synthetic data may be used. There is no photo upload endpoint, external URL fetch, real resource provisioning or deployment.

### Run a local U4 cash session

1. With a staff session, open today's drawer at `POST /cash-sessions` with the counted opening float in céntimos.
2. Post a confirmed payment to `POST /memberships/{membershipId}/payments`. Reuse the same `paymentId` when retrying; a conflict never records a second payment. For Yape or Plin, include the reference and attest to funds seen in the gym account.
3. Submit the actual drawer count to `POST /cash-sessions/{date}/close`. If the server returns `202 justification_required`, use the same route with only `justification`. Do not recount or include a new amount. The completed close returns drawer and digital totals separately.
4. Only Admin can correct an erroneous payment at `POST /payments/{paymentId}/reversal`. The reversal restores collectable debt without refunding money or editing a closed snapshot.

## U2 identity contract

[identity.openapi.json](identity.openapi.json) defines the proposed U2 HTTP interface before behavior implementation. It is OpenAPI 3.1 JSON with a relative `/api/v1` server, reusable schemas/responses and explicit operation-level role, ownership and requirement/acceptance metadata.

## Review path

1. Read the contract alongside the [permission matrix](../permissions.md) and [requirements v0.8](../requirements.md).
2. Review authentication, non-enumeration, profile field boundaries and medical consent/access separately.
3. Run the local validation and tests below.
4. Implement behavior only after contract review; passing schema checks is not proof of runtime security.

## Scope

Identity operations cover member registration, administrator-created staff, member activation, member/staff login, recovery, own password changes, own-current-email verification, profiles, administrator-only DNI correction and protected medical reads/writes.

- No public member/staff signup, HTTP bootstrap or sole-administrator recovery route.
- Member login uses DNI; staff login uses email.
- Emergency contact requires name and phone; relationship is optional.
- Member medical writes are own-record only; administrator may correct them; both require separate consent and audit. Trainer read access remains assigned-member only; reception has no medical access (B55/B76/A57).
- Under B114/A105, `GET /me/sessions` lists only the signed-in account’s active sessions. It gives the start time or `null` for a legacy session, a current flag, and a non-secret ID for use by `DELETE /me/sessions/{sessionId}`. That operation can revoke another active session of the same account only. The temporary staff password gate applies to both operations.
- Cookie transport and session invalidation are explicitly labeled technical design choices, not newly confirmed business policy.
- The local API mounts all 18 identity operations. The [local staff guide](staff-local.md) covers operator bootstrap, sole-Admin recovery and server instructions. Sole-Admin recovery is operator-only; real email delivery is not configured.

## Credential lifecycle

Authorized in-person activation/recovery issuance returns a target-bound credential and expiry to the issuing staff caller. Sensitive responses require no-store handling; plaintext credentials are not logged or stored server-side. The local staff implementation returns setup/recovery credentials only to the authorized caller; no email delivery or real accounts were provisioned.

Staff creation returns `staffId`. Administrator-assisted recovery for that staff account supplies the token used to establish the first password through the existing completion flow; there is still no HTTP bootstrap/sole-admin recovery.

For local member onboarding, apply the local migrations first (see the [operator commands](staff-local.md#operator-foundation)). With an Admin or Reception session, send `POST /members` and use the returned `id` in `POST /members/{memberId}/activation`. Staff must verify the physical document before submitting `originalDocumentChecked: true`; the API records that confirmation, not a document image. Submit the DNI, code and new password to `POST /activation`, then sign in with `POST /sessions/member`. These paths are relative to `/api/v1`.

The code expires after 72 hours, is single-use, locks after five failed attempts, and is replaced on reissue. Member login locks for 15 minutes after five failures and uses an opaque, hashed-at-rest session in a separate store from staff. A member session cannot authorize staff operations. Use only synthetic data in the local development flow; it does not validate legal consent or production readiness.

A member can use the sign-in cookie on `PATCH /me/profile` to edit their own phone, email or emergency contact; omit fields to keep their values. A supplied contact requires both name and phone. The endpoint does not accept DNI or medical data. Changing the email clears its verification in the same write as the profile change. Migration `0005` adds the generation that future verification tokens must match, so changing away from and back to an address will not re-enable older tokens. This operation does not issue or send verification messages.

An Admin or Reception user can use `PATCH /members/{memberId}/profile` to edit those same fields and the member's name. The route rejects staff with a temporary password, Trainers, and member sessions. DNI correction and medical data are outside this route. Staff email edits follow the same verification invalidation rule as member own-profile edits.

Both email-verification operations require an own-account session and bind to the current email. Completion only verifies that email; it does not create a session or change credentials. Its 30-minute token lifetime is a labeled technical choice. The synthetic Worker harness captures mail in memory; the default Worker has no mail sender and returns a generic acceptance response without issuing a mail credential. Resend setup remains a prerequisite for real delivery.

Admin-only DNI correction records the member, actor, reason and time atomically and invalidates pending activation and member recovery credentials. Medical writes require separate consent and record an audit without storing medical text in the audit. Medical contents use AES-GCM; for local synthetic data, supply `GYM_LOCAL_MEDICAL_KEY_HEX` to the loopback runner as a secret 32-byte key encoded in hex. No default key is shipped: operations that need encryption or decryption fail closed without it. Do not commit the key. Trainer reads require an existing assignment; U6 owns the assignment workflow.

## Local commands

```sh
npm ci
npm run check:api
npm test
npm run check:docs
npm run typecheck
npm run build
```

The project-local validator is pinned to `@redocly/cli` 2.87.0. `check:api` has no download/network fallback and fails if the local CLI is absent. Optional input:

```sh
npm run check:api -- tests/fixtures/openapi/valid-3.1.json
```

Positive/negative fixture tests execute the same public command: the valid 3.1 nullable type array passes; invalid schema, invalid version and unresolved references must return nonzero with diagnostics. This is empirical coverage of these cases, not certification of every OpenAPI/JSON Schema feature.

The suite covers public local CLI/Worker lifecycle and concurrency, tooling configuration, documentation checks, and contract and validator behavior. Schema assertions alone are not runtime proof.

## Readiness and limits

- Initial contract, fixture validation, typecheck and empty-scaffold build passed on Node 24.21.0/npm 11.19.0.
- Independent verification identified B1–B3; one correction batch and a focused recheck resolved all three. Native review approved/acknowledged the candidate committed as `c040d90`.
- R3-001 staff identity provenance is resolved in requirements v0.8 (B77/A58): staff creation and first-admin bootstrap require an 8-digit Peruvian DNI, retained for authorized original-document checks. The local staff slice enforces the original-document/DNI check and completed independent/native review in `1cd9be3`.
- Build emits a local Worker bundle; no frontend or complete U2 application is delivered. Member registration/issuance passed native review; native review of member activation/sign-in was declined for that candidate. Independent checks and the full serial suite passed locally for all four member operations.
- This is loopback-only. The member own-profile route consumes member sessions; it never accepts staff sessions. Staff and member login use the same cookie name and path, so the latest sign-in replaces the browser cookie. Before external exposure, review request limits, abuse controls, multi-role browser behavior and activation response privacy.
- Resend account/domain setup and legal validation of consent/medical information remain prerequisites before production.
- Contract-only work does not require Cloudflare resources. No endpoint was deployed or exercised against real members.

See [task evidence](../../odd/tasks/identity-contracts.md) for the exact authorized scope and observed checks.
