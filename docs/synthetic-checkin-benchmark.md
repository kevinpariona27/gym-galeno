# Local synthetic check-in benchmark

The original local benchmark completed **1,500 successful check-ins** with a mixed request-to-response p95 of **51.58–55.84 ms**. A later local run added separate timing inside the Worker. Cloudflare performance and physical-device behavior remain to be verified.

## Reproduce

Run from the repository root with the locked dependencies installed. Do not run other builds or suites during the measurement.

```sh
node scripts/synthetic-checkin-benchmark.mjs
node scripts/synthetic-checkin-benchmark.mjs --smoke
```

The default command runs three independent populated synthetic Miniflare D1/R2 runtimes. `--smoke` runs one 10-member case for correctness, not performance. The command accepts no target URL, state path, credentials or workload override. Its stdout is one JSON report; a failed check exits nonzero. See the [raw report](evidence/synthetic-checkin-benchmark.json).

## Worker-side timing in the local rehearsal

On 2026-12-09, three fresh runtimes each ran 500 synthetic check-ins across five logical desks. The mixed Worker-side p95 was **80, 37 and 37 ms**, with zero errors. QR p95 was 84, 40 and 39 ms. DNI p95 was 62, 32 and 32 ms. [Raw Worker-side report](evidence/synthetic-checkin-server-timing.json)

After each warm-up and measured confirmation, the same Reception session records a DNI exit and requires an empty HTTP 204 before continuing. This releases the place without deleting attendance or bypassing capacity. Exit time is outside the check-in samples and check-in status counts, but inside measured wall-clock throughput. Historical runs without exits are not directly comparable for throughput.

The benchmark wrapper measures elapsed time from entry into the local Worker application through reading its response body. For each check-in, it sums the lookup or scan, optional photo and confirmation timings. The measurement excludes HTTP transit, browser work, operator time, token issuance and warm-up. The timing header exists only inside the local benchmark. For hosted verification, use provider request timing over the same phases. Hosted Worker clocks follow different timing rules. [Workers timing documentation](https://developers.cloudflare.com/workers/runtime-apis/performance/)

## Original request-to-response results

Each run: 500 members, exactly 250 QR and 250 DNI flows, peak five logical desk flows; all 500 attendance records verified against distinct expected members, methods and staff sessions. Each run returned 250 QR scans, 250 photo reads and 250 DNI lookups with HTTP 200, plus 500 confirmations with HTTP 201.

| Run | Mixed p50 (ms) | Mixed p95 (ms) | Mixed p99 (ms) | Max (ms) | QR p95 (ms) | DNI p95 (ms) | Successful check-ins/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 42.99 | 55.84 | 60.69 | 66.58 | 58.57 | 40.95 | 121.83 |
| 2 | 43.95 | 54.59 | 63.32 | 70.86 | 61.21 | 41.27 | 121.82 |
| 3 | 43.79 | 51.58 | 57.38 | 62.65 | 54.97 | 37.78 | 124.71 |

## Measurement boundary

- Node.js v24.21.0, Windows x64 (10.0.26200, 16 logical CPUs), local Miniflare 5.20261201.0-beta, Worker compatibility date 2026-12-04. The business clock is fixed to synthetic Lima dates; the latency clock is Node's monotonic `performance.now()`.
- Five closed-loop lanes use distinct synthetic staff sessions. Each lane waits for its current check-in to finish before taking another. This is **five concurrent logical desks**, not five physical devices. Each runtime performs 20 warm-up flows on the preceding synthetic date, excluded from timing. Member QR tokens are issued before measured work.
- A QR sample covers scan, tiny synthetic R2 photo retrieval and confirmation; DNI covers lookup and confirmation. Both include local dispatch, response body reads, application processing and simulator scheduling. No scanner, human waiting, WAN latency, real photo sizes or network retries are simulated.
- Per-run percentiles use nearest rank. Throughput divides 500 confirmed check-ins by elapsed wall time across the five measured lanes (about 4.01–4.10 seconds), excluding fixture setup, warm-up and QR issuance. The raw report retains all per-flow/method percentiles and status counts.

The Worker-side result is local evidence toward B72. Confirm the server-only p95 target below 500 ms in the authorized release test environment with representative photos and hardware before the pilot.

See the [delivery plan](delivery-plan.md) and [verification record](../odd/tasks/synthetic-checkin-benchmark.md).
