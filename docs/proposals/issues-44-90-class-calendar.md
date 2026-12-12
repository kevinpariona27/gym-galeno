# Joint review draft: group class register and public calendar

**Local proposal only — not approved, implemented or published.** The companion [standalone OpenAPI draft](issues-44-90-class-calendar.openapi.yaml) is an illustration for review, not an active contract. The source notes are [#44](../../odd/tasks/issue-44-class-register-scope.md) and [#90](../../odd/tasks/issue-90-calendar-scope.md). This proposal does not modify the active requirements, permission matrix, delivery plan or API index.

## Evidence and scope

| Source | Decision or recorded context |
| --- | --- |
| #44 S1; #90 S5 | The gym already runs group classes: “Sí, ya dicta clases grupales”. |
| #44 S2; #90 S3 | The minimum register supports publishing schedules; the calendar reads that register, not a second source. The #44 notes identify a name and start/end in `America/Lima` for each occurrence. |
| #44 S3 | “Solo Administración” applies to publishing and cancellation. The #44 notes also say Admin registers and reschedules; they do not establish whether another role may do either. |
| #44 S4 | A new occurrence is saved as a draft and explicitly published; it is not public before publication. |
| #90 S1–S2 | The feed is for published group classes only and is accessible to anyone with the link, without requiring a session. |
| #90 S4 | Updates preserve the published occurrence's identity; cancellation marks that same event. The notes retain a cancelled event until the end of its most recently published time slot. |

The slice excludes bookings, capacity, payments and class attendance. Personal appointments and private member records are not feed content. These notes are input for a decision, not new `B`, `P` or `A` entries.

## Occurrence and publication

One occurrence is one scheduled class, with its name and start/end in `America/Lima`. A new occurrence starts as a draft. Explicit publication makes it eligible for the public feed. Saving a draft alone must not reveal it, including if it is later cancelled without ever being published.

The source register remains authoritative. The feed is a representation of that register, not independently maintained calendar data. Its published event identity stays the same when the occurrence is rescheduled or cancelled. A cancelled, previously published event is represented as cancelled until the end of the **most recently published** slot, even if a different slot had been published earlier or an unpublished change exists. “Most recently published” refers to publication order, not the maximum of old end times. The register must retain or derive the last published slot well enough to apply this rule; this does not add a field the user must supply.

The exact boundary at the end instant, any retention after it, and the treatment of an occurrence cancelled after its published slot has ended are open. No feed horizon for other published events has been selected. A calendar client refreshes on its own schedule; a changed feed cannot guarantee when a subscriber sees an update or cancellation.

## Access and provisional interface

The existing [permission matrix](../permissions.md) has no rows for these operations; unlisted actions are denied until their authority is recorded there. This review draft is not permission to implement them.

| Action | Evidence and draft treatment |
| --- | --- |
| Create draft; reschedule | The notes identify Admin as an actor. The draft limits these operations to Admin as a **provisional fail-closed choice**; whether any other role may perform them is unresolved. |
| Publish; cancel | Admin only, per #44 S3. Other roles must not change the register through these actions. |
| Read drafts or manage/list register records | The roles and access rules are unresolved. The draft does not invent a management-read endpoint or grant. |
| Fetch the calendar | Anyone with the link, including a person without a session. Only eligible published group-class events and their marked cancellations are exposed, never drafts or private records. |

The [OpenAPI draft](issues-44-90-class-calendar.openapi.yaml) proposes `/api/v1` routes, an existing-style `session` cookie for protected operations, JSON request/response shapes, status codes and a `text/calendar` feed. All of those are **provisional technical choices**, not confirmed policy. The draft uses `draft`, `published` and `cancelled` as provisional response states and a server-generated occurrence identifier; the identifier and state are response metadata, not extra input fields. Creation asks only for the name and start/end already identified in #44. Rescheduling proposes supplying the same pair of times together. No instructor, location, reason, capacity or other extra field is required.

The draft uses RFC 3339 date-time strings for the JSON interface, interpreted as instants for the `America/Lima` schedule. Offset representation, normalization and detailed validation still need review. A server-side authorization or validation rejection must leave the occurrence and public feed unchanged. Error shapes, repeat requests and concurrent changes are not settled by the example status codes.

For interoperability, a **provisional** RFC 5545 representation would serialize each eligible occurrence as a `VEVENT`, using a stable `UID`, `DTSTAMP`, `SUMMARY`, `DTSTART` and `DTEND`; use `STATUS:CANCELLED` for a cancelled event and advance a `SEQUENCE` on published changes. Calendar timestamps may be emitted in UTC while representing the Lima slots. Standard calendar escaping and line folding are needed. `UID`, `DTSTAMP` and `SEQUENCE` are server-generated calendar metadata, not additional fields entered by staff. Client behavior, caching and synchronization timing are not guaranteed by these choices.

## Review scenarios, not approved acceptance IDs

1. Admin creates a draft with a name and Lima start/end. Its identifier is returned, but the public feed contains neither an event nor a cancellation for it. After Admin explicitly publishes it, the feed can expose the event. A person without a session can fetch the feed; private appointments and records do not appear.
2. A published class initially has a 10 May 2027 18:00–19:00 Lima slot. Once its reschedule to 20:00–21:00 has been published under the eventual workflow, its event retains the same identity and shows the new slot. If Admin cancels it before that slot ends, the feed still marks that same event cancelled at 20:30 Lima, using the 20:00–21:00 slot. This does not decide how a reschedule becomes published or what happens at/after 21:00.
3. If an earlier slot is published *after* a later slot, cancellation retention uses that newly published slot, not the later of their end times. An unpublished edit must not silently replace the last published slot used for cancellation.
4. Non-Admin publication and cancellation requests are denied without a register or feed change. Whether non-Admin staff can create, reschedule or read drafts remains open; the provisional draft denies those writes until resolved.

## Decisions needed before implementation

- Confirm the permission rows for creating, rescheduling and reading/listing drafts and the register; resolve whether any staff role besides Admin may perform each action. Confirm protected-session, password-change and cross-origin handling in the active contract.
- Decide valid lifecycle transitions and their responses: editing a draft, correcting a name, publishing again, cancelling an unpublished draft, undoing a cancellation, deleting, and actions on cancelled or already-ended occurrences. Decide repeated-request and concurrent-update behavior. None is implied by a route existing in this draft.
- Decide whether a reschedule of an already published occurrence is immediately public or requires another explicit publication, and how pending changes coexist with the last published slot. In either workflow, a published update and later cancellation preserve the same public event identity.
- Confirm name and time validation, including empty names, end ordering, past times, overlaps, input offsets and timezone conversion. Decide whether any additional data is optional or required; no such requirement is assumed here.
- Decide the exact end-instant boundary, retention after cancellation, visibility of previously ended published events and any feed time window. Ensure no window removes a required cancellation before its latest published slot ends.
- Review the public URL and operational exposure, feed caching, abuse controls, client compatibility and calendar serialization; a shareable link is not a private access control. Decide identity generation and synchronization/concurrency mechanics without promising client refresh timing.
- Record approved business rules with evidence, action-by-role permissions, acceptance scenarios and a reviewed active OpenAPI contract before runtime work, as required by the project's [requirements](../requirements.md) and architecture. Local review of these files alone does not authorize implementation or publication.
