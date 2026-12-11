# Issue #53 — observability proposal

**Status: proposal only.** This document records existing synthetic evidence and a bounded candidate for future Worker observations. It does not add instrumentation, alerts, an alert destination, Cloudflare configuration, or accepted policy. No observability feature is implemented by this change.

## Existing evidence and current behavior

The Worker entrypoint in `apps/api/src/index.ts` applies response headers and maps uncaught errors to the generic HTTP 500 response `{ code: "internal_error", message: "Request failed." }`. It does not emit shared request counts, durations, or error metrics. Expected route failures are returned by their handlers. The permission matrix grants no observability-specific action; unlisted actions remain denied.

The checked-in [synthetic check-in benchmark](../synthetic-checkin-benchmark.md) is evidence from a repeatable local workload, not a general-purpose monitoring system:

- Three local Miniflare runs each completed 500 synthetic check-ins across five logical desk flows, with zero errors. The original request-to-response mixed p95 values were 55.84 ms, 54.59 ms, and 51.58 ms.
- A later rehearsal reports Worker-side mixed p95 values of 80 ms, 37 ms, and 37 ms. Its measurement wraps local Worker application requests and reads response bodies; it is not a hosted Worker measurement or a continuously collected metric.
- The benchmark is scoped to synthetic check-ins. It does not establish alert delivery, a production error rate, hosted performance, or a service-level objective.

B72 sets a check-in server-time target below 500 ms to be measured in a test environment. That is a performance target, not an approved alert threshold or evaluation window. Role-scoped dashboard metrics under B89–B93 are business aggregates and do not imply operational telemetry or permission to expose it.

## Candidate signal boundary

For a separately authorized local implementation, a small request observation boundary could aggregate:

1. Request outcomes by finite, allow-listed route template, HTTP method, and status class (2xx, 3xx, 4xx, 5xx), with an `other` route bucket.
2. Server duration into fixed histogram buckets by route template and status class, using a monotonic clock.
3. Uncaught errors by a small fixed category such as `internal_error`, while preserving the current generic client response.

These are proposed metric shapes only. No collector, bucket boundaries, output format, persistence, dashboard, or alert is implemented or selected here. The first implementation, if authorized, should be isolated to local execution and use synthetic fixtures. It should not add an endpoint or broaden role permissions without the required contract, permission, and acceptance links.

## Safeguards

- Do not capture request or response bodies, headers, cookies, authorization values, tokens, email addresses, DNI, member or staff identifiers, query strings, SQL text, photo metadata, free-text errors, exception messages, or stack traces.
- Restrict dimensions to method, status class, fixed error category, and allow-listed normalized route template. Never use raw paths, route parameters, unknown path values, or request IDs as metric labels.
- Avoid per-request logs by default. Any future debugging logs or correlation fields need separate redaction, access, and retention decisions before use.
- Keep any initial collector and test output local and synthetic. Do not send telemetry to a hosted service or use real member, staff, or production data under this proposal.

## Proposed local verification, if implementation is authorized

Use an isolated local Worker and synthetic fixtures. A test-only fault or delay seam must be unavailable to deployed Workers. Verify successful and expected-error aggregates, one controlled uncaught error with the unchanged generic 500 response, and histogram aggregation using implementation-selected buckets. Include synthetic sentinel values in request data and exceptions, and verify they do not appear in observations or captured output. Repeat in a fresh local runtime and retain the command, runtime version, fixture description, aggregate results, and raw synthetic report.

Such checks would demonstrate local signal plumbing only. They would not verify alert delivery, hosted behavior, Cloudflare configuration, B72 in its authorized test environment, or a service-level objective.

## Open decisions and scope

- **Alert destination:** unresolved in issue #53. Its acceptance criterion asks for synthetic error and slow-response alerts to reach an approved destination. Until the destination and authorization are supplied, that criterion is blocked; this proposal does not satisfy it.
- **Alert thresholds and evaluation windows:** undecided. B72's `<500 ms` test-environment target does not choose an alert threshold or window. No example bucket or value in this proposal is an approved threshold.
- **Telemetry retention and persistence:** undecided. B73 and its legal validation concern specified application/backup retention; they do not select retention for proposed observability records. No telemetry storage period is inferred here.
- Sampling, notification routing, operational metric visibility, and permissions are also undecided. No new business rule or permission is established by this document.
- This pass makes no runtime, dependency, CI, Cloudflare, issue-state, deployment, or real-data changes.

## References

- [Issue #53](https://github.com/kevinpariona27/gym-galeno/issues/53) — scope, open alert destination, and alert-delivery acceptance criterion.
- [Requirements](../requirements.md) — policy source; B72 performance target and B89–B93 staff dashboard metrics.
- [Permissions](../permissions.md) — unlisted actions remain denied.
- [Architecture](../architecture.md) and [delivery plan](../delivery-plan.md) — architecture and U8 evidence boundaries.
- [Synthetic check-in benchmark](../synthetic-checkin-benchmark.md) — local workload, results, and measurement limits.
