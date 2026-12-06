# Local operator sole-Admin recovery — U2
Scope: isolated local D1 and operator CLI only; no HTTP route, real accounts, deploy or publishing.
Risk: items 2 (credentials/authorization), 3 (operator CLI), 4 (atomic revocation and operator lock).

## Specs

- S1 — User selected "Terminar el pendiente de U2 primero". Selected description: "Implementar y probar en local la recuperación por CLI, sin abrir una ruta HTTP ni usar cuentas reales."
- S2 — User selected "Verificación presencial del DNI — recomendado". Selected description: "Un operador autorizado verifica el documento original y lo coteja con la cuenta. La CLI exige confirmar esa revisión y que coincidan el correo y el DNI. El DNI no reemplaza el acceso al servidor."
- S3 — User-approved context: "En ambos casos, la CLI revocaría las sesiones y los tokens de recuperación anteriores, registraría la operación sin guardar la contraseña y exigiría cambiarla al entrar."

- S4 — User selected "Contar solo admins con contraseña — recomendado". Selected description: "Una cuenta pendiente no bloquea la recuperación del único administrador que ya tenía acceso. Con dos administradores con contraseña, la CLI sigue rechazando la operación."

## Tasks

- T1 [S1–S4] route=parent; status=done; commit=36b9446 — Document the operator contract first, then implement guarded rotation and run focused public CLI/HTTP tests.
- T2 [S1–S4] route=parent + gentle-ai-verify; status=done; commit=36b9446 — Compare existing operator commands, run one closing suite and independent authorization verification; document local closure.

## Log

- L1 — User: "continuemos"; chose local completion of the remaining U2 operator flow before starting U3.
- L2 — User chose the in-person original-document check with email/DNI match in addition to infrastructure access. The CLI checks the explicit attestation and account data; it cannot observe the physical check or establish that a person is the infrastructure owner. No real recovery action is authorized.
- L3 — Baseline a9c17ab with pre-existing changes in MEMORY.md, docs/delivery-plan.md and docs/requirements.md. Preserve them. B50/A47 and existing permission row establish CLI-only; explorer mxb63p84-3-99gg mapped existing bootstrap, shared local server lock and operator synthetic test seams. Follow focused iteration and new SQL lines ≤120 characters.
- L4 — Specified public CLI shape and limits in docs/api/staff-local.md before implementation. Job-23 RED showed missing command (`Invalid command or arguments.` instead of exact sole-admin refusal on migrated empty state). Implemented strict UTF-8 stdin attestation and recovery input, current migrations gate, guarded D1 rotation/revocation/audit under the local lease. Job-24 GREEN: build and all five tests of the affected operator file passed, including previous case preservation and public synthetic CLI–Worker recovery. No other tests run during iteration.
- L5 — Job-25 matched stdout/stderr/exit for three existing CLI scenarios across a9c17ab and candidate; the intentional help addition is present. Job-26 passed the single closing serial suite, 54/54 with no failures, cancellations or skips, and build/typecheck/OpenAPI/docs/diff checks. Independent mxb6av23-4-2puj passed S1–S3 on that candidate (5/5 plus isolated probes); identified two advisories: malformed UTF-8 accepted and a pending Admin can block both flows. No scratch cleanup attempted by parent after the child guard blocked it.
- L6 — Parent reproduced malformed UTF-8 public RED, then added strict streaming decoding only for the new recovery command (bootstrap unchanged). Job-27 GREEN 5/5. User chose "Contar solo admins con contraseña — recomendado". Job-28 RED confirmed rejection with a pending Admin. Changed both lookup and mutation to count only credentialed Admins. Job-29 GREEN 6/6 and build/typecheck/docs/diff passed. Independent delta verifier mxb7f6i5-5-ei9i passed 2/2 focused plus eight synthetic probes, including multibyte splits, malformed UTF-8, pending/multiple credentialed Admins and batch-time eligibility/credential changes. No second full suite. Runtime unit 36b9446. No cleanup attempted on reported verifier scratch, and no real recovery, publishing or deployment.
