---
title: Scheduled jobs and safe reprocessing
owner: TBD
sources:
  - docs/requirements.md
  - wrangler.academic-api.jsonc
  - apps/api/src/memberships.ts
  - tests/entry-attendance.test.mjs
verified: 6e93572
status: draft
---

# ADR draft: scheduled jobs and safe reprocessing

**Proposed, not approved.** Leave cron disabled. Calculate read-only expiry and debt results from existing dates when a caller needs them. For future background work that changes state, prove the Lima-date boundary and safe reprocessing in an isolated synthetic environment before enabling a trigger. [Issue #17](https://github.com/kevinpariona27/gym-galeno/issues/17) tracks that proof.

## Context

- The scope of issue #17 groups entry auto-close, expiring plans and overdue debt under scheduled jobs. These have different effects. The [membership operation](../../apps/api/src/memberships.ts) already derives status from dates; reading a status does not require cron. The internal list in [#18](https://github.com/kevinpariona27/gym-galeno/issues/18) is separate from reminders.
- [Cloudflare Cron Triggers](https://developers.cloudflare.com/workers/configuration/cron-triggers/) run on UTC. The [scheduled handler](https://developers.cloudflare.com/workers/runtime-apis/handlers/scheduled/) provides the intended execution instant in UTC milliseconds. Business dates use `America/Lima` (B02 in the [requirements](../requirements.md)).
- The [academic Worker configuration](../../wrangler.academic-api.jsonc) has no cron trigger. Entry auto-close depends on [#10](https://github.com/kevinpariona27/gym-galeno/issues/10); a non-blocking opening-hours advisory (B112) is not a rule for closing an occupancy record. When no closing time is configured for a day in Lima, the maintainer selected “No cerrar automáticamente — recomendado”: Reception can record exits manually; do not invent a cutoff or modify historical attendance.

## Recommended design for review

| Concern | Proposal |
| --- | --- |
| Read-only facts | Derive candidate expiry/debt from existing data on request. Do not add a job, stored status or message solely to populate a list. |
| Time | For a future daily job, derive the target Lima date from the original scheduled instant. A retry after midnight must keep its original target rather than recalculate using the retry's wall clock. |
| Duplicate effects | Treat a repeated invocation as possible. For a future state-changing job, identify the logical work by job, target date and affected entity where applicable; an already applied effect must not run again. Do not report a run as completed unless its required effects are durable. The storage and transaction design is not selected here. |
| Failure | Record the outcome without personal data. Leave the affected work recoverable, and only replay it under an approved policy. Do not assume the platform guarantees automatic retries, ordering or exactly-once delivery. |

**Alternative:** Schedule all three tasks upfront. Not recommended: it would add operational dependencies to read-only work and assume an entry-closing rule and reminder channel that are not authorized.

## Synthetic acceptance proposal — not executed

Use an isolated Worker and synthetic D1 with deterministic instants, following the clock setup in [entry tests](../../tests/entry-attendance.test.mjs). Choose fixtures whose scheduled instants fall immediately before and at midnight in Lima; these are test inputs, not a proposed run time. Verify that two invocations on opposite sides of the boundary target different Lima dates. Reinvoke the first after the boundary: it must retain its original date and, for a future approved state change, must not duplicate its effect. Simulate a failure before completion and verify that the approved replay behavior does not duplicate durable effects or claim a success before completion. Until a business write is approved, keep the test design separate from any application handler or external delivery.

## Decisions required before enabling anything

- **Gym owner (#10):** validate the occupancy rules and supply the official capacity. Use a configured Lima closing time for automatic closure only once the occupancy workflow is approved. Do not infer a cutoff from the advisory.
- **Product owner:** name the first job with a real consumer and its intended effect. No reminders or recipient selection are approved here.
- **Operator:** agree on the run time, missed-run and catch-up behavior, retry budget/backoff, and failure handling. No time, batch limit or retry count is selected.

No handler, migration, Cron Trigger, policy change or deployment is part of this draft.
