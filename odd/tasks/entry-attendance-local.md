# U5 — local entry and attendance
Scope: local delivery-plan U5 after U4; contract and permissions first. Synthetic data only; no publication or deployment.

## Specs

- S1 — “continua”
- S2 — “Pasar a DNI físico (recomendado)”

## Tasks

- T1 [S1–S2] route=gentle-ai-worker (context backstop) + parent; status=in_progress; commit=— — Contract, eligibility/identity-confirmation semantics, permissions and acceptance traceability.
- T2 [S1–S2] route=parent; status=pending; commit=— — Local QR issuance/consumption, private identity check, DNI fallback, attendance and audit. Risk: items 2 and 4 (authorization, privacy and concurrent writes).
- T3 [S1–S2] route=parent + gentle-ai-verify; status=pending; commit=— — Run focused, full-suite and independent checks on isolated local state, then record the closure.

## Log

- L1 — “continua”
- L2 — “Pasar a DNI físico (recomendado)”
- L3 — U4 is complete at `6b1493f`. Existing edits concerning B78/A59 in `MEMORY.md`, `docs/delivery-plan.md` and `docs/requirements.md` remain separate. U5 takes attendance rules from B03/B08/B16/B17/B39/B42/B46/B47 and uses current U3/U4 data; any new authorization must be explicit in the matrix. No real member data, secret values or cloud actions.
