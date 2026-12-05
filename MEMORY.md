# MEMORY.md — project state

Short, current snapshot for anyone (human or agent) resuming work. Update it at the end of each session; details live in `docs/`.

## Current state (2026-12-04)

- Phase: **U1 local foundation in progress**. Requirements remain v0.6 with B01–B75, P01–P08, A01–A56; business policies and accepted defaults are settled, with implementation compatibility checks still required. Permission matrix fully decided.
- Git initialized on `feature/local-foundation`; baseline commit `a57fe63` preserves existing specifications. Local empty TypeScript workspace scaffolds and pinned dependencies are installed; 4 tooling tests, docs, typecheck, build and Wrangler version passed. Independent verification and clean npm-ci reproduction passed; native review is pending. No business application, Cloudflare resources or remote repository configured.
- Tooling: Node.js v24.21.0/npm 11.19.0; TypeScript 7.0.2, local Wrangler 4.171.0 and Workers types 5.20261203.1 installed with lockfile. Prior `cf` observation v0.15.0; Cloudflare account access not verified.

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

Finish U1 under [task tracking](odd/tasks/local-foundation.md): install pinned local tooling, run smoke/typecheck/build and independent verification, then resolve enabled native review. OpenAPI and U2 behavior remain outside the current U1 implementation.

## Session log

- 2026-12-04: Docs verified (IDs, acceptance coverage, links consistent). Added missing permission rows (profile edit, trainer assignment, exercise catalog, debt deadline, DNI check-in, dashboards, audit history) and DNI check-in open decision. Created `AGENTS.md` and `MEMORY.md`.
- 2026-12-04: Daily/weekly semantics resolved → local calendar days (B03 revision, A41, v0.5).
- 2026-12-04: Monthly S/70; Quarterly S/189 and Annual S/672 derived (B45, A42).
- 2026-12-04: Daily S/7; Weekly removed; Traveler S/30 added: one calendar month, 3 entry days per Monday–Sunday week (B03, B45, A43).
- 2026-12-04: Manual discount cap 15%, no stacking (B32 revision, A28).
- 2026-12-04: Cancellation admin-only, immediate, debt voided (B33 revision, A29).
- 2026-12-04: QR 60 s single-use, reception scans, DNI fallback (B39 revision, B46, B47, A35, A44, A45).
- 2026-12-04: User accepted all recommended defaults → B48–B75, A46–A56, permission matrix fully decided, delivery plan open list replaced by external actions (v0.6).
