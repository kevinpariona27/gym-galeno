# Joint review draft: group class register and public calendar

**Local proposal only — not approved, implemented or published.** The companion [standalone OpenAPI draft](issues-44-90-class-calendar.openapi.yaml) is an illustration for review, not an active contract. Related issues: [#44](https://github.com/kevinpariona27/gym-galeno/issues/44) and [#90](https://github.com/kevinpariona27/gym-galeno/issues/90). This proposal does not modify the active requirements, permission matrix, delivery plan or API index.

## Evidence and scope

| Source | Decision or recorded context |
| --- | --- |
| #44 S1; #90 S5 | The gym already runs group classes: “Sí, ya dicta clases grupales”. |
| #44 S2; #90 S3 | The minimum register supports publishing schedules; the calendar reads that register, not a second source. The #44 notes identify a name and start/end in `America/Lima` for each occurrence. |
| #44 S3 | “Solo Administración” applies to publishing and cancellation. The #44 notes also identify Admin for registration and rescheduling. |
| Refinement S1 | “Solo Administración para las tres acciones (recomendado)” confirms Admin-only draft creation, rescheduling and draft consultation. |
| Refinement S2 | “Al volver a publicar; hasta entonces se ve el último horario publicado (recomendado)” keeps the last published slot public until republication, subject to its end cutoff. |
| Refinement S5 | “No en la primera versión; si vuelve a ofrecerse, crear otra clase como borrador” excludes reopening or deleting a published-and-cancelled class in v1. |
| Refinement S9 | “Permitirlo; el registro no asigna salas ni controla capacidad” permits overlapping classes without room assignment or capacity control. |
| Refinement S13 | “Fin posterior al inicio; el inicio debe ser ahora o más adelante en Lima (recomendado)” validates schedule times on creation or rescheduling. |
| Refinement S14 | “Quitarla al llegar al fin de su último horario publicado, esté activa o cancelada (recomendado)” excludes active and cancelled events at or after the last published slot's end. |
| Refinement S20 | “Puede descartarlo; no debe aparecer en el calendario público” permits Admin to discard a never-published draft without a public event. |
| Refinement S21 | “Sí, puede corregir el nombre mientras la clase sigue en borrador” permits Admin to correct the name while it remains a never-published draft. |
| #44 S4 | A new occurrence is saved as a draft and explicitly published; it is not public before publication. |
| #90 S1–S2 | The feed is for published group classes only and is accessible to anyone with the link, without requiring a session. |
| #90 S4 | Updates preserve the published occurrence's identity; cancellation marks that same event. The notes retain a cancelled event until the end of its most recently published time slot. |

The slice excludes bookings, room assignment, capacity control, payments and class attendance. Classes may overlap. On creation or rescheduling, the end must be strictly after the start and the start at or after the current instant in America/Lima; these save-time checks add no publication-time restriction. Personal appointments and private member records are not feed content. The confirmed decisions are recorded in B117/A108; other choices remain open.

## Occurrence and publication

One occurrence is one scheduled class, with its name and start/end in `America/Lima`. A new occurrence starts as a draft. Admin may correct its name while it remains a never-published draft, or discard it if no longer needed. Discard is not cancellation and produces neither a public event nor a cancellation; it does not imply physical deletion or purging. Retention and whether or how a discarded draft can be reused remain open. No role is granted name-correction permission after publication, even with a pending reschedule. Explicit publication makes an occurrence eligible for the public feed. Saving a draft alone must not reveal it, including if it is later cancelled without ever being published.

The source register remains authoritative. The feed is a representation of that register, not independently maintained calendar data. Its published event identity stays the same when the occurrence is rescheduled or cancelled. Before its end, a pending reschedule leaves the last published slot on the public feed until Admin republishes. At or after that slot's end, the event is absent whether active or cancelled, even if a later slot is pending. Before its end, a cancelled, previously published event is represented as cancelled using the **most recently published** slot, even if a different slot had been published earlier or an unpublished change exists. “Most recently published” refers to publication order, not the maximum of old end times. The register must retain or derive the last published slot well enough to apply this rule; this does not add a field the user must supply.

In v1, a published-and-cancelled class cannot be reopened or deleted. To offer it again, Admin creates another class as a draft, which is not public until explicitly published. Admin cannot cancel at or after the last published slot ends, even if a reschedule is pending. Any other feed time window remains open; a window cannot remove a required cancellation before its last published slot ends. A calendar client refreshes on its own schedule; a changed feed cannot guarantee when a subscriber sees an update or cancellation.

## Access and provisional interface

The existing [permission matrix](../permissions.md) records the confirmed actions below; unlisted actions are denied until their authority is recorded there. This review draft is not permission to implement them.

| Action | Evidence and draft treatment |
| --- | --- |
| Create draft; reschedule | Admin only, per B117 and refinement S1. Other roles are denied. |
| Correct the name or discard a never-published draft | Admin only, per B117 and refinements S20–S21. Other roles are denied. Discard is not cancellation and does not imply physical deletion. |
| Correct a name after publication | Not granted to any role, including with a pending reschedule. |
| Publish; cancel | Admin only, per #44 S3. Other roles must not change the register through these actions. A published-and-cancelled occurrence cannot be reopened or deleted in v1. |
| Consult drafts, including listing drafts | Admin only, per B117 and refinement S1. General management listing and consultation of other register records remain unresolved; the draft does not invent a management-read endpoint or grant. |
| Fetch the calendar | Anyone with the link, including a person without a session. Only eligible published group-class events and their marked cancellations are exposed, never drafts or private records. |

The [OpenAPI draft](issues-44-90-class-calendar.openapi.yaml) proposes `/api/v1` routes, an existing-style `session` cookie for protected operations, JSON request/response shapes, status codes and a `text/calendar` feed. All of those are **provisional technical choices**, not confirmed policy. The draft defines no route for discard or name correction. The draft uses `draft`, `published` and `cancelled` as provisional response states and a server-generated occurrence identifier; the identifier and state are response metadata, not extra input fields. Creation asks only for the name and start/end already identified in #44. Rescheduling proposes supplying the same pair of times together. No instructor, location, reason, capacity or other extra field is required.

The draft uses RFC 3339 date-time strings for the JSON interface, interpreted as instants for the `America/Lima` schedule. Offset representation, normalization and detailed validation still need review. A server-side authorization or validation rejection must leave the occurrence and public feed unchanged. Error shapes, repeat requests and concurrent changes are not settled by the example status codes.

For interoperability, a **provisional** RFC 5545 representation would serialize each eligible occurrence as a `VEVENT`, using a stable `UID`, `DTSTAMP`, `SUMMARY`, `DTSTART` and `DTEND`; use `STATUS:CANCELLED` for a cancelled event and advance a `SEQUENCE` on published changes. Calendar timestamps may be emitted in UTC while representing the Lima slots. Standard calendar escaping and line folding are needed. `UID`, `DTSTAMP` and `SEQUENCE` are server-generated calendar metadata, not additional fields entered by staff. Client behavior, caching and synchronization timing are not guaranteed by these choices.

## Review scenarios, not approved acceptance IDs

1. Admin creates a draft with a name and Lima start/end. Its identifier is returned, but the public feed contains neither an event nor a cancellation for it. After Admin explicitly publishes it, the feed can expose the event. A person without a session can fetch the feed; private appointments and records do not appear.
2. A published class initially has a 10 May 2027 18:00–19:00 Lima slot. After rescheduling to 20:00–21:00 but before republication, a direct feed fetch still shows 18:00–19:00. After republication, the event retains its identity and shows 20:00–21:00. If Admin cancels it before that slot ends, the feed marks that same event cancelled at 20:30 Lima, using the 20:00–21:00 slot. At and after 21:00 the event is absent from the feed.
3. If an earlier slot is published *after* a later slot, cancellation visibility uses that newly published slot, not the later of their end times. An unpublished edit must not silently replace the last published slot used for cancellation.
4. No role can reopen or delete a published-and-cancelled occurrence in v1; attempts leave the register, counts and feed unchanged. To offer it again, Admin creates another class as a draft, absent from the feed until published.
5. Reception, Trainer, Member and public requests to create drafts, reschedule, consult drafts, correct a draft name, discard a draft, publish or cancel are denied; rejected writes leave the register, counts and feed unchanged and draft content is not disclosed.
6. With one class at 18:00–19:00 Lima, Admin creates another for 18:30–19:30 and reschedules it to 18:45–19:30. Both overlaps are permitted without assigning a room or controlling capacity; separate end/start ordering validation is not relaxed.
7. With the clock fixed at 17:00 Lima, creation and rescheduling accept a 17:00–18:00 slot but reject a start before 17:00, an end equal to the start and an end before the start. Rejected saves leave records, counts and feed unchanged; no additional publication-time restriction is imposed.
8. With the clock at 17:00 Lima, create and publish two 18:00–19:00 slots and save pending changes to 20:00–21:00; cancel one before 19:00 and leave one active. At 18:59:59 the feed shows both last published slots, one marked cancelled; at and after 19:00 it shows neither, despite the later pending slots.
9. Admin corrects a never-published draft's name and consults it; the feed contains no event or cancellation until explicit publication; while its published slot is eligible, a direct fetch shows the corrected name. After publication, a name correction is denied, including with a pending reschedule, without changing the register, counts or feed. Admin discards a separate never-published draft; the feed shows no event or cancellation before or after discard, without assuming physical deletion or retention.

## Decisions needed before implementation

- Resolve general management listing and consultation of other register records. Confirm protected-session, password-change and cross-origin handling in the active contract.
- Decide other lifecycle transitions and their responses: editing draft attributes other than the name, name changes after publication, publishing again apart from a pending reschedule, cancelling or undoing cancellation of an unpublished draft, deleting other occurrences, and other actions on cancelled or already-ended occurrences. Decide retention and whether or how a discarded draft can be reused. Reopening or deleting a published-and-cancelled class is excluded in v1. Decide repeated-request and concurrent-update behavior. None is implied by a route existing in this draft.
- Decide how pending changes coexist with the last published slot in the register. A published reschedule and later cancellation preserve the same public event identity.
- Confirm remaining name and time validation, including empty names, input offsets and timezone conversion. Creation and rescheduling require end after start and start at or after the current Lima instant, while overlap remains allowed. Decide whether any additional data is optional or required; no such requirement is assumed here.
- Decide any other feed time window, without exposing an active or cancelled event at or after its last published slot ends or removing a required cancellation before then.
- Review the public URL and operational exposure, feed caching, abuse controls, client compatibility and calendar serialization; a shareable link is not a private access control. Decide identity generation and synchronization/concurrency mechanics without promising client refresh timing.
- Resolve the remaining applicable business rules and permissions and review an active OpenAPI contract before runtime work, as required by the project's [requirements](../requirements.md) and architecture. Local review of these files alone does not authorize implementation or publication.
