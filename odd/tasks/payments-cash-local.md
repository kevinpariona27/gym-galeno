# U4 — local payments and blind cash close
Complete the local delivery-plan unit after U3, contract first. Synthetic state only; no remote or production action.

## Specs

- S1 — “continuemos”
- S2 — “Conservar el conteo enviado (recomendado)”
- S3 — “Recepción y Admin (recomendado)”

## Tasks

- T1 [S1–S3] route=parent; status=done; commit=contract commit — Record decisions and verify the U4 OpenAPI, permissions and acceptance links before behavior.
- T2 [S1–S3] route=parent; status=in_progress; commit=— — Implement atomic local payments, reversals and blind close with focused public tests. Risk: item 2 (financial authorization), item 4 (atomic concurrent writes).
- T3 [S1–S3] route=parent + gentle-ai-verify; status=pending; commit=— — Run the complete local suite and independent financial verification; record closure.

## Log

- L1 — “continuemos”
- L2 — “Conservar el conteo enviado (recomendado)”
- L3 — “Recepción y Admin (recomendado)”
- L4 — U3 closed at `d671e4a`. Pre-existing edits in `MEMORY.md`, `docs/delivery-plan.md` and `docs/requirements.md` remain separate. U4 source policy: current requirements and permission matrix; no production release, real payments or physical refunds.
- L5 — U4 OpenAPI validation and documentation checks passed (81 B, 8 P, 60 A, 30 local links); `git diff --check` passed. Initial Redocly lint caught unquoted commas in two inline responses; corrected the scalars and rechecked before runtime.
