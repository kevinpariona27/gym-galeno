# U6 — local exercise catalog, templates and assigned routines
Scope: delivery-plan U6 after U5 and identity, contract/permissions first. Synthetic local data only; no publication or deployment.

## Specs

- S1 — “continu”
- S2 — “Una activa; archivar la anterior (recomendado)”
- S3 — “Sí, compartir en solo lectura (recomendado)”
- S4 — “Solo su rutina, aun si está bloqueado (recomendado)”

## Tasks

- T1 [S1–S4] route=gentle-ai-worker (context backstop) + parent; status=done; commit=b0e7aca — Record policy and roles with exact evidence; verify U6 OpenAPI and acceptance links before behavior.
- T2 [S1–S4] route=gentle-ai-worker + parent; status=done; commit=67d64db — Local exercise catalog and shared/creator-edited templates, with independent snapshot storage. Risk: items 2 and 4.
- T4 [S1–S4] route=gentle-ai-worker + parent; status=done; commit=67d64db — Trainer assignment and immediate access change through the existing canonical assignment table. Risk: items 2 and 4.
- T5 [S1–S4] route=gentle-ai-worker + parent; status=done; commit=67d64db — Independent member routines, archive/replacement and protected own read. Risk: items 2 and 4.
- T3 [S1–S4] route=parent + gentle-ai-verify; status=done; commit=67d64db (verified runtime) — Full local suite, independent verification and local closure evidence.

## Log

- L1 — “continu”
- L2 — “Una activa; archivar la anterior (recomendado)”
- L3 — “Sí, compartir en solo lectura (recomendado)”
- L4 — “Solo su rutina, aun si está bloqueado (recomendado)”
- L5 — U5 completed at `7683e42`. Keep B78/A59 edits in `MEMORY.md`, `docs/delivery-plan.md` and `docs/requirements.md` separate. Trainer reads/management of member training are limited to their current assignment. U7 owns workout sessions, actual sets, timers, workout history, and PWA; preserve routine links for work already begun and do not claim U7 acceptance completion from U6.
- L6 — OpenAPI and policy v0.13 B82–B84/A61–A63 committed first as `b0e7aca`. OpenAPI lint and docs passed (84 B, 8 P, 63 A, 38 links). Zero-context staged insertion drifted around unrelated B78/A59 changes on the first attempt (no commit); exact staged requirements blob corrected the table placement, with both tables contiguous and prior edits still unstaged. U6 runtime will land as one delivery unit after its two dependent steps.
- L7 — Worker mxc169kd-f-kkhs mounted six T2 operations; HTTP RED 404 instead of 401 then GREEN. Parent reproduced CLI migrate replay failure (exit 1 and `Local identity operation failed.`), corrected migration DDL to be idempotent and added missing version-16 marker and a public repeat-migrate regression; focused 2/2 plus project types. Corrected missing regex backslash in the OpenAPI's names and verified literal `\S` and Redocly. Per-rule/race proof not backdated; T3 independent check planned.
- L8 — Worker mxc1d8ub-g-ojvf returned RED-only partial (404 vs 401; combined 2/3), no runtime. Narrow next mutation to trainer assignment, then routines. `member_trainer_assignments` is already the medical assignment authority; keep it canonical and do not grant any new medical permission. Preserve revisions separately if needed so clearing the assignment retains race protection.
- L9 — Worker mxc1giiq-h-vpxj mounted two trainer-assignment routes. Exact focused RED 404 vs 401 then GREEN 1/1 for set/change/clear, legacy assignment version, stale CAS and one-winner parallel update. Preserves the canonical assignment table and existing medical rules; only the revision metadata is new. The two routine routes remained T5 at that point.
- L10 — T5 worker mxc1km6i-i-l2dh: RED 1/3 (404 vs 401/403), GREEN 3/3, combined 5/5. Parent extended the member reads fixture to independently prove 7000 overdue through public staff balance before reading the routine as the member. Focused 3/3 and project typecheck passed. Full job-7, differential/upgrade job-8 and verifier mxc1rbv7-j-rjj6 launched.
- L11 — Job-8 passed all 11 differential and U5 upgrade checks with synthetic state. Concurrent default npm test run job-7 exited 1: 81 passing and two old runtime tests canceled by their original timeouts (split UTF-8 bootstrap, 20s; loopback migration/lock, 30s). No assertion failure reported. Job-9 runs the same complete test selection serially without widening a timeout or skipping a test, plus build/types/contracts/docs.
- L12 — Verifier mxc1rbv7-j-rjj6: S1–S4 met; focused 5/5 and six independent synthetic probe files passed. Confirmed public medical handover revokes old access, null clear preserves revision, competing routine writes and assignment changes remain atomic, stale refs leave state unchanged and an overdue member reads only their own routine. Reflowed seven SQL-bearing lines that exceeded the user's 120-character limit, with whitespace-only comparison against the verified staged candidate; focused job-10 checks the reflow. No live D1/Cloudflare tested.
- L13 — Corrected serial job-9 passed 83/83 (zero skips/cancellations), standalone Worker build, typecheck, all five OpenAPI files, docs and both diff checks. Job-10 passed 5/5 focused against the whitespace-only reflow, with project types and SQL-line check. Runtime `67d64db`; pre-existing B78/A59 edits remain unstaged. U7 workout execution, history, timer, PWA and policy gates remain out of this local unit.
