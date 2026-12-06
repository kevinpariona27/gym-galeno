# U8 — local staff dashboards and metric definitions
Scope: one role-scoped dashboard delivery after the restore drill. Contract before implementation, synthetic local validation only, no deployment or publication.

## Specs

- S1 — “continua”; “Métricas y panel por rol (recomendado)”
- S2 — “Hoy y rango de fechas (recomendado)”
- S3 — “Mostrar ventas y canceladas aparte (recomendado)”
- S4 — “En la fecha de la reversión (recomendado)”
- S5 — “Entrenamientos completados (recomendado)”

## Tasks

- T1 [S1–S5] route=gentle-ai-worker + parent; status=in_progress; commit=— — Dashboard metric policy, role matrix, local OpenAPI and acceptance links.
- T2 [S1–S5] route=gentle-ai-worker + parent; status=pending; commit=— — Local role-scoped dashboard API and public synthetic tests. Risk: items 2 and 4.
- T3 [S1–S5] route=frontend-hydrogen + parent; status=pending; commit=— — Staff dashboard UI against verified API; no broader admin workflow. Risk: item 2 (private staff data and role scope).
- T4 [S1–S5] route=parent + gentle-ai-verify; status=pending; commit=— — Independent role/financial read verification, browser and serial checks and documentation of local closure.

## Log

- L1 — “continua”; “Métricas y panel por rol (recomendado)”
- L2 — “Hoy y rango de fechas (recomendado)”
- L3 — “Mostrar ventas y canceladas aparte (recomendado)”
- L4 — “En la fecha de la reversión (recomendado)”
- L5 — “Entrenamientos completados (recomendado)”
- L6 — Synthetic restore closed at `24354dd`. Preserve pre-existing B78/A59 edits in `MEMORY.md`, `docs/delivery-plan.md` and `docs/requirements.md`. B60/B69/B70/A54 govern dashboard scopes and blind close. Metrics must not disclose drawer figures or financial reports while a cash session is open. Existing Admin-only audit endpoints remain separate. B72 capacity/latency benchmarking, privacy/legal, academic Word, external backups, publication and deployment are not part of this slice.
