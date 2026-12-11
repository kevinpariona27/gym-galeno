# Proposal: Equipment fault and maintenance log (Issue #45)

> **Status: Review-only draft.** The candidate rules, permission rows, acceptance examples, and [standalone OpenAPI draft](issue-45-equipment-log.openapi.yaml) are not confirmed policy, implemented behavior, or permission grants. They do not replace or update [requirements](../requirements.md), the [permission matrix](../permissions.md), or any active [API contract](../api/README.md). Unlisted actions remain denied. No implementation, schema change, deployment, or real-data use is authorized by this proposal.

## Evidence and candidate rules

The exact wording below comes from the maintainer's scope decisions for [issue #45](https://github.com/kevinpariona27/gym-galeno/issues/45). These are candidates for review, not new authoritative rule IDs.

| Candidate | Proposed interpretation | Exact evidence |
| --- | --- | --- |
| Log contents | Record a machine, a fault, and performed maintenance with the maintenance date. | S1: “Máquina, falla y mantenimiento realizado con su fecha” |
| Administration | Administration consults and registers faults and explicitly closes them. For this draft, the requested Admin-only boundary also covers machine and maintenance records. | S2: “Solo Administración: consultar, registrar y cerrar fallas”; S1: “Máquina, falla y mantenimiento realizado con su fecha” |
| Informative use | The log is informational; its fault state does not automatically block any operation or grant an otherwise denied operation. | S3: “Solo informar: no bloquear automáticamente ninguna operación” |
| Preparation only | Prepare rules, permissions, and a local contract for review without implementation. | S4: “Preparar reglas, permisos y contrato local para revisión, sin implementar” |
| Fault closure | Admin closes a fault explicitly. Neither recording nor linking maintenance is required for closure, and recording maintenance never closes a fault. | S5: “Cerrar explícitamente, sin exigir un mantenimiento asociado” |

Applying the Admin-only boundary to machine and maintenance actions is a draft interpretation for review; S2 alone explicitly names faults. The proposal does not claim that the quoted words settle machine identifiers, fields, editing, retention, or optional links between maintenance and faults.

An open or closed fault is **not** an operational safety authorization, inspection result, or certification that a machine is safe to use. The proposal does not dictate independent safety decisions or override any existing eligibility, authorization, or operational rule.

## Candidate action-by-role matrix

`C` means a candidate grant and `N` a candidate denial, using the notation of the existing matrix. Nothing here changes that matrix. Public access is denied for every row. Machine and maintenance permissions apply the explicit Admin-only scope requested for this draft, not an independent permission implied by S1 alone.

| Candidate action | Admin | Reception / Cashier | Trainer | Member | Exact evidence |
| --- | --- | --- | --- | --- | --- |
| Consult or register a machine | C | N | N | N | S1: “Máquina, falla y mantenimiento realizado con su fecha”; S2: “Solo Administración: consultar, registrar y cerrar fallas” |
| Consult or register a machine's fault | C | N | N | N | S1: “Máquina, falla y mantenimiento realizado con su fecha”; S2: “Solo Administración: consultar, registrar y cerrar fallas” |
| Consult or register a machine's dated, performed maintenance | C | N | N | N | S1: “Máquina, falla y mantenimiento realizado con su fecha”; S2: “Solo Administración: consultar, registrar y cerrar fallas” |
| Explicitly close a fault | C | N | N | N | S2: “Solo Administración: consultar, registrar y cerrar fallas” |

## Contract sketch and proposed technical conventions

The [draft contract](issue-45-equipment-log.openapi.yaml) is self-contained and uses JSON syntax, a YAML 1.2 subset, so it can also be parsed without adding a YAML dependency. Its paths are illustrative and relative to `/api/v1`. It proposes only list/create for machines, faults, and performed maintenance, plus a separate fault-closure action. A machine scopes the fault and maintenance lists. Closure requires no maintenance record or link; optional linkage for traceability is not specified. No edit, delete, reopen, scheduling, or operational-control endpoint is proposed.

Technical choices below are **proposed for review**, not newly confirmed policy:

- Like the [staff dashboard contract](../api/staff-dashboards.openapi.yaml) and [front-desk contract](../api/front-desk.openapi.yaml), use a `session` cookie for staff authentication; deny a missing, invalid, expired, or member-only staff session with `401`, and deny the wrong staff role or a staff account subject to the password-change gate with `403`. Existing cross-origin protections for writes also apply. Authentication and authorization precede input and target checks, subject to that existing origin guard.
- Use `200` for lists and successful explicit closure, `201` for creation, `400` for invalid input, and `404` for an authorized request for an absent target. Errors make no changes; every response is `Cache-Control: no-store`. These choices follow existing local contracts and are not a claim that the proposed endpoints exist.
- The performed date is supplied explicitly as a valid `YYYY-MM-DD` calendar date in `America/Lima`, consistent with [requirements](../requirements.md) and existing date schemas. It is a date, not a UTC instant. The draft does not choose a policy for past or future dates or default a missing date.
- The wire names, opaque identifiers, minimal text fields, JSON shapes, list grouping, `open`/`closed` representation, and response choices are provisional. An explicit close changes a represented open fault to closed; recording maintenance alone does not implicitly close it. Retry and already-closed semantics remain open.

## Illustrative acceptance cases — not executed

All identifiers, descriptions, and dates below are synthetic examples; these are review cases, not authoritative acceptance IDs or evidence of implementation. They use the draft's proposed status codes and schema.

1. **Admin machine:** With a valid Admin staff session and the password-change gate satisfied, `POST /equipment/machines` with `{"name":"Stationary bike"}` returns `201` and `{"machineId":"m-01","name":"Stationary bike"}`. A subsequent machine list returns that machine.
2. **Admin fault:** For `m-01`, `POST /equipment/machines/m-01/faults` with `{"description":"Pedal makes noise"}` returns `201` and a fault with `faultId: "f-01"`, `machineId: "m-01"`, that description, and `status: "open"`. A subsequent fault list returns it.
3. **Performed maintenance with its date:** For `m-01`, `POST /equipment/machines/m-01/maintenance` with `{"description":"Adjusted pedal","performedOn":"2026-12-07"}` returns `201` and a maintenance record with `maintenanceId: "mt-01"`, `machineId: "m-01"`, that description and date. A subsequent maintenance list returns it. Before an explicit closure the fault list still shows `f-01` as open; no maintenance-to-fault link is inferred.
4. **Explicit closure, without maintenance:** In a separate fixture with an open `f-01` and no maintenance records for `m-01`, `POST /equipment/machines/m-01/faults/f-01/closure` returns `200` and the same fault with `status: "closed"`. A subsequent fault list shows it closed and the maintenance list stays empty. No linked maintenance is required, and no safety judgment is implied.
5. **Denied roles and invalid data:** For each list, create, and closure action, Reception and Trainer staff sessions receive `403`; a member-only session and no valid staff session receive `401`. A staff session requiring a password change receives `403`. A create or closure denial leaves all machine, fault, and maintenance lists and their counts unchanged when inspected later by Admin. An invalid or missing performed date receives `400` and leaves those lists and counts unchanged. Absent authorized targets receive `404` without changes. These are proposed examples, not observed results.
6. **Informative only:** With all other inputs and existing eligibility rules held constant, compare an unrelated otherwise-eligible entry or payment with no fault, an open fault, and a closed fault: the log adds no automatic block or authorization in any case. Existing denials remain denials. This is not a machine-use safety test.

## Open decisions before any implementation

- Is optional linkage between faults and maintenance useful for traceability? Does a closure need a separate reason or evidence outside the maintenance log? Neither is decided here; maintenance is not required for closure.
- May machine, fault, or maintenance records be edited or corrected? May faults be reopened? Who may perform any such action, and what audit history is required? No action is granted or endpoint added here.
- What retention, deletion, and legal-review policies apply to these records? Existing retention rules for other data do not automatically settle this question.
- Which past or future performed dates, if any, should be accepted? Are there required details beyond the illustrative machine name and descriptions?
- How should repeated creation, lost responses, concurrent closure, or closure of an already-closed fault behave? No replay or conflict policy is chosen.

Resolve the applicable decisions, confirm candidate business rules and permissions with evidence, and link authoritative acceptance scenarios to an approved contract before proposing runtime work under the existing OpenAPI-first requirement. Contract validation is structural only and does not establish authorization or runtime behavior.
