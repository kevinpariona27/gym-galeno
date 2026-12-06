# U4 — local payments and blind cash close
Complete the local delivery-plan unit after U3, contract first. Synthetic state only; no remote or production action.

## Specs

- S1 — “continuemos”
- S2 — “Conservar el conteo enviado (recomendado)”
- S3 — “Recepción y Admin (recomendado)”

## Tasks

- T1 [S1–S3] route=parent; status=done; commit=b1045a7 — Record decisions and verify the U4 OpenAPI, permissions and acceptance links before behavior.
- T2 [S1–S3] route=parent + gentle-ai-worker (context backstop); status=done; commit=3d4e09d — Implement atomic local payments, reversals and blind close with focused public tests. Risk: item 2 (financial authorization), item 4 (atomic concurrent writes).
- T3 [S1–S3] route=parent + gentle-ai-verify; status=done; commit=3d4e09d (verified runtime) — Run the complete local suite and independent financial verification; record closure.

## Log

- L1 — “continuemos”
- L2 — “Conservar el conteo enviado (recomendado)”
- L3 — “Recepción y Admin (recomendado)”
- L4 — U3 closed at `d671e4a`. Pre-existing edits in `MEMORY.md`, `docs/delivery-plan.md` and `docs/requirements.md` remain separate. U4 source policy: current requirements and permission matrix; no production release, real payments or physical refunds.
- L5 — U4 OpenAPI validation and documentation checks passed (81 B, 8 P, 60 A, 30 local links); `git diff --check` passed. Initial Redocly lint caught unquoted commas in two inline responses; corrected the scalars and rechecked before runtime.
- L6 — Parent job-1 built the baseline and observed public HTTP RED: 0/6, missing U4 route returned 404 instead of 401/201. Added migration 14 and handlers after RED; route hookup, GREEN and independent verification were outstanding at that point.
- L7 — Worker mxbz94ba-2-g6iq mounted the handlers and added concurrency and reference uniqueness cases: 0/8 before mounting, 8/8 after; scoped TypeScript and U4 OpenAPI passed. Worker reported standard build/typecheck as unavailable within its edit surfaces. Parent job-2 runs the complete suite and standard checks; job-3 compares the shared local CLI and loopback against the baseline. Independent U4 verifier mxbze9yk-3-t7d0 is active.
- L8 — Parent job-2 passed all 68 tests (including the standalone build), project typecheck, all three OpenAPI documents, documentation and whitespace checks. Differential job-3 matched its first six cases but ran recovery with an invalid test input (missing email and using `newPassword` instead of `temporaryPassword`). Corrected job-4 passed all nine comparisons of exit status and captured output (normalizing generated staff IDs and loopback port), including loopback refusal/startup/shutdown, public plan response, migration replay and sole-Admin recovery. Scratch removed. The U4 quick path was added to the API guide; documentation checks still pass.
- L9 — Independent verifier mxbze9yk-3-t7d0: S1–S3 met, eight focused tests and seven isolated probes passed. Verified rejection preservation, ledger and drawer integrity under parallel calls, retained counts, queued/attached reversals, cancellation and immutable historical close totals. Two temporary probe fixture defects were corrected; no production code changed. SQL lines are at most 120 characters. Remote Cloudflare D1, actual payment servicing, check-in enforcement and deployment were not exercised. Reception/Admin may verify digital funds; a pending count only accepts a standalone justification. The next local unit is U5.
