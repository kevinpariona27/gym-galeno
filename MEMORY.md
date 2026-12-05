# MEMORY.md — project state

Short, current snapshot for anyone (human or agent) resuming work. Update it at the end of each session; details live in `docs/`.

## Current state (2026-12-04)

- Phase: **U1 complete; U2 identity contract reviewed, behavior not started**. Requirements v0.7 with B01–B76, P01–P08, A01–A57; business policies and accepted defaults are settled, with implementation compatibility checks still required. Permission matrix fully decided.
- Git initialized on `feature/local-foundation`; baseline commit `a57fe63` preserves existing specifications. Local empty TypeScript workspace scaffolds and pinned dependencies are installed; 4 tooling tests, docs, typecheck, build and Wrangler version passed. Independent verification and clean npm-ci reproduction passed; native review approved/acknowledged under `review-8227ce3f1e463f5d`. Tooling commit `01f5a67`; no business application implemented. No business application, Cloudflare resources or remote repository configured.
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
- B48–B75: recommended defaults accepted in bulk by the user ("tu decide todo automticamnete lo recomendado"): activation 72 h / recovery 30 min / lockout 5 tries 15 min; one role per account; medical data only member, assigned trainer, admin; manual discount whole % 1–15; overdue debt on any membership blocks; no zero/over-payments; unique Yape/Plin refs; opening float counted; edit window = today + 6 previous local dates, read-only while blocked; sessions auto-close after 4 h; retention 2 y anonymize / 5 y financial (legal check pending); daily backups to an external S3-compatible provider; Resend for email; HMAC-SHA256 QR.

## Remaining (real-world actions, not design decisions)

1. Legal validation of consent, retention and medical data (B44, B73).
2. Accounts: Resend + sender domain, external backup provider, Cloudflare access.
3. Explicit approval for any paid resource, deploy or production data change.

## Next step

U1 is complete under [task tracking](odd/tasks/local-foundation.md). U2 OpenAPI contract is reviewed under [U2 tracking](odd/tasks/identity-contracts.md), commit `c040d90`. Resolve the documented staff-DNI identity-source follow-up before implementing first staff credentials; no U2 endpoint behavior, email account, Cloudflare resource or deployment has been created.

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
