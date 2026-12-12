# Proposal: Member-app announcements (Issue #24)

> **Status: Local review-only draft.** This records the scope decisions below; it is not an authoritative business rule, permission grant, acceptance specification, active API contract, or authorization to implement or publish. The [standalone OpenAPI sketch](issue-24-announcements.openapi.yaml) is also non-final. No requirements, permission-matrix, or delivery-plan IDs are allocated here.

## Confirmed scope and evidence

The only confirmed issue decisions are the exact quotations in the maintainer's recorded scope decisions for issue #24:

| Spec | Exact decision | Scope recorded for review |
| --- | --- | --- |
| S1 | “Solo Administración” | Only Administration publishes. |
| S2 | “En la app privada del socio” | Members see announcements in the authenticated member app. |
| S3 | “En una fecha de fin que elige quien publica” | Each announcement has an end date chosen by its publisher. |

The end date is the expiry, not a system-selected duration. An expired announcement is no longer shown to members; the time zone and exact changeover on that date are unresolved. No default end date is authorized.

The task also restricts this draft: no public page or unauthenticated access, no member publishing, no new notification channel, and no additional notification workflow. These are boundaries for this work, not additional quoted business decisions. No push, email, SMS, or other delivery is proposed.

## Review-only action and role scope

This table records the scoped interpretation, not a change to the authoritative [permission matrix](../permissions.md). `Scope` denotes the applicable quoted decision; `Deny pending decision` means there is no confirmed grant, not a permanent policy decision.

| Action | Admin | Reception / Cashier | Trainer | Member | Public / unauthenticated |
| --- | --- | --- | --- | --- | --- |
| Publish | Scope (S1) | Deny | Deny | Deny | Deny |
| Read in member app | Deny pending decision | Deny pending decision | Deny pending decision | Scope (S2) | Deny |

Members have read access in the authenticated app only, not a management grant. Admin's publication response in the sketch has no announcement body and does not create a separate Admin read permission. Whether Admin or other staff may read announcements is unresolved; deny those reads unless separately confirmed. Nothing here grants public access or a public-page display.

## Provisional contract sketch

**Every technical choice in this section and in the OpenAPI sketch is provisional**, including paths, methods, authentication transport, request and response fields, validation, status codes, headers, and representations. None is a confirmed business decision or an implemented feature.

- Illustrate publication with `POST /announcements` for an authenticated Admin and member reading with `GET /me/announcements` for an authenticated Member. Paths are relative to the proposed `/api/v1` server. There is no public or separate staff-read operation.
- Illustrate the existing `session` cookie convention, server-side role checks and `Cache-Control: no-store`. Existing staff password-change and cross-origin protections must not be bypassed. A missing or unrecognized session receives `401`; a recognized but unauthorized principal receives `403`. The exact authentication and error contract remain provisional. Denied or invalid publication must leave stored announcements unchanged.
- The proposed JSON publication body uses `title`, `body`, and `endDate`; the first two are illustrative required fields, not confirmed content requirements. `endDate` is required and has the illustrative `YYYY-MM-DD` calendar-date format. The publisher supplies it; it is never filled in by the system. Content rules, accepted date range, and exact expiry interpretation remain open.
- The member list illustrates an array of announcements with an identifier and the submitted fields. It excludes expired announcements, but this draft does not choose a time zone, start of day versus end of day, or an inclusive/exclusive cutoff. Resolving that boundary is necessary before the list can be implemented consistently.
- Illustrative responses are `201` with no body for publication, `200` for a member list, `400` for invalid input, and `401`/`403` for denied access. This is not a guarantee of deduplication or retry behavior. No edit, withdraw, delete, or notification operation is defined by the sketch; their absence does not decide whether they should exist later.

## Illustrative acceptance cases — not executed

These cases are proposals for future acceptance, not assigned acceptance IDs or evidence of implemented behavior:

1. An authenticated Admin publishes an announcement supplying an end date; a member authenticated in the private app can read it before expiry. The chosen date is preserved, with no default substituted.
2. A member, Reception/Cashier, Trainer, or unauthenticated caller attempting to publish is denied; the stored announcements remain unchanged. A missing or malformed end date is rejected without a write under the provisional contract.
3. An unauthenticated caller and staff callers, including Admin, cannot use the member-read operation while their read permission is unconfirmed. A member cannot publish or manage announcements.
4. At the eventually agreed expiry boundary, the announcement stops appearing in the member list. No exact date, time zone, or cutoff is assumed by this case.
5. No announcement is exposed on the public page, and publishing does not send a notification or create a new delivery workflow.

## Decisions still needed before implementation

- Which time zone applies to the chosen end date? Is visibility through that date inclusive, or does it stop at its start or at another precisely defined boundary?
- Are past or same-day end dates permitted, and are there any other date bounds or validation rules? No range is selected here.
- What content fields, requiredness, formatting, media, and length limits are appropriate? `title` and `body` are only placeholders.
- May announcements be edited, corrected, withdrawn, or deleted, and by whom? What audit, history, privacy, and retention rules apply?
- May Admin, Reception/Cashier, Trainer, or other staff read announcements? Are there member eligibility or audience restrictions beyond authenticated member access?
- What ordering or pagination, if any, is needed for the member list?
- What happens after an uncertain publication response: is retry safe, and is deduplication required? What final wire errors and transport conventions should be used?

Resolve the applicable decisions, separately authorize and record authoritative rules, acceptance scenarios, and permission cells, and finalize/review the OpenAPI contract before runtime work. Structural checks do not prove either authorization or runtime behavior.
