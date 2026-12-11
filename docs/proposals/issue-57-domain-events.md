# ADR: Domain events and transactional outbox

- **Status:** Proposed; not approved by the user or maintainer
- **Date:** 2026-12-10
- **Scope:** Local design for issue [#57](https://github.com/kevinpariona27/gym-galeno/issues/57), roadmap item 7.1
- **Decision owners:** User and maintainer approval are required before this ADR is accepted; issue #57 remains open until its owner reviews the proposal

## Context

The issue asks modules to publish facts such as a confirmed entry, recorded payment, or expired plan through a transactional D1 outbox. No event bus, outbox table, dispatcher, subscriber contract, or domain-event policy currently exists. This ADR proposes a boundary for later implementation; it does not authorize schema, API, runtime, or permission changes.

Evidence in the current checkout:

- [Architecture](../architecture.md) places business validation and transactional operations in the API and separates Membership, Finance, Access, and Training modules. It requires atomic attendance decisions and related financial writes, and says retries must distinguish a repeated request from a legitimate new payment.
- [Membership and payment contracts](../api/README.md) require OpenAPI before behavior and describe caller-supplied `paymentId` reuse as a conflict without a second payment. `membership_payments.command_id` and `payment_reversals.command_id` are unique in migration 0014.
- [Entry confirmation](../../apps/api/src/entry-confirmation.ts) executes the attendance decision, attendance insertion, and rejection insertion through one D1 batch. The current confirmation generates a `command_marker`; the contract addresses a one-use `checkId` resource but does not promise replay of a prior success response. `attendance.check_id` and `(member_id, local_date)` constrain duplicate attendance.
- [Membership operations](../../apps/api/src/memberships.ts) use D1 batches for membership sale/promotion association and for cancellation or deadline changes with the existing membership audit table.
- The [permission matrix](../permissions.md) grants payment recording to Admin and Reception, payment reversal and cancellation to Admin only, and check-in confirmation to Admin and Reception. Unlisted actions are denied.
- The issue points to `docs/roadmap.md` at commit `3e286a175764fd215a7dbf7050c9a9925c5dddfa`. That commit object is available locally but is not an ancestor of this worktree's `HEAD`; its roadmap calls S7 item 7.1 “Modules publish facts (entry confirmed, payment recorded, plan expired) instead of calling each other; transactional outbox in D1” and lists an ADR as the dependency. This proposal addresses that item while leaving its delivery and consumer decisions open.

## Decision proposed

Use a D1 transactional outbox as the durable handoff between an authorized domain mutation and future internal consumers. The business mutation and its outbox row must commit in the same D1 atomic batch. A batch failure or conditional no-op must leave no event for that mutation. The outbox records facts after successful state changes; it does not decide whether the caller may perform them.

The outbox is an internal delivery mechanism, not a new user-facing capability. It grants no role access to publish arbitrary events, read the outbox, replay events, or invoke consumers. Existing authorization remains authoritative. In particular, no event may create an entry exception, payment, reversal, cancellation, refund, or other business write. Any new externally callable write still requires a defined OpenAPI operation, an explicit permission-matrix row, and linked acceptance coverage before behavior is implemented, as required by B38 and the delivery plan.

### Proposed event envelope

Each outbox row should have:

- `event_id`: immutable UUID generated once for the successful command and persisted with the business mutation;
- `event_type` and `schema_version`: explicit, versioned names for the fact and payload shape;
- `aggregate_type` and `aggregate_id`: the affected domain entity;
- `occurred_at`: the command's recorded timestamp, not a consumer processing time;
- `command_id`: the stable identifier for the originating accepted write, where its contract already defines one;
- `payload`: the minimum identifiers and fact data needed by an approved internal consumer, with no credentials, QR tokens, photo content, medical text, or unrelated personal data;
- delivery state sufficient to distinguish pending, delivered, and retryable failure, plus attempt metadata and last error suitable for operations without sensitive payload logging.

The exact SQL representation, payload serialization, retention, ordering scope, and operational visibility remain implementation decisions. Do not include a guessed retention period or retry schedule in the schema or contract.

### Stable identity and retry behavior

The outbox row is created only on the first successful application of the originating command. Its `event_id` is generated before the atomic batch and the same value is bound to that batch's outbox insert. Enforce uniqueness for `event_id` and for the originating command/event identity so a retry cannot create a second logical event.

Where a current operation already has a stable command identifier, reuse it as the event's `command_id`: for example, the `paymentId` on `recordPayment`. The event ID itself is stored on first success and is not regenerated by a dispatcher retry. A repeated `paymentId` remains governed by the existing API contract: it conflicts without a second payment, and must not append a second event for that payment command. It is not a new payment attempt. For entry confirmation, the existing `checkId` identifies the one-use check resource: the first successful confirmation may produce its fact once; repeating confirmation cannot append another event, but the contract does not promise the original `201` response is replayed. Neither rule changes the existing API response semantics.

For a mutation with no stable request/command identity in its current contract, the event design alone cannot make a lost-response retry distinguishable from a legitimate new write. Before adding an event to such a mutation, define its retry identity and response semantics in OpenAPI, confirm its existing permission row (or resolve a missing one), and link acceptance scenarios. Do not silently treat matching payloads as the same command. A genuinely new authorized write receives a new command identity and, if successful, its own event, even when its payload matches an earlier command.

### Atomic write shape

For each eligible mutation, prepare the business write and conditional outbox insert in one D1 `batch()`. The outbox insert should be conditioned on evidence that the business mutation succeeded, following existing `changes()`-guarded audit patterns. A unique constraint or later statement failure must fail the whole batch so neither the business mutation nor event persists. The batch must not turn previously separate actions into a larger permission grant. Emit only facts for rows actually committed by that command. For example, an entry fact is emitted only when attendance is created; an eligibility rejection is not a confirmed-entry event. A payment-reversal fact is emitted only when the authorized Admin reversal commits.

### Delivery and retries

A future dispatcher reads pending rows and invokes only explicitly approved internal handlers. The proposed delivery guarantee is **at least once**, subject to explicit approval: a crash after a handler acts but before delivery is marked may invoke it again. Therefore each handler must deduplicate by `event_id` or have an intrinsically idempotent effect. This concerns repeated delivery of one event; it does not authorize creating a second event for the same successful originating command. The dispatcher marks delivery only after successful handling; transient failures remain retryable and preserve the same `event_id` and payload. Permanent-failure classification, retry delay/backoff, maximum attempts, alerting, ordering, and manual replay authority are open decisions; there is no approved dead-letter or discard policy.

A dispatcher retry is not a new domain write and must never repeat the original API mutation. Event consumers may not call privileged public endpoints to bypass their authorization checks. If a future consumer needs to create business state, specify that action's authority and contract separately before implementation.

## Bounded alternative considered

**Direct synchronous module calls after the D1 write:** simpler initially and avoids an outbox table/dispatcher. It is not recommended for cross-module effects because a process failure between commit and call can lose the notification, while retrying the request can repeat a side effect. Restricting all effects to synchronous D1 writes inside the same batch remains a valid choice for tightly coupled records that are part of the same domain mutation; the outbox is proposed for durable handoff to independently retried internal consumers.

This ADR does not select a broker or external queue. Adding one would introduce another system and delivery/failure boundary before the repository has a consumer requirement.

## Representative synthetic verification plan (future implementation)

Use an isolated Miniflare/D1 database and only synthetic accounts, member, membership, cash session, and payment data. Exercise the existing `recordPayment` operation as the representative authorized mutation (OpenAPI `recordPayment`, B07/B09/B10/B62, A05/A07/A08/A49, Admin or Reception permission):

1. Record a valid synthetic payment with a fresh caller-generated `paymentId`; query D1 read-only and confirm exactly one payment and exactly one matching `payment_recorded` outbox row committed together.
2. Re-submit the exact `paymentId` after simulating a lost response. Confirm the existing contract's conflict response, no second payment, no second outbox row, and the original `event_id` is unchanged.
3. Force a deterministic constraint failure in the batch after the conditional payment write would otherwise succeed. Confirm both the payment and outbox row are absent after rollback and that a subsequent valid attempt with a new command identity creates one payment and one event.
4. Inject a handler failure after reading the event, then retry delivery. Confirm the dispatcher keeps the same `event_id`, the handler's deduplication prevents a duplicate effect, and delivery is marked only after success.
5. Attempt the operation with a role denied by the existing permission matrix and confirm no payment or outbox row is written. Also confirm an event/dispatcher path cannot create a payment or bypass the public API's permission checks.

This is a proposed plan, not executed evidence. The future runtime change must first add/approve the storage contract and preserve the existing API permission and response semantics. Issue #57 also requests rollback verification for the outbox insert itself; the forced-batch-failure case above covers both records.

## Approval gates and open decisions before implementation

This proposal does not satisfy the approval gate in issue #57. The user and maintainer must explicitly accept the ADR before implementation. Acceptance must resolve or explicitly defer the selected first events and consumers, whether at-least-once delivery is acceptable for them, and the associated deduplication, retry, retention, ordering, failure, and replay policies. No unresolved permission is authority: any new externally callable action needs its own OpenAPI contract, permission cell, and linked acceptance coverage before behavior under B38. A proposal review alone does not approve migrations, runtime behavior, or new permissions.

- Which domain facts are in the first implementation slice, and which committed mutations are excluded?
- Is at-least-once delivery acceptable for every selected consumer, and what is each handler's deduplication boundary?
- What are retry/backoff, permanent-failure, alerting, ordering, retention, and authorized replay policies?
- Which operations lacking a stable command ID need a contract revision before event capture?
- What operational role, if any, may inspect delivery health without exposing payload or sensitive records?

## Consequences

If approved, the design makes durable internal notification part of each selected authorized mutation's commit and supports repeatable dispatch without changing the event's identity. It also adds storage and operational work, requires idempotent consumers, and cannot establish a complete retry or retention policy until the open decisions are resolved. No migration, schema, API, runtime, CI, or permission change is made by this ADR.

## References

- [Issue #57](https://github.com/kevinpariona27/gym-galeno/issues/57)
- [Requirements](../requirements.md), including B07–B12, B16–B17, B33, B38, B62, B79 and related acceptance scenarios
- [Action-by-role permission matrix](../permissions.md)
- [Architecture](../architecture.md)
- [Delivery plan](../delivery-plan.md)
- [Payment and cash OpenAPI](../api/payments-cash.openapi.yaml)
- [Entry and attendance OpenAPI](../api/entry-attendance.openapi.yaml)
- [Membership OpenAPI](../api/memberships.openapi.yaml)
- [API contract index](../api/README.md)
- D1 migrations `0013_membership_events.sql`, `0014_payments_cash.sql`, `0015_entry_attendance.sql`
- Runtime references: `apps/api/src/entry-confirmation.ts`, `apps/api/src/memberships.ts`
