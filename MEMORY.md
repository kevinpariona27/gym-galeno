# MEMORY.md — project state

Short, current snapshot for anyone (human or agent) resuming work. Update it at the end of each session; details live in `docs/`.

## Current state (2026-12-05)

- Phase: **U1 complete; U2–U7 implemented locally**. The requirements document remains the policy source; B77 requires DNI at first-admin/bootstrap and staff creation. A46 now aligns with existing B48: the fifth failed activation attempt locks the code.
- Current branch `feature/synthetic-checkin-benchmark`: [U8 local benchmark](docs/synthetic-checkin-benchmark.md), `769697c`. Three independent Miniflare runs consumed 500 synthetic members and five logical staff lanes each, with 1,500 distinct run-scoped verified check-ins and zero errors. Mixed local p95 51.58–55.84 ms; B72 server-only latency and Cloudflare capacity remain unverified. Serial 98/98, local build/docs, independent methodology and smoke checks passed.
- U8 dashboards branch `feature/staff-dashboards-local`: [U8 dashboard evidence](odd/tasks/staff-dashboards-local.md), contract `15574cf`, implementation `a0b2f56`. Three role-specific local API snapshots and `/staff` UI verified with 96 serial tests, 13 independent probes and Chromium against synthetic D1. Admin finance is withheld whenever a cash session is open. No B72 benchmark or production claim.
- U8 restore branch `feature/synthetic-restore-drill`: first U8 slice, [isolated synthetic D1/R2 restore](docs/synthetic-restore-drill.md), implemented in `508ab69`. An independent destination retained five linked D1 records and the synthetic R2 PNG, bytes and ownership metadata. All 92 serial tests and documentation checks passed. No external copy, schedule, production retention or real data.
- U7 branch `feature/workouts-member-pwa-local`: [U7 evidence](odd/tasks/workouts-member-pwa-local.md), contract `9e67f5f`, backend `4b65321`, PWA `ef4e375`. Local workouts, actual sets, protected history and member PWA verified on synthetic Chromium/D1. The serial run passed 88/89; the one outdated TS-only expectation was updated for the web JSX entry, and the affected 10/10 checks plus both builds, types and six OpenAPI contracts passed. The final candidate was not rerun as a full suite. No live Cloudflare or browser installation certification.
- U6 branch `feature/training-routines-local`: [U6 evidence](odd/tasks/training-routines-local.md), contract `b0e7aca`, runtime `67d64db`. Local catalog, shared templates, trainer assignments and independent active routines are implemented. All 83 tests passed serially, plus 11 upgrade/differential checks and six independent probe files. No workout execution, PWA or remote infrastructure.
- U5 branch `feature/entry-attendance-local`: [U5 evidence](odd/tasks/entry-attendance-local.md), contract `f4da328`, runtime `b9506b8`. Six local entry/attendance operations implement own QR, private photo confirmation, original-DNI fallback and Admin rejection audit. All 78 tests, 11 migration/CLI differential comparisons and 20 independent synthetic probes passed. No photo provisioning UI, offline UI or remote D1/R2 verification.
- U4 branch `feature/payments-cash-local`: [U4 evidence](odd/tasks/payments-cash-local.md), contract `b1045a7`, runtime `3d4e09d`. Local D1 records confirmed payments, immutable blind cash closes and audited reversals. All 68 tests, nine CLI/loopback differential comparisons and independent financial probes passed. No real payment-provider calls, refunds or deployment.
- U3 branch `feature/memberships-local`: [U3 evidence](odd/tasks/memberships-local.md), contract `8ffc598`, runtime `1f9be52`. Eight membership operations run locally: public catalog, Admin-only prices, sales/renewals, private balances, deadlines and cancellation. Full suite 60/60 before the no-backdating refinement; final focused 5/5. Independent auth/financial integrity probes passed for the main U3 candidate. No payment recording or entry enforcement in U3.
- U2 operator baseline `feature/sole-admin-recovery-local`: `36b9446` adds [operator-only sole-Admin recovery](odd/tasks/sole-admin-recovery-local.md). Full suite 54/54 before the eligibility and UTF-8 refinements; final affected CLI file 6/6 and independent targeted checks passed. Real email and legal readiness remain outstanding.
- U2 HTTP baseline `e62476b`: [closure evidence](odd/tasks/identity-closure-local.md) records 53 passing tests and the independent HTTP verifier's setup failure.
- Own-profile baseline `feature/member-own-profile-local`: `da190d3` adds `PATCH /me/profile`, member-only own-account authorization, and local migration 5 for atomic email verification state. All 44 serial tests, build/typecheck/OpenAPI/docs, six CLI differential checks, independent scoped verification and native review `review-ff221c8890984386` passed. Verification generation was checked structurally; there is no HTTP token issuance or delivery yet. The native non-blocking coverage advisory R3-001 is recorded in the task document.
- Member onboarding baseline `feature/member-onboarding-local`: `919a900` aligns A46 and password schema; `b73b96c` adds registration and in-person issuance; `b4552ea` adds activation and sign-in. The 42-test serial suite, build, typecheck, OpenAPI, docs and independent scoped checks passed. One parallel run timed out in the existing loopback server test; the original timeout passed in the serial run. Registration/issuance native review `review-4c60bddcf30b18ed` closed approved and acknowledged. Native review of activation/sign-in was declined for that candidate; no lineage or native approval. All runtime checks used synthetic local D1 only.
- Staff baseline on `feature/staff-identity-local`, based on contract closure `a57d526`. U1 tooling and U2 contract are reviewed; see their completed task documents. Staff-DNI extension has semantic RED/GREEN and all15 prior/contract tests passed before runtime work. Public Miniflare local D1 rollback/persistence was empirically verified. Five staff HTTP operations, operator CLI and loopback server passed 35 current tests/build/typecheck/API/docs; clean npm ci verified the 34-test baseline before the final CLI-only UTF-8 correction. Shared CLI/server lock and deterministic credential/lock grant races passed. Independent S1–S4 verification passed, including 34 grouped tests and additional real-workerd/startup/bootstrap probes; its sole staging blocker was corrected and focused-rechecked (4/4). Native review `review-d1346cea228fea99` approved/acknowledged the bounded UTF-8 correction; reviewed code is committed as `1cd9be3`. Loopback-only limitations remain recorded in the local guide. No real administrator, full application, remote repository or Cloudflare resource created.
- Tooling: Node.js v24.21.0/npm 11.19.0; TypeScript 7.0.2, local Wrangler 4.171.0 and Workers types 5.20261203.1 installed with lockfile. Global `cf` v0.15.0 also verified. Saved Cloudflare session and read-only account query work via `env -u CLOUDFLARE_API_TOKEN cf ...`; environment token otherwise overrides it and was rejected. No credentials were read or saved here; resource creation/deploy permissions remain untested.

## Key decisions already made

- One gym, one location, Peru, PEN, `America/Lima`.
- Plans (B03, B45): Daily S/7 (local calendar day), Traveler S/30 (one calendar month, max 3 entry days per Monday–Sunday week, no carry-over), Monthly S/70, Quarterly S/189 (−10%), Annual S/672 (−20%). **No Weekly plan.**
- Cancellation: admin only, immediate, unpaid balance voided, no refund (B33).
- Manual discount: admin only, with reason, max 15%, never stacks with fixed discounts (larger applies) (B32).
- Manual payments (cash, Yape, Plin); partial payments create debt with a deadline; overdue debt blocks entry.
- No refunds, no freezing, no offline mode, no manual access exceptions in MVP.
- Blind cash close; difference over S/10 needs justification; closes are immutable.
- Members log in with DNI + password (Peruvian DNI only); staff with email + password.
- Check-in: reception scans a signed QR valid 60 s, single-use, seeing the member's photo; DNI fallback with physical document check; one entry per member per local day (B16, B39, B46, B47).
- Members edit own workouts within 7 days; trainers edit assigned members' workouts of any age.
- A workout already in progress may finish after membership expiry.
- OpenAPI contract and permission matrix before implementation.
- Staff DNI is mandatory from creation and first-admin bootstrap (B77); original-document verification still requires authorized human checking, not just knowing the number.
- B48–B75: recommended defaults accepted in bulk by the user ("tu decide todo automticamnete lo recomendado"): activation 72 h / recovery 30 min / lockout 5 tries 15 min; one role per account; medical data only member, assigned trainer, admin; manual discount whole % 1–15; overdue debt on any membership blocks; no zero/over-payments; unique Yape/Plin refs; opening float counted; edit window = today + 6 previous local dates, read-only while blocked; sessions auto-close after 4 h; retention 2 y anonymize / 5 y financial (legal check pending); daily backups to an external S3-compatible provider; Resend for email; HMAC-SHA256 QR.

## Remaining (real-world actions, not design decisions)

1. Legal validation of consent, retention and medical data (B44, B73).
2. Accounts: Resend + sender domain, external backup provider, Cloudflare access.
3. Explicit approval for any paid resource, deploy or production data change.

## Next step

U8 local readiness is partial: the synthetic restore drill, role dashboards and local check-in benchmark are complete. Privacy readiness evidence and the academic Word report remain; B72 still requires server-only timing in an authorized test environment. External accounts, legal approval, publishing and deployment remain separate. Production readiness is not delivered. Final deliverables are the Integrative Project in Word, the Cloudflare system and source code on GitHub. Local verification precedes publication and deployment; this note authorizes neither.

## Session log

- 2026-12-05: U2 contract unit: v0.7 adds B76/A57 (member-own/admin medical writes, separate consent/audit). OpenAPI3.1 has18operations; Redocly2.87 pinned;14tests/API/docs76B/8P/57A/typecheck/build passed, with clean npm-ci proof. Independent B1–B3 lifecycle blockers fixed once and focused-rechecked; native review-0c73c71bbacc6228 approved/acknowledged. Contract commit c040d90; no runtime behavior. R3-001 staff-DNI source remains non-blocking follow-up. Verifier scratch at C:/Users/kevin/AppData/Local/Temp/gpIhwipm/gaHrJjGJ/tmp.fQGyUCG5tR was not removed after a safety denial; do not bypass. Parent clean-install scratch was removed.

- 2026-12-05: U1 completed on `feature/local-foundation`: `a57fe63` specification baseline and `01f5a67` local tooling. Four tests/docs/typecheck/build/Wrangler passed; clean npm ci reproduced in deleted OS-temp scratch. Independent S1–S3 verification passed without blockers; native review approved/acknowledged. npm audit reported 0 vulnerabilities; esbuild/workerd install-script allowlist warnings remain visible, no blanket approval. Local synthetic PBKDF2 probe accepted 100000/100001/600000 iterations, not a maximum or production security verdict. No remote, cloud provision or deployment.

- 2026-12-04: Docs verified (IDs, acceptance coverage, links consistent). Added missing permission rows (profile edit, trainer assignment, exercise catalog, debt deadline, DNI check-in, dashboards, audit history) and DNI check-in open decision. Created `AGENTS.md` and `MEMORY.md`.
- 2026-12-04: Daily/weekly semantics resolved → local calendar days (B03 revision, A41, v0.5).
- 2026-12-04: Monthly S/70; Quarterly S/189 and Annual S/672 derived (B45, A42).
- 2026-12-04: Daily S/7; Weekly removed; Traveler S/30 added: one calendar month, 3 entry days per Monday–Sunday week (B03, B45, A43).
- 2026-12-04: Manual discount cap 15%, no stacking (B32 revision, A28).
- 2026-12-04: Cancellation admin-only, immediate, debt voided (B33 revision, A29).
- 2026-12-04: QR 60 s single-use, reception scans, DNI fallback (B39 revision, B46, B47, A35, A44, A45).
- 2026-12-04: User accepted all recommended defaults → B48–B75, A46–A56, permission matrix fully decided, delivery plan open list replaced by external actions (v0.6).
