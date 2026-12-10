# Operations manual rehearsal — issue 97

Scope: roadmap S12 item 12.6 at `3e286a175764fd215a7dbf7050c9a9925c5dddfa`. Original rehearsal recorded on 2026-12-10 in an isolated local checkout based on that revision. The review correction below is based on `796a7b00523d9505e623229fa78466b0ca7269f9`; original suite/restore results are retained as historical evidence, not claimed as rerun by this correction. [Manual](../operations-manual.md) · [Requirements](../requirements.md) · [Permissions](../permissions.md).

## Method and boundary

The repeatable rehearsal reuses the repository's existing public CLI and Worker-interface tests with synthetic fixtures in separate local Miniflare D1/R2 stores. Fixture clocks exercise expiry, lockout, local-date and edit-window boundaries without waiting or changing the system clock. These are executable role and incident scenarios, not a new end-to-end browser recording. UI helper tests check messages and conversions; they do not establish that every click in the role guide was performed in Chromium this session. The existing [academic browser rehearsal](../academic-demo-rehearsal.md) remains separate evidence.

No live account, remote database, production record or physical document was used. Original-document checks are synthetic attestations. No runtime, migration, permission or contract changed; the manual consolidates existing procedures. No new business decision was made.

## Rehearsal coverage

Paths below are existing files under `tests/`, invoked by the serial suite. Each row maps the manual's workflow to the exercised result; historical test totals elsewhere in the repository are not this run's result.

| Manual procedure | Existing synthetic rehearsal | Outcome to verify |
| --- | --- | --- |
| Reception shift: find/register/activate/sell/collect/assign/enter/close | `member-onboarding.test.mjs`, `front-desk.test.mjs`, `memberships.test.mjs`, `payments-cash.test.mjs`, `training-routines.test.mjs`, `entry-attendance.test.mjs` | Exact-DNI role boundary, activation, booked sale, method-specific payment, trainer assignment, identity confirmation and blind close; denied actions preserve data. |
| Admin: identity/access, prices/promotions, corrections and summary | `staff-identity.test.mjs`, `staff-deactivation.test.mjs`, `memberships.test.mjs`, `front-desk.test.mjs`, `staff-dashboards.test.mjs` | Temporary-password gate, staff creation/recovery, deactivation/reactivation, historical prices, new-sale-only promotions, cancellation/reversal and withheld open-cash finance. |
| Trainer: members, exercises/templates, routine and corrections | `front-desk.test.mjs`, `training-catalog.test.mjs`, `training-routines.test.mjs`, `workout-sessions.test.mjs` | Current-assignment scope, template creator restrictions, independent snapshots, revision conflicts and attributed history corrections. |
| Member: access, own QR, workout and history | `member-onboarding.test.mjs`, `entry-attendance.test.mjs`, `workout-sessions.test.mjs`, `workout-weight.test.mjs` | Own-account sessions, expiring QR, attendance-gated start, actual sets/finish, four-hour boundary, kilos conversion and seven-date eligible history edits. These tests do not establish a balance display or sign-out control in `/socios`; neither exists in the inspected UI. |
| Offline/unavailable | `workout-pwa.test.mjs`, `local-server.test.mjs`, `reception-ui.test.mjs` | Private requests bypass static cache; local startup fails closed; an uncertain payment is not reported successful. Device network reconnection and physical equipment remain human checks. |
| Uncertain payment | `payments-cash.test.mjs`, `reception-ui.test.mjs`, `front-desk.test.mjs` | Duplicate request refusal, one winning concurrent write, safe uncertainty text and Admin payment-register access. Retained-request replay after an uncertain response was inspected in `reception-member.tsx`; helper tests alone do not simulate response loss or perform reconciliation. |
| Confirmed duplicate reference on an initial charge | `payments-cash.test.mjs`, `front-desk.test.mjs` | API duplicate-reference refusal leaves financial state unchanged; only Admin reads the membership payment register. Source inspection shows a clear initial 409 keeps the ordinary form and creates no retained-request retry. The generic conflict message alone does not diagnose a duplicate reference. |
| Shared-device session ending | `front-desk.test.mjs`, `workout-pwa.test.mjs` | A75 checks presented-session revocation, cookie clearing, other-session preservation and cross-origin refusal through the Worker interface. Static cache tests do not prove rendered content is cleared. The manual's member developer-tools workaround and tab closure are documented instructions, not a browser rehearsal. |
| Retained count / lost close response | `payments-cash.test.mjs` | ±1000 céntimos closes without justification; ±1001 retains the original count, blocks further payment and accepts justification only. Repeating a completed close conflicts. A lost response requires maintainer reconciliation, not an invented close-read endpoint. |
| QR/photo/DNI and eligibility incidents | `entry-attendance.test.mjs`, `front-desk.test.mjs`, `entry-ui.test.mjs` | Expiry/replay refusal, scoped private photos, missing-storage failure, DNI flow, same-staff confirmation and rechecked Lima/debt/Traveler eligibility. |
| Password lockout / member or staff recovery | `staff-identity.test.mjs`, `member-onboarding.test.mjs`, `member-profile.test.mjs`, `staff-deactivation.test.mjs` | Lock boundaries, one-use/target-bound credentials, role separation, session revocation and new credentials after reactivation. Email is simulated, never delivered externally. |
| Sole-Admin operator recovery | `local-operator.test.mjs` | Protected stdin, observed DNI, eligible sole Admin, new temporary password, revoked prior session, second-Admin refusal and unchanged state on denial. |
| Missing migrations / state lock | `local-server.test.mjs`, `local-operator.test.mjs` | Unmigrated state refused, explicit migration, shared server/operator lock and one winning bootstrap. No crash lock was deleted or private SQLite path edited. |
| Concurrent routine/workout edit or reassignment | `training-routines.test.mjs`, `workout-sessions.test.mjs`, `staff-deactivation.test.mjs` | Stale revision refusal, no clobber, current assignment enforcement and trainer removal without automatic reassignment. |
| Suspected loss / unauthorized access | `staff-deactivation.test.mjs`, `front-desk.test.mjs`, `synthetic-restore-drill.test.mjs` | Technical containment primitives: account deactivation, own-session sign-out and isolated restore. No real incident, notification, key rotation, legal response or restored-data cutover was simulated or authorized. |
| Isolated restore, including invalid arguments | `synthetic-restore-drill.test.mjs` and direct CLI below | Five linked D1 fixture rows and the R2 object match after import; unsupported target/path arguments fail before touching the sentinel directory. |

## Original rehearsal commands and recorded results

The locked install completed with zero reported vulnerabilities. npm reported existing install-script allowlist warnings for esbuild/workerd; no blanket approval or package change was made.

```sh
npm ci
npm run build
node --test --test-concurrency=1 tests/*.test.mjs
node scripts/synthetic-restore-drill.mjs --help
node scripts/synthetic-restore-drill.mjs
npm run check:docs
npm run check:api
git diff --check
```

The direct restore invocation exited 0 with empty stderr and this exact report:

```json
{"scope":"fixed synthetic fixture only","archiveVersion":1,"integrity":"sha256 verified","match":true,"counts":{"staff":1,"members":1,"memberships":1,"cashSessions":1,"payments":1,"photos":1}}
```

| Check | Observed result |
| --- | --- |
| Runtime | Node v24.21.0; npm 11.19.0. |
| Build | Passed; built the local standalone Worker. |
| Serial synthetic suite | **143/143 passed**, zero failures/skips; 320.77 seconds. Includes restore success/help/invalid-argument tests. |
| Direct restore help and execution | Both exited 0; successful execution printed the exact report above and empty stderr. |
| `npm run check:docs` | Passed: 109 business rules, 11 proposals, 98 acceptance definitions and all 98 covered; 77 local links. |
| Expanded document check | Passed: same checker logic with both new Markdown files added to its input list; 98 local links, including anchors, and no undefined IDs. The unchanged standard checker uses a fixed input list and does not traverse new documents automatically. |
| `npm run check:api` | Identity contract passed. Also explicitly validated `front-desk`, `memberships`, `payments-cash`, `entry-attendance`, `training-routines`, `workout-sessions` and `staff-dashboards` OpenAPI YAML files with `npm run check:api -- docs/api/<name>.openapi.yaml`; all passed. |
| Whitespace and scope | `git diff --check` passed. Only README navigation, the manual and this record changed; MEMORY.md and architecture.md were untouched. |

To repeat the expanded check without changing repository tooling, copy `scripts/check-docs.mjs` to an ignored scratch file, set its `root` to `process.cwd()`, add `docs/operations-manual.md` and `docs/evidence/operations-rehearsal.md` to its `files` array, then run it from the repository root. This run used `.gym-local/check-operations-docs.mjs`. Review the manual's permissions and open readiness gates against the linked policy documents as well: link/ID checks do not establish policy consistency.

## Corrections from rehearsal and inspection

- Updated the manual to use current role landings and Administration tabs rather than the older API index's dashboard selector instructions.
- Distinguished Admin-only payment-register reconciliation from Reception's individual balance. A changed balance cannot identify an uncertain attempt; retained UI retries reuse the original request.
- Explicitly documented the close-response gap: the close operation is not idempotent snapshot retrieval. A completed-close retry conflicts. Preserve the original count and escalate uncertainty; do not recount or assume there is a read screen.
- Clarified that reactivation supplies no password and restores no cleared trainer assignment, and that a new QR never bypasses a daily-entry denial.
- Kept the fixed-fixture restore separate from restoring a shift store. The archive is synthetic plaintext; SHA-256 does not demonstrate encryption, external-copy provenance or cross-store atomicity.

## Review correction verification (2026-12-10)

The correction used a separate detached worktree at `796a7b00523d9505e623229fa78466b0ca7269f9`. Only the manual and this evidence record changed. README navigation and MEMORY.md were left unchanged. No behavior changed, so verification used existing public-interface tests and documentation checks rather than new RED/GREEN tests.

Inspected [member UI](../../apps/web/src/member-app.tsx): `/me/balance` supplies the member ID and connection probe, but there is no rendered balance or sign-out control. Inspected [staff shell](../../apps/web/src/staff-page.tsx): **Cerrar sesión** is inside the authenticated staff bar; opening `/staff` with a member cookie cannot expose that control. The member workaround uses the existing own-session DELETE permission, not a staff identity or another member's session.

Inspected [payment panel](../../apps/web/src/reception-member.tsx) and [uncertainty classification](../../apps/web/src/api.ts): connection errors/server errors retain the original charge action; a clear initial 409 leaves the form as typed without creating that retry. A refusal while retrying a previously uncertain charge retains the uncertainty. The retry control renders after balance reload. Inspected the payment contract and role matrix: duplicate-reference rejection changes no finances, and membership payment-register reads belong only to Admin.

Cross-checked the [academic walkthrough](../academic-demo-rehearsal.md), [pilot checklist](../reception-pilot.md), [privacy inventory](../privacy-readiness.md) and the manual's unauthorized-access incident row. Separate profiles isolate role demonstrations; static-only caching does not erase content already on screen. The revised shared-device procedure requires confirmed own-session revocation and closure of app tabs before handover. It does not grant incident exports, session administration for other accounts or authority for real data.

| Check run for this correction | Observed result |
| --- | --- |
| `npm ci --offline` | Passed; 204 packages added, zero reported vulnerabilities; existing esbuild/workerd install-script allowlist warnings remained. |
| `npm run build` | Passed; local Worker built. |
| `node --test --test-concurrency=1 tests/front-desk.test.mjs tests/memberships.test.mjs tests/payments-cash.test.mjs tests/reception-ui.test.mjs tests/workout-pwa.test.mjs` | **34/34 passed**, no failures/skips/cancellations; 49.95 seconds, synthetic local fixtures only. Includes own-session revocation and other-session preservation, balance scope, unchanged financial state on duplicate refusal and private-cache bypass. |
| `npm run check:docs` | Passed: 109 business rules, 11 proposals, 98 acceptance definitions, all 98 covered; 77 local links. |
| Expanded checker described above | Passed with both manual/evidence inputs: 107 local links and no undefined IDs. |
| `npm run check:api -- docs/api/<name>.openapi.yaml` | Passed separately for `front-desk`, `memberships` and `payments-cash`. |
| `git diff --check` | Passed. |

No browser was used for this correction. The developer-tools sign-out snippet, rendered-content removal, payment response-loss retry and initial-409 UI interaction were inspected/documented, not newly executed in a browser. The full suite, direct restore, physical camera/original-document handling and actual shared-device/network-loss rehearsal were not rerun. Historical results above do not close these checks.

## Remaining checks outside this local rehearsal

Rewalk the UI on actual reception/member devices with camera and original-document handling before a pilot. Confirm network loss/reconnect and response-loss interactions on that equipment. No new complete browser walkthrough was recorded for this documentation task.

The [pilot gates](../reception-pilot.md) and [privacy inventory](../privacy-readiness.md) remain open: approved notices and policy-version capture; legal retention/anonymization validation; daily encrypted external backup and real-copy restore/expiry; key custody, D1/R2 consistency and restore release criteria; hosted configuration/CPU/capacity; named incident contacts and an approved real-data response procedure. No RTO/RPO, incident notification deadline or export/retention permission is selected here. Those gaps do not block this synthetic operations manual; they do block treating it as production readiness.

MEMORY.md is owned by the parent task and was left unchanged. Deployment, push, PR, merge and GitHub mutations were excluded.
