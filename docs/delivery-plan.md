# Implementation preparation and delivery plan

Business rules follow the current [requirements](requirements.md). The active milestones put the free synthetic academic demo ahead of a small reception pilot. Work locally first and record which evidence applies to each environment.

| Milestone | Verified | Next release gate |
| --- | --- | --- |
| Price change in Administration | Local browser, real local D1 row, five public prices, historical sale and price restoration. | Rehearse on the approved synthetic release. |
| Academic demonstration | Local Pages gateway and API flow through synthetic D1/R2. Existing hosted demo is reachable. | Authorize the new deployment, verify free usage and sign-in CPU, and rehearse the QR on a physical phone. |
| Reception pilot | [Shift checklist and release gates](reception-pilot.md) prepared. | Notice approval and version capture, external-backup drill, B72 server timing, physical devices and authorization for the real pilot. |

## Current authorization

The user requested continued planning and allowed necessary installations: "continua y si necesitas realiza instalaciones tienes mi permiso". Subsequent business/technical instructions update the specifications. The subsequent user reply "continuemos" accepted local U1 preparation: Git, workspace scaffolding, pinned development dependencies and tooling checks. Later repeated "continua" replies accepted the explicitly scoped first local staff lifecycle, now verified/reviewed in `1cd9be3`. This does not authorize unrelated business scope, external resources, push, pull request, paid resources or production operations.

## Ordered work units

| Unit | Outcome | Acceptance references | Entry condition |
| --- | --- | --- | --- |
| U1 | Local monorepo, pinned dependencies, isolated development setup and basic checks | Tooling smoke checks, A59 | Completed locally; see [U1 evidence](../odd/tasks/local-foundation.md), tooling commit `01f5a67` |
| U2 | Identity, explicit permissions, member onboarding/recovery and profile | A13, A17, A21, A22, A24–A26, A31, A34, A36, A37, A46–A48, A57, A58, A73–A75, A92, A94–A98, A105 | U1 done; [identity contract reviewed](api/README.md); B77 resolves staff DNI source; [first local staff slice](../odd/tasks/staff-identity-local.md) verified/reviewed in `1cd9be3`, remaining identity behavior future; email account B75 needed for real email delivery |
| U3 | Plans, discounts, memberships, cancellation, balances and the public catalog API reference | A01–A07, A18, A27–A29, A41–A43, A49, A50, A60, A80–A84, A93, A97, A102 | U2 done; validate the [memberships OpenAPI](api/memberships.openapi.yaml) and linked permissions before behavior |
| U4 | Verified payments, blind daily cash close and audited adjustments | A08–A10, A23, A30, A51, A76, A98 | Completed locally; [U4 verification](../odd/tasks/payments-cash-local.md), [OpenAPI](api/payments-cash.openapi.yaml) and [permissions](permissions.md) |
| U5 | Signed dynamic QR/DNI check-in, scoped rejection audit and own attendance calendar | A06, A11, A12, A19, A20, A35, A38, A43, A44, A45, A77, A103, A104 | [Check-in verification](../odd/tasks/entry-attendance-local.md), [contract](api/entry-attendance.openapi.yaml) and [permissions](permissions.md); reception and member screens cover QR, photo, DNI and the offline notice; a real phone camera is untested |
| U6 | Exercise catalog, templates and personalized assignments | A13–A15, A32, A53, A61–A63, A90, A91 | Completed locally; [verification](../odd/tasks/training-routines-local.md), [contract](api/training-routines.openapi.yaml) and [permissions](permissions.md); A15/A32/A53 workout, set and history portions remain U7; A91 screens were tried by hand with synthetic data and have automated tests only for their helpers |
| U7 | Member PWA, training/history/timer, expiry exception and member-app announcements | A15–A17, A32, A33, A38, A52, A53, A55, A61, A63–A67, A89, A106, A109 | Training and history completed locally; [verification](../odd/tasks/workouts-member-pwa-local.md), [contract](api/workout-sessions.openapi.yaml) and [permissions](permissions.md); archived routine links are preserved. [Announcements](proposals/issue-24-announcements.md) remain unimplemented: B118 confirms visibility through the chosen Lima end date, permits today and rejects past dates without a default; a plain-text title and body are required without attachments, and Admin may withdraw a published announcement and publish another but not edit the original. A separate private Admin list shows only current announcements for withdrawal, with no expired or withdrawn history in v1; both current lists are newest-published first. Authenticated members with blocked memberships see the same current announcements without gaining gym access or additional functions; existing authentication, role, visibility and other permissions remain unchanged. Retention remains open. Resolve the other open choices, finalize the contract and obtain separate implementation authorization. |
| U8 | Metrics, Admin aggregate export scope, backups/restoration, privacy readiness, academic delivery and group-class register/calendar specification | A39, A40, A54, A56, A68–A72, A78, A79, A85–A88, A97, A108, A110 plus end-to-end demo and B72 targets | [Synthetic local restore drill](synthetic-restore-drill.md) demonstrated; [role dashboards](../odd/tasks/staff-dashboards-local.md), [contract](api/staff-dashboards.openapi.yaml) and permissions verified locally; [Local check-in measurements](synthetic-checkin-benchmark.md) recorded; B72 server timing, privacy/academic readiness and external backup provider (B74), legal validation (B73) and production approval remain pending. The class register/calendar is planning only: Admin may correct the name or discard a never-published draft, which remains absent from the public feed; discard is not cancellation and does not imply physical deletion, and no name-correction permission after publication is granted. Overlapping classes are allowed, creation and rescheduling validate the times, and the feed excludes active or cancelled events at the end of the last published slot; resolve its [open decisions](#group-class-register-and-calendar-open-decisions) and review an active contract before behavior. The export remains unimplemented: its CSV includes the selected range and one row per indicator for all eligible visible totals, and is generated at download with no system copy. |
| U9 | Equipment fault and maintenance log specification | A107 | [Review-only proposal](proposals/issue-45-equipment-log.md) and [draft contract](proposals/issue-45-equipment-log.openapi.yaml); Admin-only consultation and registration of machines and performed maintenance, and consultation, registration and closure of faults, are confirmed. Finalize relevant fields and the contract before separately authorizing implementation. V1 retention is decided; later retention and legal review remain open. |

Every implemented API operation needs OpenAPI first (B38). Resolve its cells in the [permission matrix](permissions.md) before implementing authorization. UI and API use the finished contract; tests stay with behavior. UI delegation follows the project's frontend routing preference.

### Admin aggregate export — U8 open decisions

B119/A110 confirm the purpose, Admin-only download and inclusion of all eligible totals already visible for the selected filters; the [proposal](proposals/issue-38-aggregate-export.md) and its OpenAPI draft remain review-only. The summary's existing date filters, metric definitions, authorization and cash-blindness protections apply. Query a fresh summary at download with the same filters and recheck current authorization and cash state. Open cash or a retained count produces no file and an explanation. Generate CSV containing the selected range and one row per indicator at download without retaining a system or server copy. The following decisions remain open before implementation:

- **CSV layout and representation:** column arrangement, headings, delimiter, quoting, encoding/BOM, line endings, locale and monetary representation, and how the selected range is represented. The CSV includes that range and one row per indicator for all eligible visible totals; no new dimensions or personal fields are authorized.
- **Filename and delivery:** naming, download presentation, `Content-Disposition` and whether a server response is the transport.
- **Spreadsheet safety:** whether and how to neutralize formula-leading characters and whitespace without corrupting values such as negative net amounts. No escaping algorithm is approved, and spreadsheet safety is not assumed.
- **Downloaded-file retention:** retention period, disposal and legal review. Administration may keep the CSV only in authorized Administration storage and may not share it outside Administration. No file copy remains in the system, including on the server; a no-store response would not delete a downloaded file.
- **Snapshot communication:** how to communicate differences between an earlier displayed summary and current totals remains open. Authorization and cash state must be established consistently at export time; otherwise no file or totals are disclosed.
- **Contract and approval:** finalize route, method, transport, media type, headers, responses and errors, and obtain separate authorization for the final OpenAPI contract and implementation. The draft does not authorize either.

## Group-class register and calendar open decisions

The [joint proposal and draft contract](proposals/issues-44-90-class-calendar.md) are review-only. B117 confirms Admin-only draft creation, rescheduling and draft consultation, alongside publication and cancellation. Admin may correct the name or discard a never-published draft; discarding is not cancellation, creates no public event and does not imply physical deletion or purging. No name-correction permission after publication is granted. On creation or rescheduling, the end must be after the start and the start at or after the current Lima instant; this adds no publication-time restriction. Before its end, a pending reschedule leaves the last published slot public until republication, including its use if the occurrence is cancelled. At or after that end, the feed excludes the event whether active or cancelled, even if a later slot is pending. In v1 a published-and-cancelled class cannot be reopened or deleted; to offer it again, create another class as a draft. Classes may overlap; the register neither assigns rooms nor controls capacity. This planning work does not authorize implementation or publication.

- General management listing and consultation of other register records remain unresolved and unlisted actions are denied. Confirm protected-session, password-change and cross-origin handling in the active contract.
- Decide other lifecycle transitions and responses for editing draft attributes other than the name, name changes after publication, publishing again apart from a pending reschedule, cancelling or undoing cancellation of an unpublished draft, deleting other occurrences, and other actions on cancelled or already-ended occurrences. Decide retention and whether or how a discarded draft may be reused; discard does not imply physical deletion or purging. Reopening or deleting a published-and-cancelled class is excluded in v1. Repeated requests and concurrent changes remain open.
- Decide the mechanics of retaining or deriving the last published slot alongside pending changes without changing the confirmed public-feed behavior.
- Confirm the name and Lima start/end inputs described in the notes, whether any additional data is optional or required, and remaining name/time validation such as empty names, input offsets and timezone conversion. Creation and rescheduling require end after start and start at or after the current Lima instant; overlap remains allowed. No additional mandatory input is assumed.
- Admin cannot cancel at or after the last published slot ends, even with a later slot pending. Any separate feed window must preserve the confirmed cutoff and must not remove a required cancellation before that end.
- Review the public URL and operational exposure, caching, abuse controls, client compatibility and calendar serialization; decide identity generation and synchronization/concurrency mechanics. Client refresh timing is not guaranteed.
- Resolve the active OpenAPI routes, schemas, statuses, errors and representation before behavior. The proposal's interface, states, metadata and serialization are provisional, not confirmed policy.

## Confirmed revision decisions

- v0.6: the user accepted every recommended default (B48–B75): activation/recovery timing, lockouts, profile and medical-data access, payment edge cases, cash float, edit windows, session auto-close, dashboards, retention, backups and Resend.
- Check-in: staff scans a signed QR valid 60 s and consumed on first valid unexpired scan, even on eligibility or photo failure; scan alone is not attendance. When the photo is unavailable or the member has no phone, switch to original physical DNI, with the same eligibility rules and DNI-marked attendance.
- Daily uses the local calendar day (America/Lima): start date only.
- Catalog is Daily S/7, Traveler S/30 (one calendar month, max 3 entry days per Monday–Sunday week, no carry-over), Monthly S/70, Quarterly S/189, Annual S/672. There is no Weekly plan. Fixed quarterly/annual discounts are 10%/20% over monthly × months.
- Manual discounts are administrator-only with a reason, capped at 15% of list price, and never stack with fixed discounts (the larger one applies).
- Cancellation is administrator-only, immediate, records date, reason and actor, voids the unpaid balance and issues no refund. Freezing remains excluded.
- Blind cash count precedes expected-value disclosure; absolute difference greater than S/10 requires justification. +S/10 and -S/10 do not exceed the threshold. Closed sessions are immutable.
- Member profile requires name, unique DNI, phone and emergency contact person; photo, birth date and medical data remain optional. Verified email is needed for email recovery, not DNI login.
- Own-workout editing is limited to the last 7 days; assigned trainers may edit workouts of any age with change history. Trainer-wide access was not separately approved.
- An already-started workout may finish after membership expiry. This revises the former blanket write restriction, not entry eligibility.
- Offline queue was explicitly rejected: connection required, clear banner, no offline payment/check-in confirmation or automatic write replay.
- First administrator uses command/seed and must change a temporary password; recovery tokens are single-use and expire after 30 minutes, consistent with the accepted v0.6 defaults.
- Daily backups, 30-day retention, external copy and restoration evidence are delivery requirements, not completed infrastructure.

## Remaining actions outside the specs

The v0.6 business policies and accepted technical defaults are settled (B48–B75). Implementation still selects compatible package/runtime versions and verifies platform constraints; that does not reopen business decisions. External readiness also requires:

- **GitHub (B78):** [The repository is public](https://github.com/kevinpariona27/gym-galeno). Verify the submission revision and obtain authorization before its push.
- **Legal validation (B44, B73):** confirm consent text, retention periods and medical-data handling against Peruvian law (Ley 29733 and its regulation) before production. The [privacy readiness inventory](privacy-readiness.md) separates local evidence, implementation gaps and legal approval. This plan makes no compliance claim.
- **Accounts:** Resend account and verified sender domain (B75); external S3-compatible backup account (B74); Cloudflare account access and resources. Each needs the owner's action and explicit approval for any paid resource.
- **Measurement (B72):** performance targets are verified with real measurements in a test environment, never claimed in advance.
- **Production approval:** deploying, publishing and migrating production data each need explicit authorization.

## First-administrator lifecycle

B40 confirms command/seed provisioning and a temporary password changed at first login, not a public endpoint. Proposed safeguards:

1. An authorized operator verifies the target environment and that initial bootstrap is appropriate.
2. Provision a unique temporary secret securely; do not ship a default password or log credentials.
3. Require password change before ordinary privileged actions.
4. Prevent repeated bootstrap from creating/overwriting administrators; preserve a non-secret audit event.
5. Keep sole-administrator recovery separate, with explicit owner/identity checks; never grant reception a bypass or silently rerun bootstrap.

The local operator CLI and five staff operations are implemented and verified with synthetic isolated state; no real administrator or production credential was created. Sole-administrator operator recovery remains future work.

## Verification strategy

- Documentation: local links, unique IDs/references, revision consistency and a fully decided permission matrix. No meaningful RED/GREEN exists for passive prose.
- Implementation: failing public-interface tests first, then focused checks and applicable suite. OpenAPI and permission matrix precede behavior code.
- Denials: verify status/body plus unchanged visible data, balances, movements and counters.
- Finance: fixed/manual discounts, centimo rounding, partial payments, method separation, blind-count disclosure boundaries, ±S/10 threshold and immutable-close adjustments.
- Membership: exclusive end, inclusive debt deadline, leap years/month ends, Daily calendar-day semantics, Traveler weekly entry limit and local midnight.
- Access: concurrent scans, signature/expiry/replay, no privileged bypass and online-only behavior.
- Training: seven-day boundaries, assignment scope, field-level audit, in-progress expiry completion and no new session while blocked.
- Identity/security: profile uniqueness, optional data, role/ownership isolation, first-login change, expiring/single-use recovery and private files.
- Backups/privacy: isolated restore with synthetic data, independent-copy/retention evidence and approved privacy criteria before production.
- Security, concurrency, dependency/CI and production-data changes require independent verification when implemented. No tests may mutate live data.

## Academic demo

Start with the price change in Administration and D1, then register a member, record a payment, exercise QR/photo access, record a workout and close cash. The [rehearsal guide](academic-demo-rehearsal.md) gives the steps, observed results and remaining cloud checks.

## Completion criteria

Planning baseline is complete when confirmed rules, proposals, remaining external actions and delivery order are reviewable and internally linked.

Application completion requires acceptance and security checks, current documentation, external restoration, privacy validation and explicitly authorized releases. Local delivery evidence and cloud/pilot gates appear in the milestone table.
