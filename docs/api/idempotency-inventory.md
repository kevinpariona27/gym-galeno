# Retryable API operation inventory

This is an inventory, not approval to change behavior. Routes are relative to `/api/v1`. The scope is the eight checked-in OpenAPI documents, including operations that create security, audit or transient check state as well as business records. Caller means the role that can actually call the operation, not the role of its target. Public means an unauthenticated caller; ownership and role-specific restrictions are stated where relevant. Personal records (RP) are read-only: `GET /me/workouts/records` is Member-only, not a Trainer write.

Each table heading links the contract for every row under it. Evidence links below identify the specific existing test and what it covers; a source link identifies an implementation observation instead. A test link is evidence that the test exists, not a claim that it was run for this inventory. Where repeat evidence is not identified, it is explicitly unknown. In particular, a successful first request alone does not establish retry behavior.

## Classification

- **Existing key**: the request has a caller-generated identifier for the particular command. State the observed repeat response; a key does not necessarily provide response replay.
- **Repeat-safe without a key**: the stated effect of the same request is bounded by an explicit contract or implementation condition. This can mean a rejection with no second effect, not replay of the first response. The condition and its limits are part of the classification; intervening changes can matter.
- **Duplicate risk**: an additional command can create another record, event, session, credential, or other state, or otherwise change security state on repeat. This is not a claim that every repeat succeeds.
- **Unknown**: available evidence here does not establish a full repeat outcome. Unique DNI/email, a resource ID, a single-use credential, an expected revision and a digital payment reference are not request-specific idempotency keys. A unique final record is not proof of replay, absence of audit side effects, or safety after state changes. A server-generated UUID is not a client retry key either.

## Entry and attendance

Contract: [entry and attendance](entry-attendance.openapi.yaml).

| Method and route | Caller | Classification | Repeated effect and evidence |
| --- | --- | --- | --- |
| `PUT /opening-hours` | Admin | Repeat-safe without a key | Replacing with the same schedule leaves the schedule value the same absent an intervening write; no response-replay mechanism is specified. [Opening-hours handler](../../apps/api/src/index.ts) uses a schedule upsert; the [opening-hours test](../../tests/opening-hours.test.mjs) covers saving and reading, not an identical retry. |
| `POST /me/entry-qr` | Member, own | Duplicate risk | Each successful issue creates another short-lived QR token. The [QR handler](../../apps/api/src/entry-qr.ts) generates and stores a fresh handle; the [QR test](../../tests/entry-attendance.test.mjs) covers issuance, not identical-request deduplication. |
| `POST /entry/qr-scans` | Admin or Reception | Repeat-safe without a key | Reuse of the same consumed QR is rejected, not replayed; a successful scan creates a pending check, not attendance. The [entry preflight test](../../tests/entry-attendance.test.mjs) checks reuse returns 409. |
| `POST /entry/dni-lookups` | Admin or Reception | Duplicate risk | A known eligible member can get a new pending check on another lookup; known-member eligibility rejections can add audit events. The [entry preflight test](../../tests/entry-attendance.test.mjs) creates two checks and also checks unknown DNI creates no records. |
| `POST /entry/checks/{checkId}/photo` | Admin or Reception, initiating staff only | Unknown | Successful retrieval records photo-view state; unavailable photo invalidates the check. The [entry preflight test](../../tests/entry-attendance.test.mjs) covers one retrieval and ownership, but identical-repeat effects are not established. |
| `POST /entry/checks/{checkId}/confirmation` | Admin or Reception, initiating staff only | Repeat-safe without a key | A used check is rejected, not replayed. A different check can be rejected for the daily limit and audited; no blanket no-side-effect claim is made for that case. The [entry preflight test](../../tests/entry-attendance.test.mjs) checks one attendance from concurrent checks and 404 on reuse of the used check. |

## Front desk

Contract: [front-desk support](front-desk.openapi.yaml).

| Method and route | Caller | Classification | Repeated effect and evidence |
| --- | --- | --- | --- |
| `PUT /members/{memberId}/photo` | Admin or Reception | Duplicate risk | Replacement stores a new private object/reference and records the actor; same visible photo bytes do not prove no extra audit. The [photo handler](../../apps/api/src/front-desk.ts) performs replacement and inserts an audit; the [photo test](../../tests/front-desk.test.mjs) covers two different replacements and their audits, not an identical retry. |
| `POST /staff/{staffId}/deactivation` | Admin, another staff account | Repeat-safe without a key | An already closed account conflicts and does not close again. The [deactivation test](../../tests/staff-deactivation.test.mjs) checks a repeated 409 and one deactivation audit. |
| `POST /staff/{staffId}/reactivation` | Admin, closed staff account | Repeat-safe without a key | A non-closed account conflicts without change; this is rejection, not replay. The [reactivation tests](../../tests/staff-deactivation.test.mjs) cover the conflict and a successful reopening, but do not retry the same successful reopening. |
| `DELETE /sessions/current` | Admin, Reception, Trainer or Member; presented session, including temporary staff session; Public without a live session | Repeat-safe without a key | Sign-out or a repeat without a live session returns 204 and clears the cookie; other sessions remain. The [sign-out test](../../tests/front-desk.test.mjs) checks two calls, no-session sign-out and other-session isolation. |

The fifth non-GET operation in this contract, `POST /members/lookups`, is **excluded as read-only**: Admin or Reception sends DNI in a body to avoid a URL, and the contract calls it a read. The [front-desk test](../../tests/front-desk.test.mjs) covers lookup authorization and results, not a write. It is distinct from the state-changing entry DNI lookup above.

## Identity

Contract: [identity](identity.openapi.json). The recovery and verification credentials below authenticate a flow; they are not caller-generated command keys.

| Method and route | Caller | Classification | Repeated effect and evidence |
| --- | --- | --- | --- |
| `POST /members` | Admin or Reception | Repeat-safe without a key | The same DNI is rejected as duplicate; this is not replay and does not deduplicate a request with another DNI. The [registration test](../../tests/member-onboarding.test.mjs) checks duplicate and concurrent DNI rejection. |
| `POST /staff` | Admin | Repeat-safe without a key | A duplicate normalized staff email is rejected, not replayed. DNI is not globally unique. The [staff creation test](../../tests/staff-identity.test.mjs) checks duplicate email and concurrent creation. |
| `POST /members/{memberId}/activation` | Admin or Reception, in-person member identification | Duplicate risk | Reissue replaces the prior activation credential; a retry can invalidate the code already delivered. The [activation test](../../tests/member-onboarding.test.mjs) checks reissue invalidates the first code. |
| `POST /activation` | Public, holder of matching DNI and code | Repeat-safe without a key | A consumed activation is rejected, not replayed; invalid attempts on an unconsumed code can increment its lock counter. The [activation test](../../tests/member-onboarding.test.mjs) checks concurrent single use and consumed-code rejection. |
| `POST /sessions/member` | Public, authenticating a member | Duplicate risk | Successful repeats can grant distinct sessions; failed attempts affect lock counters. The [member login handler](../../apps/api/src/member-onboarding.ts) generates and inserts each session; the [login test](../../tests/member-onboarding.test.mjs) covers lockout and successful logins, not session deduplication. |
| `POST /sessions/staff` | Public, authenticating staff | Duplicate risk | Successful repeats can grant distinct sessions; failures affect lock counters. The [staff login handler](../../apps/api/src/index.ts) generates and inserts each session; the [staff login test](../../tests/staff-identity.test.mjs) covers login and lockout, not session deduplication. |
| `POST /recovery/requests` | Public, verified-email recovery when eligible | Duplicate risk | Another eligible request can issue and deliver another credential; a generic 202 does not prove that no state changed. The [recovery handler](../../apps/api/src/member-recovery.ts) issues credentials when delivery is configured; the [email recovery test](../../tests/member-profile.test.mjs) covers delivery eligibility, not identical retries. |
| `POST /recovery/completions` | Public, holder of a recovery credential | Duplicate risk | A consumed credential is rejected rather than replayed, but failed/consumed attempts can update lockout counters. The [staff recovery test](../../tests/staff-identity.test.mjs) and [member recovery test](../../tests/member-profile.test.mjs) cover consumption; the [staff](../../apps/api/src/index.ts) and [member](../../apps/api/src/member-recovery.ts) handlers show failed-attempt writes. |
| `POST /members/{memberId}/assisted-recovery` | Admin or Reception, in-person member identification | Duplicate risk | Another issuance can replace the member's prior recovery credential. The [member recovery handler](../../apps/api/src/member-recovery.ts) replaces it; the [member recovery test](../../tests/member-profile.test.mjs) covers issuance and consumption, not reissue. |
| `POST /staff/{staffId}/assisted-recovery` | Admin, in-person staff identification; sole-admin recovery excluded | Duplicate risk | Reissue invalidates earlier staff credentials rather than replaying them, as the contract and [staff recovery handler](../../apps/api/src/index.ts) state. The [staff recovery test](../../tests/staff-identity.test.mjs) covers reissue after consumption, not invalidation of a still-live earlier credential. |
| `DELETE /me/sessions/{sessionId}` | Admin, Reception, Trainer or Member; another own active session, temporary staff excluded | Repeat-safe without a key | After revocation the same target is no longer active and returns 404, not the original 204. The [own-session test](../../tests/own-sessions.test.mjs) checks this repeat and other-session isolation. |
| `PATCH /me/password` | Admin, Reception, Trainer or Member; own account | Repeat-safe without a key | Success revokes the caller's sessions; a repeat using the revoked session cannot repeat the update. This is not replay and does not describe a later newly authenticated request. The [password-change tests](../../tests/member-profile.test.mjs) and [staff identity tests](../../tests/staff-identity.test.mjs) cover change and session revocation; identical retry evidence is unknown. |
| `PATCH /members/{memberId}/profile` | Admin or Reception | Unknown | Sets supplied profile fields; changing email invalidates verification. The [staff profile test](../../tests/member-profile.test.mjs) covers fields and authorization, not identical-repeat effects. |
| `PATCH /me/profile` | Member, own | Unknown | Sets supplied own profile fields; changing email invalidates verification. The [own profile test](../../tests/member-profile.test.mjs) covers validation and ownership, not identical-repeat effects. |
| `PATCH /members/{memberId}/dni` | Admin | Unknown | Corrects unique DNI and records a reason; uniqueness alone does not establish what an identical retry does to audit or credentials. The [DNI test](../../tests/member-profile.test.mjs) covers correction and duplicate DNI, not an identical retry. |
| `PUT /members/{memberId}/medical` | Admin, or Member on own record | Duplicate risk | A write records consent and audit; the [medical handler](../../apps/api/src/member-medical.ts) writes a fresh nonce and audit on a successful repeat. The [medical test](../../tests/member-profile.test.mjs) covers consent and access, not identical retry. |
| `POST /me/email-verification/requests` | Admin, Reception, Trainer or Member; own current email | Duplicate risk | With delivery configured, another eligible request can issue another token and mail; without a sender the local handler returns 202 without issuing. The [verification handler](../../apps/api/src/email-verification.ts) shows both paths; the [verification test](../../tests/member-profile.test.mjs) covers issuance, not identical retries. |
| `POST /me/email-verification/completions` | Admin, Reception, Trainer or Member; own current email | Repeat-safe without a key | A reused token is rejected without changing verification state, not replayed. The [verification test](../../tests/member-profile.test.mjs) checks 204 then 400 for the same token. |

## Memberships and promotions

Contract: [memberships](memberships.openapi.yaml).

| Method and route | Caller | Classification | Repeated effect and evidence |
| --- | --- | --- | --- |
| `PATCH /plans/{basePlanCode}/price` | Admin | Repeat-safe without a key | Setting the same base price preserves the price value absent an intervening write; the [price handler](../../apps/api/src/memberships.ts) updates that value. The [price test](../../tests/memberships.test.mjs) covers price changes, not an identical retry or response replay. |
| `POST /promotions` | Admin | Duplicate risk | Repeating a valid creation can insert another promotion. The [promotion handler](../../apps/api/src/promotions.ts) generates a new ID for each insert; the [promotion test](../../tests/memberships.test.mjs) covers creation and validation, not identical retries. |
| `POST /promotions/{promotionId}/end` | Admin | Repeat-safe without a key | An already ended promotion conflicts instead of replaying 204. The [promotion test](../../tests/memberships.test.mjs) checks 204 then 409. |
| `POST /members/{memberId}/memberships` | Admin or Reception; manual discount Admin only | Unknown | A repeated overlapping sale conflicts, but overlap prevention is not general request replay, and a changed period or later state can permit another sale. The [sales test](../../tests/memberships.test.mjs) checks one overlapping repeat; full retry behavior is unknown. |
| `POST /members/{memberId}/memberships/renewals` | Admin or Reception; manual discount Admin only | Duplicate risk | Each eligible renewal appends after the latest period, so a retry after a lost response can add another period and booked debt. The [renewal handler](../../apps/api/src/memberships.ts) chooses the latest end and a fresh ID; the [renewal test](../../tests/memberships.test.mjs) covers one append, not two identical renewals. |
| `PATCH /memberships/{membershipId}/payment-deadline` | Admin | Duplicate risk | Repeating a successful update while debt remains can insert another deadline-change event even if the visible deadline is unchanged. The [deadline handler](../../apps/api/src/memberships.ts) writes an event on each successful update; the [deadline test](../../tests/memberships.test.mjs) covers update and post-cancellation conflict, not an identical retry. |
| `POST /memberships/{membershipId}/cancellation` | Admin | Repeat-safe without a key | A second cancellation of the same already-cancelled membership conflicts rather than returning the first result. The [cancellation test](../../tests/memberships.test.mjs) checks the 409 and unchanged balance. |

## Payments and cash

Contract: [payments and cash](payments-cash.openapi.yaml).

| Method and route | Caller | Classification | Repeated effect and evidence |
| --- | --- | --- | --- |
| `POST /cash-sessions` | Admin or Reception | Repeat-safe without a key | Only one session per Lima date; a repeat for that date conflicts rather than replaying the opened session. The [cash test](../../tests/payments-cash.test.mjs) checks 201 then 409. A later date is a different session. |
| `POST /cash-sessions/{date}/close` | Admin or Reception | Repeat-safe without a key | The first count may be retained pending a justification-only request; after close, another close conflicts and does not expose the snapshot. This is a two-step flow, not general replay. The [blind-close tests](../../tests/payments-cash.test.mjs) check retained-count protection and post-close conflict. |
| `POST /memberships/{membershipId}/payments` | Admin or Reception; recorder verifies digital funds | Existing key | Caller-generated UUID `paymentId` identifies the payment. Reuse returns 409 without another collection, including changed payload; it does **not** replay 201. The [payment tests](../../tests/payments-cash.test.mjs) check identical and concurrent reuse, changed payload, cross-membership reuse, balances and cash totals. Digital reference uniqueness per method is a separate constraint. |
| `POST /payments/{paymentId}/reversal` | Admin | Repeat-safe without a key | The target is an existing payment, not a new request key. The reversal happens once; duplicate reversal conflicts instead of replaying 204. The [payment tests](../../tests/payments-cash.test.mjs) check concurrent and post-close duplicate reversals and balances. |

## Training routines

Contract: [training routines](training-routines.openapi.yaml). Revision or active-ID checks reject stale commands; they are not response replay or caller-generated request keys.

| Method and route | Caller | Classification | Repeated effect and evidence |
| --- | --- | --- | --- |
| `POST /exercises` | Admin or Trainer | Duplicate risk | Each successful request can create another catalog entry. The [catalog handler](../../apps/api/src/training-catalog.ts) generates a fresh ID; the [catalog test](../../tests/training-catalog.test.mjs) covers creation, not identical retries. |
| `PUT /exercises/{exerciseId}` | Admin or Trainer | Repeat-safe without a key | A successful update advances revision; stale `expectedRevision` conflicts, not replay. The [catalog test](../../tests/training-catalog.test.mjs) checks a stale revision, but uses different fields on the stale request. |
| `POST /training-templates` | Admin or Trainer, own created template | Duplicate risk | Each successful request can create another template. The [catalog handler](../../apps/api/src/training-catalog.ts) generates a fresh ID; the [catalog test](../../tests/training-catalog.test.mjs) covers creation, not identical retries. |
| `PUT /training-templates/{templateId}` | Admin on any; Trainer on own created template | Repeat-safe without a key | A stale revision conflicts rather than replaying the first response. The [catalog test](../../tests/training-catalog.test.mjs) repeats a successful payload with its old revision and checks 409. |
| `PUT /members/{memberId}/trainer-assignment` | Admin or Reception | Repeat-safe without a key | A stale revision conflicts and does not change the assignment; a new revision is a new command. The [assignment test](../../tests/training-routines.test.mjs) checks stale and concurrent conflicting revisions; an identical retry is not separately tested. |
| `PUT /members/{memberId}/routine` | Admin or currently assigned Trainer | Repeat-safe without a key | Successful replacement creates a new active ID and archives the old snapshot; repeating the old `expectedActiveId` conflicts, not replay. The [routine test](../../tests/training-routines.test.mjs) checks the same input against the now-stale active ID. |

## Workouts

Contract: [workout sessions](workout-sessions.openapi.yaml).

| Method and route | Caller | Classification | Repeated effect and evidence |
| --- | --- | --- | --- |
| `POST /me/workouts` | Member, own | Repeat-safe without a key | While the same workout is live, start/resume returns that session, including concurrent starts; after completion, timeout or cancellation a later eligible start can create another workout. The [workout start test](../../tests/workout-sessions.test.mjs) checks concurrent 201/200 with the same body and the live-session boundary. |
| `PUT /me/workouts/{workoutId}/sets` | Member, own running workout | Repeat-safe without a key | A successful replacement increments revision and audit; the old revision is rejected without another write, not replayed. The [running-write test](../../tests/workout-sessions.test.mjs) checks stale revision and unchanged saved workout; its stale payload differs from the successful payload. |
| `POST /me/workouts/{workoutId}/finish` | Member, own running workout | Repeat-safe without a key | A workout completes and advances progression once; a simultaneous duplicate loses with 409 rather than replaying 200. The [running-write test](../../tests/workout-sessions.test.mjs) checks concurrent identical finishes and one completed change. |
| `PATCH /workouts/{workoutId}/history` | Admin; currently assigned Trainer; or eligible own Member within seven Lima dates | Repeat-safe without a key | The contract requires `expectedRevision`, rejects stale revisions without data, revision or audit changes, and records successful changes. The [history handler](../../apps/api/src/workout-history.ts) applies the revision guard; the [running-write test](../../tests/workout-sessions.test.mjs) covers history updates and audit, but not an identical stale retry. No response replay is specified. |

## GETs and boundaries

No state-changing GET was confirmed in the eight contracts or the corresponding inspected local handlers. In particular, [medical GET](../../apps/api/src/member-medical.ts) reads/decrypts rather than writing an audit, and [workout GET](../../apps/api/src/workout-sessions.ts) derives timeout/cancellation status for the response rather than persisting it on that GET. The [personal-record handler](../../apps/api/src/workout-records.ts) reads saved sets; it does not create a personal record. The [staff-dashboard contract](staff-dashboards.openapi.yaml) explicitly describes all three dashboard GETs as read-only and has no POST/PUT/PATCH/DELETE operations. Internal or CLI-only writes are outside this inventory.

## First follow-up candidate

**`POST /members/{memberId}/memberships/renewals`.** This is one proposal for investigation, not authorization to implement it. As described in the table, a retry after an ambiguous response can append a second membership period and book an extra balance; overlap protection does not detect the duplicate intent because the periods are adjacent. Existing test evidence covers the append rule, not a duplicate retry.

The following decisions remain open for this candidate; none is settled by this inventory:

1. Key scope, including caller and target boundaries, and retention duration.
2. Whether and how the same key and same payload replay the original result.
3. How concurrent duplicates are coordinated and what each caller receives.
4. How reuse of a key with a changed payload conflicts.

Any follow-up needs its own contract, authorization and test decisions before behavior changes; this document does not define them for other operations or close the parent effort.
