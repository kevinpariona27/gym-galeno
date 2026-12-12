# Internal expiring-plans list: contract draft for issue #18

This draft describes a read-only list for Reception and Administration. It is not an active API contract or a permission grant. It does not change membership eligibility, renew a plan, contact a member, or require a scheduled job.

## Agreed scope

| Decision | Maintainer's selection |
| --- | --- |
| Lead time | “7 días — recomendado”: seven calendar days in America/Lima before the exclusive end. |
| Readers | “Recepción y Administración — recomendado”. |
| Continuous coverage | “Excluirlo — recomendado”; “Cualquier plan contiguo vigente o programado”: exclude the current plan when another active or scheduled, non-cancelled plan for the same member starts exactly on its exclusive end date, whether recorded as a sale or a renewal. |
| Display identity | “Nombre y acceso a la ficha — recomendado”: display the member's name, with an internal reference to open the member file. Do not display DNI in the list. |

Use the local business date and the existing exclusive end from B02 and B05 in the [requirements](../requirements.md). An exclusive end of December 18 means the final valid day is December 17 and the plan first appears on December 11. This is a calendar-date comparison, not an interval counted in hours. The list does not change entry eligibility or how overdue debt is handled.

## Proposed read contract

- One staff-only list read. Derive the reference date on the server in Lima. For an active plan, propose the comparison `today < endDateExclusive <= today + 7 calendar days`. Use existing stored membership dates and status as defined in the [membership contract](../api/memberships.openapi.yaml).
- Use the persisted membership dates and status for continuity; the current record does not distinguish the sale path from the renewal path. A cancelled plan or a plan that starts later does not exclude the current one. Continuity here is not a decision about admission or payment eligibility.
- Proposed minimum response: Lima reference date and a list of matching plans, with a member reference, member name, plan and exclusive end. The member reference is for opening the role's existing member view, without widening access to the Admin-only file. Review the API path, pagination and ordering before activating the contract. No DNI, phone, medical information, balances or attendance in the list response.
- Proposed role boundary: allow credential-ready Administration and Reception; deny Trainer, Member, public and staff accounts gated on password change. The [permission matrix](../permissions.md) is unchanged; individual balance and exact-DNI lookup permissions do not grant this new list by themselves.

## Proposed synthetic acceptance — not executed

| Case | Expected result |
| --- | --- |
| Inclusive lead-time boundary | An active plan with exclusive end December 18 is absent on Lima December 10, present December 11 and December 17, and absent at 00:00 on December 18. |
| Adjacent coverage | A non-cancelled scheduled plan for the same member starting December 18 excludes the active plan ending December 18, even if registered through the sale path. A cancelled plan starting December 18 or a plan starting December 19 does not exclude it. |
| Role boundary | Administration and Reception can see the same eligible synthetic plans. Trainer, Member, unauthenticated callers and gated staff cannot read them, including when the eligible set would be empty. No request changes a membership or sends a message. |

Confirm the remaining contract details before writing the active OpenAPI operation, permission row and acceptance links (B38). The scheduled-job ADR and any future reminder channel, delivery and retry behavior remain separate.
