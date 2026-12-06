# U5 — local entry and attendance
Scope: local delivery-plan U5 after U4; contract and permissions first. Synthetic data only; no publication or deployment.

## Specs

- S1 — “continua”
- S2 — “Pasar a DNI físico (recomendado)”

## Tasks

- T1 [S1–S2] route=gentle-ai-worker (context backstop) + parent; status=done; commit=f4da328 — Contract, eligibility/identity-confirmation semantics, permissions and acceptance traceability.
- T2 [S1–S2] route=gentle-ai-worker (context backstop) + parent; status=done; commit=b9506b8 — Local own-member QR issuance, token storage and binding; first runtime increment of U5. Risk: items 2 and 4.
- T4 [S1–S2] route=gentle-ai-worker + parent; status=done; commit=b9506b8 — QR single-use scan, DNI lookup, private photo retrieval and staff-bound preflight with rejection audit writes. Risk: items 2 and 4.
- T5 [S1–S2] route=gentle-ai-worker + parent; status=done; commit=b9506b8 — Atomic attendance confirmation, eligibility reread, concurrency, and bounded Admin rejection audit. Risk: items 2 and 4.
- T3 [S1–S2] route=parent + gentle-ai-verify; status=done; commit=b9506b8 (verified runtime) — Run focused, full-suite and independent checks on isolated local state, then record the closure.

## Log

- L1 — “continua”
- L2 — “Pasar a DNI físico (recomendado)”
- L3 — U4 is complete at `6b1493f`. Existing edits concerning B78/A59 in `MEMORY.md`, `docs/delivery-plan.md` and `docs/requirements.md` remain separate. U5 takes attendance rules from B03/B08/B16/B17/B39/B42/B46/B47 and uses current U3/U4 data; any new authorization must be explicit in the matrix. No real member data, secret values or cloud actions.
- L4 — Contract-first `f4da328`: six U5 operations; B47 v0.12 with exact evidence; bounded audit/photo access. Changed photo retrieval to POST because it records a prerequisite and specified 503 for unconfigured QR signing. U5 API lint and docs passed (81 B, 8 P, 60 A and 34 links). Existing unrelated B78/A59 edits remain unstaged.
- L5 — Worker mxc02hu0-6-v9v4 finished partial, ADD only an anonymous HTTP regression. Observed six route 404s vs required 401 (0/7 including parent test). No runtime, migration or GREEN. No worker remains active; narrow the next implementation to own QR issuance, then staff preflight, then confirmation/audit. Deliver one U5 runtime work unit.
- L6 — Worker mxc04yfn-7-5qcr implemented local own QR issuance and digest storage. Focused anonymous RED 404 vs 401 and GREEN using a provisional 200. Parent checked against the OpenAPI's 201, observed RED 200 vs 201 and fixed to GREEN 1/1. Remaining routes intentionally unmounted until T4/T5. `QR_SIGNING_KEY_HEX` is an injected hex representation of at least 32 random bytes.
- L7 — Worker mxc0aj49-9-a4yv mounted QR/DNI preflight and photo, observed public RED 404 vs 401. Its negative test filter still ran the T5 nested subtests, which failed as expected (6/9 overall). Parent's positive direct T2/T4 selection passed 2/2 with U5 lint and diff check, without changing or disabling the whole-route test; T5 will implement and verify the two missing routes. No attendance could be authorized until then.
- L8 — Worker mxc0f6jd-a-i97u mounted confirmation and Admin audit. Exact focused suite RED 5/9 including 404 vs 400/401, GREEN 9/9. U5 lint and host typecheck passed. It reported partial for missing positive QR, post-lookup debt, Traveler week and photo-change probes; hold T5 open and extend focused public coverage before final suite. Migration 15 remains unpublished and all verification uses synthetic state.
- L9 — Parent job-5 passed build and 11 public CLI/loopback comparisons, including existing U4 state startup refusing until migration, successful upgrade and unchanged identity status/plans. Scratch removed. Independent T3 verification mxc0li6v-c-cuuv launched against current application source while T5 test-only extension was active.
- L10 — Worker mxc0k9dx-b-m4y1 and parent expanded public boundaries. Final focused suite passed 10/10 including successful QR confirmation, invalidated photo, midnight overdue and expiry, cancellation after lookup, Traveler fourth-day rejection and Monday reset, and the 31-day audit range edge. These are regression/proof tests against already-mounted routes, not new RED evidence. Job-6 passed 78/78 inclusive of Worker build, project typecheck, four OpenAPI lints, documentation and whitespace checks. Staged whitespace check includes the new files. T3 independent verifier then completed.
- L11 — Independent T3 mxc0li6v-c-cuuv: S1/S2 met; 10/10 focused plus 20/20 isolated probes, including dynamic session guards, race winners, both exact TTL boundaries, audit result cap and five unavailable-photo modes. Four probe-only corrections were required, no source findings blocking delivery. Corrected stale API README completion statement, then U5 API lint, docs, and staged diff checks passed. R2 validation happens before the atomic D1 write, so no cross-store atomicity or exact mid-request replacement guarantee; no live Cloudflare, offline UI, photo provisioning or dashboard claimed. Follow-up hardening: handle/QR cleanup, audit for explicit negative attestation, and application-level limits before any live use. U6 is next.
