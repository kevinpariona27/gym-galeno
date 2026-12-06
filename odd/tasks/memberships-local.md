# U3 local membership unit
Plans, pricing, discounts, periods, cancellation and balances. Contract and permissions precede behavior; local Worker/D1 only.
Risks: items 2 (permissions), 3 (financial contracts), 4 (concurrent prices, periods and balances). No payment recording, check-in, publication or deployment.

## Specs

- S1 — User: "continuemos" after the stated next step "U3: planes, descuentos, membresías, cancelaciones y saldos, empezando por OpenAPI y permisos".
- S2 — Sale/renewal selection: "Administración y Recepción — recomendado". "Ambos pueden vender y renovar. Los descuentos manuales, cancelaciones y cambios posteriores de vencimiento siguen reservados a Administración."
- S3 — Balance-read selection: "Administración y Recepción — recomendado". "Ambos pueden consultar saldos para gestionar ventas y cobros. Entrenadores y otros socios no pueden verlos." The preceding question explicitly retained access for the member to their own balance when blocked.
- S4 — Catalog selection: "Público, sin iniciar sesión — recomendado". "Cualquiera puede consultar los cinco planes y precios vigentes, sin acceder a membresías, saldos ni datos personales."
- S5 — "Durante la iteración corre solo los tests del archivo que tocas; la suite completa una vez al cerrar la unidad." and "Escribe SQL legible, sin líneas de más de 120 caracteres."

- S6 — User selected "No permitir fechas pasadas — recomendado". "Administración y Recepción pueden elegir hoy o una fecha futura. Una fecha pasada se rechaza sin crear la membresía ni cambiar el saldo."

## Tasks

- T1 [S1–S6] route=parent; status=done; commit=8ffc598 — Record permission decisions and validate U3 OpenAPI before behavior.
- T2 [S1–S6] route=parent; status=done; commit=1f9be52 — Local pricing, sales and renewals with public tests.
- T3 [S1–S5] route=parent; status=done; commit=1f9be52 — Local member/staff balances, deadline edits and cancellation with public tests.
- T4 [S1–S6] route=parent + gentle-ai-verify; status=done; commit=1f9be52 (verified runtime) — Verify authorization/financial invariants, shared boundaries and one closing suite.

## Log

- L1 — User: "continuemos". This follows the stated U3 next step. Working base 73314b4; leave pre-existing B78/A59 notes in MEMORY.md, docs/requirements.md and docs/delivery-plan.md intact.
- L2 — Read-only explorer mxb7v1ze-6-h3d9 mapped U3 rules and boundary. Existing B08/B59 are complementary (initial setting versus later audited change); B56 already specifies computed-amount half-up rounding. User separately confirmed S2–S4. U4 owns recording/verification of payments and cash; U5 owns entry decisions. No assumed extra role grants.
- L3 — Added permission rows and B79–B81/A60 plus version 0.10 on top of preserved pre-existing B78/A59 changes. The repository contract draft is docs/api/memberships.openapi.yaml; eight U3 operations, no payment/entry routes. `check:api` on both contracts and `check:docs` (81B/8P/60A) passed before implementing behavior. The long shell generator was truncated and produced no file; direct YAML write validated. Job-30 public catalog RED (404 vs 200); job-31 GREEN 1/1 against seeded base prices and derived quarterly/annual prices. Job-32 RED 404 vs 401 for new price change; job-33 GREEN 2/2, including role, strict integer input and half-up. Job-34 RED 404 vs 401 for sales; job-35 GREEN 3/3, including Lima day, January 31 month clamp, renewal, overlap and discount policy. Snapshotted price/role/renewal horizon are rechecked in the INSERT. T3 starts with balances, deadlines and cancellation.
- L4 — Job-36 RED 404 on the two new test scenarios. Job-37 GREEN 5/5 and typecheck: private/role-scoped balances, immutable sale prices, daily Lima boundary, deadline changes, partial-paid cancellation and preserved future renewal. Synthetic paid state was arranged only in the fixture; all assertions are HTTP. SQL length check for new statements passed. T4 begins.
- L5 — Job-38 differential did not complete: fresh isolated dependencies had not built the local DB package. Job-39 built it and matched exact stdout, stderr and exit for migrate/re-migrate/status/remote rejection/operator and server help. Job-40 runs the single serial closing suite. Independent verifier mxbays9q-7-t54o accepted S1–S5 on the original candidate (5/5 focused and six supplemental synthetic probes, including overlap, renewal concurrency, consistent pricing, deadline/cancellation races and role denials). The stale-role in-flight interleaving was inspected structurally only.
- L6 — User chose "No permitir fechas pasadas — recomendado" after the verifier advisory. Reopen T1/T2 for the newly clarified policy before touching implementation; other functionality remains checked.
- L7 — Job-40 passed the single closing serial suite 60/60 (no skips/cancellations), build, typecheck, both OpenAPI validators and docs/diff checks before adding S6. S6 RED showed 201 vs 400; then job-41 passed 5/5 in the U3 test file, typecheck and API/docs/diff. Did not repeat the full suite. Contract 8ffc598 and runtime 1f9be52 exclude pre-existing B78/A59 edits. No U4 payments/cash or U5 entry operations; no real data, GitHub or deployment. Verifier-reported scratch not removed by parent.
