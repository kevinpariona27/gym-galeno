# U8 — local synthetic check-in benchmark
One local evidence slice after the dashboard. The B72 target is 500 members, five simultaneous staff devices and p95 server time below 500 ms in a test environment; local loopback timings do not establish that server-only target or Cloudflare readiness.

## Specs

- S1 — “continuemos”
- S2 — “Medir capacidad y latencia (recomendado)”

## Tasks

- T1 [S1–S2] route=gentle-ai-worker + parent; status=done; commit=769697c — Fixed, isolated synthetic benchmark runner and public validation tests. Risk: item 4 (driver concurrency and correctness of samples).
- T2 [S1–S2] route=parent + gentle-ai-verify; status=done; commit=769697c (verified benchmark and evidence) — Obtain measured repeatable runs, independent methodology/invariant check and local evidence with explicit metric limitations.

## Log

- L1 — “continuemos”
- L2 — “Medir capacidad y latencia (recomendado)”
- L3 — U8 dashboards closed at `1680e51`; preserve prior B78/A59 working-tree edits. Scope includes actual local U5 QR and physical-DNI check-in with synthetic D1/R2, not remote load, generic targets or data, test environment authorization, publication, or deployment. Measure and label Node monotonic request-to-response/flow times as local simulator/loopback wall clock; no trusted server-only instrumentation or B72/cloud claim. QR issuance and human handling are not included in timed staff flows. Keep the load fixed, bounded and opt-in; routine test suite uses smoke only.
- L4 — Worker mxc8qwth-14-ujxa observed missing CLI RED 0/2, then GREEN 2/2 smoke. Parent found the original throughput denominator included QR issuance and the wrapper rebuilt the Hono app per request; added a semantic RED for measured `issue:201` and fixed pre-issuance, measured status accounting and fixed per-phase app instances. The final focused 2/2 and syntax checks passed; installed Miniflare `5.20261201.0-beta`. Job-28 runs default measurements with no parallel build/test/verifier.
- L5 — Job-28 passed all three independent 500-member runs with five logical lanes, 250 QR/250 DNI, zero failures and exact attendance matching. Mixed-flow p95 55.84/54.59/51.58 ms; QR 58.57/61.21/54.97 ms, DNI 40.95/41.27/37.78 ms; throughput 121.83/121.82/124.71 successful flows/s. Raw JSON retained and checked against expected counts/order/denominator. These are Node elapsed Miniflare request-response timings, not server-only B72 proof. Independent verifier mxc8wvwh-15-7cmy reviewed method and smoke only, not the measured run.
- L6 — Independent verifier mxc8wvwh-15-7cmy: S1/S2 met for local methodology, 2/2 in scratch and direct smoke 10 verified/0 errors/peak 5. Observed unsupported arguments denied; inspected distinct session/lane bounds, pre-issuance, warm-up, nearest-rank and count-to-throughput arithmetic. No concrete blocker, no independent rerun of the default or B72 server-only claim. Job-29 full serial suite then completed.
- L7 — Job-29 passed all 98 serial tests, standalone build, docs (93 B, 8 P, 72 A, 55 links) and diff checks. `769697c` contains the runner, smoke tests, raw report and guide. No shared runtime behavior or existing CLI changed, no remote measurement or publishing. U8 still needs privacy readiness and Word evidence; B72 server-only proof remains pending.
