# Proposal: Equipment fault and maintenance log (Issue #45)

> **Status: Review-only draft.** [B116 and A107](../requirements.md) and the [permission matrix](../permissions.md) record the confirmed Admin-only consultation and registration of machines and performed maintenance and the fault actions. The required registration inputs and performed-date bounds are confirmed; examples, wire names, and the [standalone OpenAPI draft](issue-45-equipment-log.openapi.yaml) remain non-final and do not describe implemented behavior. They do not replace an active [API contract](../api/README.md). No implementation, schema change, deployment, or real-data use is authorized by this proposal.

## Evidence and candidate interpretation

The exact wording below comes from the maintainer's scope decisions for [issue #45](https://github.com/kevinpariona27/gym-galeno/issues/45). B116 records these decisions; additional interpretations are explicitly marked as proposals.

| Candidate | Proposed interpretation | Exact evidence |
| --- | --- | --- |
| Log contents | Record a machine, a fault, and performed maintenance with the maintenance date. | S1: “Máquina, falla y mantenimiento realizado con su fecha” |
| Administration | Only Administration consults and registers machines and performed maintenance, and consults, registers and explicitly closes faults. | S2: “Solo Administración: consultar, registrar y cerrar fallas”; S12: “Solo Administración para las cuatro acciones” |
| Informative use | The log is informational; its fault state does not automatically block any operation or grant an otherwise denied operation. | S3: “Solo informar: no bloquear automáticamente ninguna operación” |
| Preparation only | Prepare rules, permissions, and a local contract for review without implementation. | S4: “Preparar reglas, permisos y contrato local para revisión, sin implementar” |
| Fault closure | Admin closes a fault explicitly. Neither recording nor linking maintenance is required for closure, and recording maintenance never closes a fault. | S5: “Cerrar explícitamente, sin exigir un mantenimiento asociado” |
| Version 1 restrictions | Do not offer editing, deletion or reopening. | S6: “No ofrecer edición, borrado ni reapertura en esta versión” |
| Retention | Resolve retention before implementation; keep machines, open and closed faults, and performed maintenance without automatic expiry or purge in v1. Later retention remains open. | S7: “Resolver retención antes de autorizar implementación”; S8: “Conservar todo sin vencimiento automático en v1” |
| Uncertain creation | Consult the applicable records before registering again after an uncertain result; do not automatically retry. No deduplication guarantee is implied. | S9: “Consultar antes de volver a registrar” |
| Repeated closure | Return the already-closed fault without recording another closure. | S10: “Mostrar la falla ya cerrada” |
| Concurrent closure | Authorized concurrent calls persist exactly one closure and return the same closed fault to each caller. | S11: “Devolver la misma falla cerrada” |
| Required registration inputs | Require only the machine name, fault description, and maintenance description and performed date. No additional mandatory registration fields or input defaults. | S13: “Nombre, descripciones y fecha” |
| Performed date | Accept a valid America/Lima calendar date of today or any earlier date, without a retrospective limit; reject invalid and future dates. | S14: “Hoy o cualquier fecha anterior” |
| Version 1 exclusions | Do not offer or record fault-to-maintenance linkage or additional closure evidence in v1; maintenance remains scoped to its machine. | S15: “Sí, dejar ambos fuera de v1” |

S2 explicitly names faults; S12 confirms Admin-only consultation and registration of machines and performed maintenance. S13–S14 settle the required registration inputs and performed-date bounds. S15 excludes fault-to-maintenance linkage and additional closure evidence in v1; wire names, machine identifiers and other optional details remain open. The v1 retention decision does not settle future retention or the applicable legal review.

An open or closed fault is **not** an operational safety authorization, inspection result, or certification that a machine is safe to use. The proposal does not dictate independent safety decisions or override any existing eligibility, authorization, or operational rule.

## Action-by-role scope

`C` means a confirmed grant and `N` a denial, consistent with the [permission matrix](../permissions.md). Public access is denied for every row. These planning permissions do not establish implemented behavior.

| Action | Admin | Reception / Cashier | Trainer | Member | Exact evidence |
| --- | --- | --- | --- | --- | --- |
| Consult or register a machine | C | N | N | N | S1: “Máquina, falla y mantenimiento realizado con su fecha”; S12: “Solo Administración para las cuatro acciones” |
| Consult or register a machine's fault | C | N | N | N | S1: “Máquina, falla y mantenimiento realizado con su fecha”; S2: “Solo Administración: consultar, registrar y cerrar fallas” |
| Consult or register a machine's dated, performed maintenance | C | N | N | N | S1: “Máquina, falla y mantenimiento realizado con su fecha”; S12: “Solo Administración para las cuatro acciones” |
| Explicitly close a fault | C | N | N | N | S2: “Solo Administración: consultar, registrar y cerrar fallas” |

## Contract sketch and proposed technical conventions

The [draft contract](issue-45-equipment-log.openapi.yaml) is self-contained and uses JSON syntax, a YAML 1.2 subset, so it can also be parsed without adding a YAML dependency. Its paths are illustrative and relative to `/api/v1`. It proposes only list/create for machines, faults, and performed maintenance, plus a separate fault-closure action; those actions are Admin-only under B116. A machine scopes the fault and maintenance lists. Closure requires no maintenance record; fault-to-maintenance linkage and additional closure evidence are excluded in v1. No edit, delete, reopen, scheduling, or operational-control endpoint is proposed.

Wire and transport choices below are **proposed for review**; the stated B116 behaviors are confirmed:

- Like the [staff dashboard contract](../api/staff-dashboards.openapi.yaml) and [front-desk contract](../api/front-desk.openapi.yaml), use a `session` cookie for staff authentication; deny a missing, invalid, expired, or member-only staff session with `401`, and deny the wrong staff role or a staff account subject to the password-change gate with `403`. Existing cross-origin protections for writes also apply. Authentication and authorization precede input and target checks, subject to that existing origin guard.
- Use `200` for lists and successful explicit closure, `201` for creation, `400` for invalid input, and `404` for an authorized request for an absent target. Errors make no changes; every response is `Cache-Control: no-store`. These choices follow existing local contracts and are not a claim that the proposed endpoints exist.
- The performed date must be a valid `America/Lima` calendar date no later than today, with no retrospective limit. Invalid, future or absent dates are rejected; the date is never defaulted. The proposed wire format is `YYYY-MM-DD`, a date rather than a UTC instant.
- The required registration inputs are the machine name, fault description, and maintenance description and performed date, with no additional mandatory fields or input defaults. Wire names, opaque identifiers, JSON shapes, list grouping, `open`/`closed` representation, and response choices are provisional. An explicit close changes a represented open fault to closed; recording maintenance alone does not implicitly close it. An already-closed fault returns its existing closed representation; concurrent authorized callers receive the same closed fault with exactly one persisted closure.
- After an uncertain creation response, consult the relevant records before any new registration; do not automatically retry. No exactly-once creation or deduplication guarantee is implied. V1 retains machines, faults and dated performed maintenance without automatic expiry or purge; v1 offers no edit, delete or reopen action.

## Illustrative acceptance cases — not executed

All identifiers, descriptions, and dates below are synthetic examples; these supplement A107 but are not evidence of implementation. They use the draft's proposed status codes and schema; the Admin-only role scope is confirmed.

1. **Admin machine:** With a valid Admin staff session and the password-change gate satisfied, `POST /equipment/machines` with `{"name":"Stationary bike"}` returns `201` and `{"machineId":"m-01","name":"Stationary bike"}`. A subsequent machine list returns that machine.
2. **Admin fault:** For `m-01`, `POST /equipment/machines/m-01/faults` with `{"description":"Pedal makes noise"}` returns `201` and a fault with `faultId: "f-01"`, `machineId: "m-01"`, that description, and `status: "open"`. A subsequent fault list returns it.
3. **Performed maintenance with its date:** For `m-01`, `POST /equipment/machines/m-01/maintenance` with `{"description":"Adjusted pedal","performedOn":"2026-12-07"}` returns `201` and a maintenance record with `maintenanceId: "mt-01"`, `machineId: "m-01"`, that description and date. A subsequent maintenance list for `m-01` returns it without a fault link. Before an explicit closure the fault list still shows `f-01` as open; v1 offers and records no fault-to-maintenance linkage.
4. **Explicit closure, without maintenance:** In a separate fixture with an open `f-01` and no maintenance records for `m-01`, `POST /equipment/machines/m-01/faults/f-01/closure` returns `200` and the same fault with `status: "closed"`. A subsequent fault list shows it closed and the maintenance list stays empty. V1 offers no additional closure-evidence input and records none; no maintenance is required, and no safety judgment is implied.
5. **Denied roles and invalid data:** For each list, create, and closure action, Reception and Trainer staff sessions receive `403`; a member-only session and no valid staff session receive `401`. A staff session requiring a password change receives `403`. A create or closure denial leaves all machine, fault, and maintenance lists and their counts unchanged when inspected later by Admin. Each missing machine name, fault description, maintenance description or performed date, and an invalid or future performed date, receives `400` without defaulting the input and leaves those lists and counts unchanged. Absent authorized targets receive `404` without changes. These are proposed examples, not observed results.
6. **Informative only:** With all other inputs and existing eligibility rules held constant, compare an unrelated otherwise-eligible entry or payment with no fault, an open fault, and a closed fault: the log adds no automatic block or authorization in any case. Existing denials remain denials. This is not a machine-use safety test.
7. **Uncertain registration:** After the response to registering a fault is lost, do not automatically retry. Admin consults the fault list before deciding whether to register again. The draft promises no automatic deduplication or exactly-once creation.
8. **Repeated and concurrent closure:** Closing `f-01` again returns `200` and the same closed fault, without a second closure. If two authorized Admin calls close an open `f-01` concurrently, both receive that same closed fault and exactly one closure is persisted.
9. **Version 1 preservation:** Machine records, open and closed faults, and dated performed maintenance have no automatic expiry or purge. The version offers no edit or delete action for those records and no fault reopening.
10. **Lima date boundary:** With the Lima date at `2026-12-07`, maintenance dated `2026-12-07` or `1900-01-01` is accepted, while `2026-12-08` and invalid `2026-02-30` receive `400` and leave the lists and counts unchanged. After Lima midnight on `2026-12-08`, that date is accepted as today. Any earlier valid date is allowed without a retrospective limit.

## Open decisions before any implementation

- What correction, deletion, reopening or audit policy, if any, should apply after v1? No such action is offered in v1.
- What retention applies after v1, and what legal review is needed? The v1 no-expiry decision does not replace privacy and legal obligations for other data.
- Which wire names or optional details, if any, are useful alongside the confirmed registration inputs? No additional registration input is mandatory or defaulted.

Resolve the applicable open decisions and link A107 and the permission rows to a finalized contract before separately authorizing runtime work under the OpenAPI-first requirement. Contract validation is structural only and does not establish authorization or runtime behavior.
