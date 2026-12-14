# Proposal: Member-app announcements (Issue #24)

> **Status: Local review-only draft.** This summarizes the decisions in B118/A109; it is not itself an authoritative business rule, permission grant, acceptance specification, active API contract, or authorization to implement or publish. The [standalone OpenAPI sketch](issue-24-announcements.openapi.yaml) is also non-final.

## Confirmed scope and evidence

The confirmed issue decisions include these exact quotations from the recorded scope and refinement:

| Spec | Exact decision | Scope recorded for review |
| --- | --- | --- |
| S1 | “Solo Administración” | Only Administration publishes. |
| S2 | “En la app privada del socio” | Members see announcements in the authenticated member app. |
| S3 | “En una fecha de fin que elige quien publica” | Each announcement has an end date chosen by its publisher. |
| Refinement S3 | “Hasta el fin de la fecha elegida en Lima; se permite publicar para hoy, no para fechas pasadas (recomendado)” | Visibility lasts through the chosen Lima date; today is allowed and past dates are rejected. |
| Refinement S6 | “Título y cuerpo obligatorios, ambos en texto plano; sin adjuntos” | Title and body are required plain text; no attachments. |
| Refinement S7 | “Administración puede retirarlo y publicar otro; no editar el original” | Admin may withdraw a published announcement and publish another, not edit the original. |
| Refinement S10 | “Lista privada para Administración, solo de anuncios vigentes (recomendado)” | Admin has a private current-announcement list to locate announcements for withdrawal. |
| Refinement S15 | “Primero el publicado más recientemente (recomendado)” | Current announcements appear newest-published first. |
| Refinement S22 | “Sí; ver anuncios no le concede acceso al gimnasio ni a otras funciones” | An authenticated member with a blocked membership sees current announcements without gaining gym access or additional functions. |

The end date is the expiry, not a system-selected duration. An announcement remains visible through the end of its chosen America/Lima date unless Admin withdraws it; it is no longer shown after withdrawal or from the start of the following Lima date. Publication for today is allowed; a past Lima date is rejected. No default end date is authorized. Each announcement requires a plain-text title and body and has no attachments. Admin can withdraw a published announcement and publish another instead; the published original cannot be edited. A separate private list lets Admin locate only current announcements for withdrawal; expired and withdrawn announcements do not appear and no history access is granted. Current announcements in both that list and the member app appear newest-published first; tie ordering and pagination remain open. An authenticated member with a blocked membership sees the same current announcements as other authenticated members under the same visibility rules. Reading them grants no gym access or additional functions and changes neither existing authentication, role and visibility rules nor previously permitted functions.

The task also restricts this draft: no public page or unauthenticated access, no member publishing, no new notification channel, and no additional notification workflow. These are boundaries for this work, not additional quoted business decisions. No push, email, SMS, or other delivery is proposed.

## Review-only action and role scope

This table records the scoped interpretation, not a change to the authoritative [permission matrix](../permissions.md). `Scope` denotes the applicable quoted decision; `Deny pending decision` means there is no confirmed grant, not a permanent policy decision.

| Action | Admin | Reception / Cashier | Trainer | Member | Public / unauthenticated |
| --- | --- | --- | --- | --- | --- |
| Publish | Scope (S1) | Deny | Deny | Deny | Deny |
| Withdraw a published announcement | Scope (refinement S7) | Deny | Deny | Deny | Deny |
| List current announcements privately to locate them for withdrawal | Scope (refinement S10) | Deny | Deny | Deny | Deny |
| Edit a published announcement | Deny | Deny | Deny | Deny | Deny |
| Read in member app | Deny | Deny | Deny | Scope (S2; refinement S22), including blocked membership | Deny |

Members have read access in the authenticated app only, not a management grant. Admin's current-only private list is distinct from the member read and v1 offers no expired or withdrawn history in the UI or API. This does not decide retention or deletion. Other staff reads remain unconfirmed and denied pending decision. Admin's publication response in the sketch has no announcement body, and the sketch does not yet define the Admin list. Nothing here grants public access or a public-page display.

## Provisional contract sketch

**Every technical choice in this section and in the OpenAPI sketch is provisional**, including paths, methods, authentication transport, wire field names, additional validation, status codes, headers, and representations. The required plain-text title and body, absence of attachments and publisher-chosen end date are confirmed business decisions, not an implemented feature.

- Illustrate publication with `POST /announcements` for an authenticated Admin and member reading with `GET /me/announcements` for an authenticated Member. Paths are relative to the proposed `/api/v1` server. There is no public operation; the confirmed separate Admin current-announcement list has no operation or route in this sketch.
- Illustrate the existing `session` cookie convention, server-side role checks and `Cache-Control: no-store`. Existing staff password-change and cross-origin protections must not be bypassed. A missing or unrecognized session receives `401`; a recognized but unauthorized principal receives `403`. The exact authentication and error contract remain provisional. Denied or invalid publication must leave stored announcements unchanged.
- The proposed JSON publication body uses `title`, `body`, and `endDate`. The title and body are required plain text, with no attachments; the wire names and further text validation remain provisional. `endDate` is required and has the illustrative `YYYY-MM-DD` calendar-date format. The publisher supplies it; it is never filled in by the system. Other content and date validation remain open.
- The member list illustrates an array of announcements with an identifier and the submitted fields. It excludes withdrawn announcements and announcements from the start of the Lima date following their chosen end date, and shows current announcements newest-published first.
- Illustrative responses are `201` with no body for publication, `200` for a member list, `400` for invalid input, and `401`/`403` for denied access. This is not a guarantee of deduplication or retry behavior. Despite the confirmed withdrawal permission, the sketch defines no withdrawal route; it also defines no edit, delete or notification operation. Editing a published original is excluded; deletion remains unresolved.

## Illustrative acceptance cases — not executed

These cases are proposals for future acceptance, not assigned acceptance IDs or evidence of implemented behavior:

1. An authenticated Admin publishes an announcement ending today in Lima; a member authenticated in the private app can read it through 23:59:59 Lima and not from 00:00 on the following Lima date. The chosen date is preserved, with no default substituted.
2. A member, Reception/Cashier, Trainer, or unauthenticated caller attempting to publish or withdraw is denied; the stored announcements remain unchanged. A past or missing end date, or a missing title or body, is rejected without a write or count change; a malformed end date is rejected under the provisional contract. No announcement has attachments.
3. An unauthenticated caller and staff callers, including Admin, cannot use the member-read operation. The separate Admin list shows only current announcements to Admin; Reception, Trainer, Member and unauthenticated callers cannot use it. A member cannot publish or manage announcements.
4. An announcement ending on a chosen Lima date stops appearing in the member and Admin current lists at the start of the following Lima date. Admin can locate another current announcement in the private list and withdraw it before expiry, so it appears in neither list; Admin may publish another instead and cannot edit the original. No access to expired or withdrawn history is granted.
5. No announcement is exposed on the public page, and publishing does not send a notification or create a new delivery workflow.
6. For two current announcements published at different instants, both the member app and the private Admin list show the most recently published first; expired and withdrawn announcements remain absent.
7. Authenticated members with eligible and blocked memberships, including expiry or overdue debt, see the same current announcements in the private app, not expired or withdrawn announcements. Reading changes no membership data and grants no gym access or additional functions; entry and starting a new workout remain denied under existing expiry or overdue-debt rules. Previously permitted functions and existing authentication, role and visibility rules remain unchanged.

## Decisions still needed before implementation

- What other date bounds or validation rules apply?
- What additional content fields, text validation and length limits are appropriate? A plain-text title and body are required and attachments are excluded; wire names remain provisional.
- How are withdrawal and the separate Admin current-announcement list represented in the final contract? May announcements be deleted, and by whom? What audit, privacy, and retention rules apply?
- Is any other staff read permitted? Are there other member eligibility or audience restrictions beyond the confirmed access for authenticated members, including those with blocked memberships?
- How are equal publication instants ordered, and is pagination needed for either list?
- What happens after an uncertain publication response: is retry safe, and is deduplication required? What final wire errors and transport conventions should be used?

Resolve the remaining applicable decisions and permissions, finalize/review the OpenAPI contract, and obtain separate authorization before runtime work. Structural checks do not prove either authorization or runtime behavior.
