# U8 — local staff dashboards and metric definitions
Scope: one role-scoped dashboard delivery after the restore drill. Contract before implementation, synthetic local validation only, no deployment or publication.

## Specs

- S1 — “continua”; “Métricas y panel por rol (recomendado)”
- S2 — “Hoy y rango de fechas (recomendado)”
- S3 — “Mostrar ventas y canceladas aparte (recomendado)”
- S4 — “En la fecha de la reversión (recomendado)”
- S5 — “Entrenamientos completados (recomendado)”

## Tasks

- T1 [S1–S5] route=gentle-ai-worker + parent; status=done; commit=15574cf — Dashboard metric policy, role matrix, local OpenAPI and acceptance links.
- T2 [S1–S5] route=gentle-ai-worker + parent; status=done; commit=a0b2f56 — Local role-scoped dashboard API and public synthetic tests. Risk: items 2 and 4.
- T3 [S1–S5] route=gentle-ai-worker + parent (human-authorized fallback); status=done; commit=a0b2f56 — Staff dashboard UI against verified API; no broader admin workflow. Risk: item 2 (private staff data and role scope).
- T4 [S1–S5] route=parent + gentle-ai-verify; status=done; commit=a0b2f56 (verified runtime) — Independent role/financial read verification, browser and serial checks and documentation of local closure.

## Log

- L1 — “continua”; “Métricas y panel por rol (recomendado)”
- L2 — “Hoy y rango de fechas (recomendado)”
- L3 — “Mostrar ventas y canceladas aparte (recomendado)”
- L4 — “En la fecha de la reversión (recomendado)”
- L5 — “Entrenamientos completados (recomendado)”
- L6 — Synthetic restore closed at `24354dd`. Preserve pre-existing B78/A59 edits in `MEMORY.md`, `docs/delivery-plan.md` and `docs/requirements.md`. B60/B69/B70/A54 govern dashboard scopes and blind close. Metrics must not disclose drawer figures or financial reports while a cash session is open. Existing Admin-only audit endpoints remain separate. B72 capacity/latency benchmarking, privacy/legal, academic Word, external backups, publication and deployment are not part of this slice.
- L7 — Contract and v0.15 B89–B93/A68–A72 committed first as `15574cf`; parent made Admin completed-workout count explicit under the all-indicators grant. U8 dashboard OpenAPI and docs passed (93 B, 8 P, 72 A, 52 links). Unrelated B78/A59 changes remain unstaged. API implementation can now begin without a schema migration or production step.
- L8 — API worker mxc7y1y5-z-11s2 mounted all three dashboard routes; RED unauthenticated 404 vs 401, GREEN 1/1 grouped, OpenAPI valid. Parent host types passed. Worker reported partial evidence for member sessions, multi-payment/renewal and Lima midnight. Test-only follow-up covers those before T2 close; live race and read-time guards go to independent verification.
- L9 — Test-only worker mxc83tzf-10-5kyy passed 2/2 focused, extending member denial, exact Lima midnight, multiple payments/reversals and original-cohort cancellation including a synthetic renewal row. U3 renewal creation itself is not being retested. Human selected verbatim “Autorizar gentle-ai-worker para este panel” after the previous Antigravity headless MCP denial remained unresolved; no Antigravity permission change or retry.
- L10 — UI worker mxc87u33-11-cyiz delivered `/staff`. Unit RED/GREEN for helpers, GREEN 2/2 and PWA safety 4/4, typecheck and web build passed after correcting NodeNext import extensions. Parent isolated Chromium counts two Admin/Reception entries and one Trainer assigned entry/completion, wrong-role 403 and no member PII. Browser job-25 stopped on an over-exact role selector; job-26 fixed the test locator, then passed 390px no-overflow, real U4 open/close finance hiding/restoration, blocked stale results after range/role changes and deferred responses, offline clearing, no extra writes or storage, and member root preserved. Parent docs link `/staff`; job-27 full serial checks was underway.
- L11 — Independent verifier mxc87u36-12-u752 found no blocker: S1–S5 met, 2/2 focused plus 13/13 scratch probes, including forced cash opening, session/role revocation and Trainer reassignment between initial auth and the aggregate read. A true simultaneous DB interleaving and remote D1 were not exercised. UI spot check found ephemeral data, no-store, same-origin contract paths and invalidation on stale/offline; unchanged SW excludes APIs. Browser proof is separate. Reflowed one shared-line SQL invocation without changing its template contents.
- L12 — Job-27 passed all 96 serial tests (no skips or cancellations), standalone Worker, project types, built PWA, seven OpenAPI contracts, docs and diff. Runtime `a0b2f56`; verification remains synthetic/local. B72 benchmarking, legal/academic readiness, external backup, publication and Cloudflare deployment remain separate.
