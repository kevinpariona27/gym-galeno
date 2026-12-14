# Action-by-role permission matrix

Planning matrix for B38, not implemented authorization. C = granted, N = denied. Grants reflect explicit user decisions and the defaults the user accepted in bulk (B48–B75). Public access is stated only where explicitly granted. `own` limits a grant to the actor's own records. Unlisted actions are denied until added here.

| Action | Admin | Reception / Cashier | Trainer | Member | Basis |
| --- | --- | --- | --- | --- | --- |
| Register member | C | C | N | N | B22: no public signup |
| Issue member activation after identity check | C | C | N | N | B25, B28, B48 |
| Assist member recovery after identity check | C | C | N | N | B24, B28 |
| Create staff account | C | N | N | N | B26, B77: DNI required at creation |
| List staff accounts | C | N | N | N | B26, B30, B94; `listStaff`; no DNI or credentials |
| List trainers for assignment | C | C | N | N | B68, B94; `listTrainers`; identifier and name only |
| Authorize assisted staff recovery | C | N | N | N | B30, B51; sole-admin recovery is operator CLI (B50) |
| Deactivate or reactivate a staff account | C: never their own | N | N | N | B106, B109, P11, A98; `deactivateStaff`, `reactivateStaff` |
| Change own password / use self-service recovery | C: own | C: own | C: own | C: own | B23, B24, B26 |
| End the presented session | C: own | C: own | C: own | C: own | B23, B26, B94; `signOut` |
| List active sessions and revoke another session | C: own | C: own | C: own | C: own | B114, A105; `listOwnSessions`, `revokeOwnSession`; temporary staff sessions denied; no cross-account access |
| Edit member profile (not DNI) | C | C | N | C: own phone, email, emergency contact | B53 |
| Look up a member by exact DNI | C | C | N | N | B22, B53, B79, B94; `lookupMember` |
| Set or replace a member's entry photo | C | C | N | N | B35, B46, B53, B94; `replaceMemberPhoto`; no viewing outside an entry check |
| Correct a member's DNI | C | N | N | N | B53: with reason |
| Access member medical information | C | N | C: assigned | C: own | B55 |
| Create/update member medical information | C | N | N | C: own | B76: separate medical consent and audited changes |
| Open / close daily cash; justify a retained count | C | C | N | N | B27, blind close under B34 and B60, confirmation under B109 and A98 |
| See expected cash while a session is open | N | N | N | N | B34, B60 |
| Record confirmed member payment; personally verify Yape/Plin funds | C | C | N | N | B07, B10 |
| Reverse erroneous payment with reason | C | N | N | N | B12, B13, B61 |
| List one membership's payments | C | N | N | N | B12, B60, B94; `listMembershipPayments`; no totals |
| Read current plan catalog and prices | C | C | C | C | B81, B99, A85: public, including on the home page; no session or personal data |
| Read the public catalog API reference | C | C | C | C | B111, A102: public; the reference exposes only the catalog operation and its response schema for every visitor |
| Create a group-class draft or reschedule an occurrence | C | N | N | N | B117, A108: Admin only; public denied; overlapping classes are allowed without room assignment or capacity control |
| Correct the name of a never-published group-class draft | C | N | N | N | B117, A108: public denied; no name-correction grant after publication, even with a pending reschedule |
| Discard a never-published group-class draft | C | N | N | N | B117, A108: public denied; no public event or cancellation; discard is not cancellation and does not imply physical deletion; retention and reuse remain open |
| Correct a group-class name after publication | N | N | N | N | B117, A108: public denied; no such permission is granted, including with a pending reschedule |
| Consult group-class drafts, including listing drafts | C | N | N | N | B117, A108: Admin only; public denied; no general management-listing grant |
| Publish or cancel a group-class occurrence | C | N | N | N | B117, A108: Admin only; no cancellation at or after the last published slot ends; public denied; other unlisted register actions remain denied |
| Reopen or delete a published-and-cancelled group-class occurrence in v1 | N | N | N | N | B117, A108: public denied; to offer it again, Admin creates another class as a draft |
| Read the public group-class calendar | C | C | C | C | B117, A108: anyone with the link, including without a session; no drafts or private records |
| Sell or renew membership; set initial payment deadline | C | C | N | N | B04, B06, B08, B79 |
| Read individual member balance | C | C | N | C: own, including while blocked | B21, B80: no cash totals or financial reports |
| Apply manual discount with reason | C | N | N | N | B32, B56: whole %, max 15, no stacking |
| Create or end a promotion | C | N | N | N | B97, B108, A97: own price and dates, managed in Administration |
| List current and upcoming promotions; pick one for a new sale | C | C | N | N | B97, B98, P09 |
| Change a debt payment deadline | C | N | N | N | B59: with reason |
| Set or change catalog prices | C | N | N | N | B70, B108, A97: new sales only, edited in Administration |
| Cancel membership without refund | C | N | N | N | B33, B58 |
| Approve exceptional expired/debt entry | N | N | N | N | B17 |
| Issue and display own check-in QR | N | N | N | C: own | B39, B46; existing member-only display intent includes own issuance; no public or staff issuance on another's behalf |
| Operate check-in scanner and retrieve its private identity photo | C | C | N | N | B39, B46, A44; same staff's bounded check-in only |
| Look up DNI and confirm check-in after physical identity check | C | C | N | N | B47, A45; same staff confirms; QR and DNI eligibility rechecked; no public access |
| Read and replace the private weekly schedule and closed dates | C | N | N | N | B112, A103; no public disclosure |
| Read the current entry opening-hours advisory | C | C | N | N | B112, A103; advice cannot confirm or deny attendance |
| Read entry rejection audit | C | N | N | N | B69, B70, A06; rejection records are distinct from attendance |
| Read confirmed entry dates and current streak | N | N | N | C: own, including while blocked | B113, A104; `listOwnAttendance` accepts a month only. Public access is denied. |
| Read, set, change or clear a member's Trainer-role assignment | C | C | N | N | B68; at most one, null allowed |
| List own assigned members | N | N | C: currently assigned | N | B15, B104; `listAssignedMembers`; identifier, name and active routine name only |
| List and manage exercise catalog | C | N | C | N | B66, B67 |
| Read templates | C: all | N | C: all, read-only | N | B67, B83 |
| Create templates | C | N | C: own creator | N | B67 |
| Edit templates | C: all | N | C: own created only | N | B67, B83; creator immutable |
| Read active member routine | C | N | C: currently assigned | C: own, including blocked | B15, B18, B84 |
| Create, replace or personalize member routine | C | N | C: currently assigned | N | B15, B18, B82, B83; template use obeys assignment |
| Start or resume own workout | N | N | N | C: own; start eligible and today's entry; resume existing live session | B21, B65, B85, B87; `startOrResumeWorkout` |
| Record sets or finish running workout | N | N | N | C: own, before 4 h; bound membership not administratively cancelled | B37, B65, B88; `replaceRunningSets`, `finishWorkout` |
| Read workout history and detail | C | N | C: currently assigned | C: own, including blocked | B15, B21, B36, B64; `listWorkoutHistory`, `getWorkout` |
| Read personal exercise records | N | N | N | C: own, including blocked | B21, B115; `listPersonalExerciseRecords` |
| Edit recorded workout history | C: any age | N | C: currently assigned, any age | C: own, eligible, today and prior 6 Lima dates | B36, B63, B64; `editWorkoutHistory` |
| Author or delete another member's running session; delete workouts | N | N | N | N | No confirmed permission; no such operation |
| View own balance while blocked | N | N | N | C | B21 |
| Start training after expiry / overdue block | N | N | N | N | B21, B17; live-session resume is not a new start |
| GET /sessions/current | C: own | C: own | C: own | N | B107, B26, B94, A96 |
| GET /dashboards/admin | C: aggregates; finance unavailable while any cash session open | N | N | N | B60, B69, B70, B89–B93, B108; A54, A68–A72, A97 |
| Download aggregate Admin summary export | C: all eligible visible summary totals, cash closed | N | N | N | B119, A110; public denied; query a fresh summary at download with the same filters; same authorization and password-change gate as the Admin summary; recheck current state; open cash or a retained count yields no file and an explanation; no individual rows, personal data or additional access; generate CSV with the selected range and one row per indicator at download, with no system copy; keep downloaded copies only in authorized Administration storage and do not share outside Administration; retention, format details and contract remain open |
| GET /dashboards/reception | N | C: today's attendance only | N | N | B69, B89; A54, A68 |
| GET /dashboards/trainer | N | N | C: current assignment aggregate only | N | B68, B69, B89, B90, B93; A54, A68, A69, A72 |
| Consult or register an equipment machine | C | N | N | N | B116, A107; public denied; draft `listEquipmentMachines`, `createEquipmentMachine` |
| Consult or register dated performed equipment maintenance | C | N | N | N | B116, A107; public denied; draft `listEquipmentMaintenance`, `createEquipmentMaintenance` |
| Consult, register or explicitly close an equipment fault | C | N | N | N | B116, A107; public denied; draft `listEquipmentFaults`, `createEquipmentFault`, `closeEquipmentFault` |
| Edit or delete equipment records, or reopen a fault in v1 | N | N | N | N | B116, A107; public denied; no such action is offered in v1 |
| Publish an announcement | C | N | N | N | B118, A109; required plain-text title and body, no attachments; publisher chooses the end date; public denied |
| Withdraw a published announcement | C | N | N | N | B118, A109; public denied; Admin may publish another |
| List current announcements privately to locate them for withdrawal | C: current only | N | N | N | B118, A109; public denied; separate from the member app read; no expired or withdrawn history in v1 |
| Edit a published announcement | N | N | N | N | B118, A109; public denied; Admin may withdraw and publish another instead |
| Read announcements in the private member app | N | N | N | C: authenticated member, including while membership is blocked | B118, A109; public denied; same current announcements under existing visibility rules; withdrawn and expired announcements are not shown; no staff access to this member read; no gym or additional function access is granted and other permissions remain unchanged |
| View audit history | C | N | N | N | B70 |
| Real refunds / membership freezing / offline financial approval | N | N | N | N | B14, B42 |

## Enforcement and review

Server-side checks cover both role and record ownership (`assigned`, `own`). One account has one role (B54); a staff member who trains uses a separate member profile.

The three dashboard routes deny the unauthenticated public as well as members, and retain the password-change gate. No cross-role dashboard grant is implied.

Blindness during cash counting covers every endpoint that could reveal expected cash or financial reports while a session is open, not just one label (B60).

Before implementing an operation, link its row to the OpenAPI operation, its authorization errors and its acceptance scenarios. This table does not assert that any permission has been implemented or verified.
