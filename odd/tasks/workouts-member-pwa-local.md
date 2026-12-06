# U7 — local workout sessions, history and member PWA
Scope: delivery-plan U7 after U5/U6. Contract before runtime; isolated synthetic data only, no publishing or deployment.

## Specs

- S1 — “continua”
- S2 — “Sí, exigir un ingreso del día (recomendado)”
- S3 — “Avance automático (recomendado)”
- S4 — “Retomar la sesión abierta (recomendado)”
- S5 — “Bloquear cambios de inmediato (recomendado)”

## Tasks

- T1 [S1–S5] route=gentle-ai-worker + parent; status=in_progress; commit=— — Policy, permissions, U7 API and acceptance traceability before behavior.
- T2 [S1–S5] route=parent; status=pending; commit=— — Local workout sessions, sets, history and race-safe eligibility. Risk: items 2 and 4.
- T3 [S1–S5] route=frontend-hydrogen + parent; status=pending; commit=— — Member PWA against the finished API, local rest timer and static-only cache/offline notice. Risk: items 2 and 5 (private caching and frontend setup).
- T4 [S1–S5] route=parent + gentle-ai-verify; status=pending; commit=— — Full suite, independent safety checks, browser proof and local closure.

## Log

- L1 — “continua”
- L2 — “Sí, exigir un ingreso del día (recomendado)”
- L3 — “Avance automático (recomendado)”
- L4 — “Retomar la sesión abierta (recomendado)”
- L5 — “Bloquear cambios de inmediato (recomendado)”
- L6 — U5/U6 local verified; U6 closure `4f5bed8`. Preserve pre-existing B78/A59 working-tree edits. In-session continuation for natural expiry/new overdue debt ends at the existing four-hour cap; administrative cancellation of the membership used to authorize start is distinct. U7 is not U8 operational deployment/backup/dashboard scope. Unlisted staff session authoring or deletion remain denied. Member PWA follows the contract, and its local timer never extends the server session; no offline queue or private API cache.
