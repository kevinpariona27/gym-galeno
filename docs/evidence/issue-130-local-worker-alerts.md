# Local synthetic Worker error and latency alerts — issue 130

## Reproduce

From the repository root, use the locked dependencies and build the API first as described in `README.md` (`npm ci`, then `npm run build`). The parent reported that `npm ci && npm run build` exited 0 before this verification. The focused test imports the actual built `apps/api/dist/worker.mjs`; it does not build or install anything.

```sh
node --test tests/local-worker-alerts.test.mjs
npm run check:docs
```

The first command exercises the Worker directly in-process, following the built-bundle interface in `tests/worker-bundle.test.mjs`. It needs no listening socket, real data, credentials, external service or persistent store. The second is the repository's documented structural documentation check. Its fixed input list does not include this evidence file; this file has no relative Markdown links, and its only business-rule reference, B72, is defined in `docs/requirements.md`.

## Fixture and expected observations

`tests/fixtures/local-worker-alerts.mjs` is a test-only observer around the built Worker's `fetch` method. Its in-memory array is the local receiver. The observer reads the response status and an injected monotonic fixture clock; it does not inspect or record the request, response body or exception. It emits only a fixed `{"type":"error"}` or `{"type":"latency"}` object to the receiver and as a JSON console line, and returns the Worker's response unchanged.

- **Error:** a `POST` to the existing staff assisted-recovery route supplies a synthetic target identifier and valid synthetic request body. A synthetic D1 result first authenticates an Admin; the real route then parses the body and reaches a second D1 `prepare` boundary, which throws a sentinel exception. The existing Worker error handler catches that uncaught route exception. The test verifies both query boundaries, one injected fault, and an actual HTTP 500 with the exact body `{"code":"internal_error","message":"Request failed."}`. Exactly one error notification and one corresponding safe console line are observed.
- **Above threshold:** a separate `GET /api/v1/plans` uses three synthetic catalog-price rows. Its D1 response advances the fixture clock from 1000 to 1101 ms before the real Worker returns its successful five-plan catalog. The **100 ms threshold is fixture-only**: 101 ms produces exactly one latency notification and one corresponding safe console line.
- **Below and at threshold:** fresh successful catalog requests advance the fixture clock by 99 and 100 ms respectively. Each produces no notifications and no captured console output. The comparison is strictly greater than the fixture threshold.
- **Output safety:** the error request contains synthetic identifier, raw path, query, body, header and cookie sentinels; the thrown exception has its own sentinel. The successful request also carries synthetic query and header values. The tests compare complete receiver entries and captured console calls to the fixed outputs and verify that the sentinel values and raw paths are absent. They capture `log`, `info`, `warn`, `error` and `debug` calls while the Worker and observer run.

The clock advances synchronously at the synthetic database boundary; no native sleep, real elapsed-time measurement or performance-dependent assertion is used. The error is a real exception inside the built handler, not a fabricated 500 response. The observer classifies an actual HTTP 500 as an error; it is not instrumentation for exceptions that escape the Worker or for arbitrary failure modes.

## Observed test-first evidence

After the behavior tests and a pass-through Worker fixture were written, but before the receiver/observer was implemented, `node --test tests/local-worker-alerts.test.mjs` exited **1**. The initial error fixture threw at the authentication boundary of a plan-price `PATCH`. The actual Worker 500 and successful catalog assertions had passed, but the error and latency cases each received `[]` instead of their expected single notification:

```text
ℹ tests 3
ℹ suites 0
ℹ pass 1
ℹ fail 2
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

After adding the in-memory observer, the same focused command passed. The error case was then strengthened to inject the fault inside the assisted-recovery route after authentication and body parsing; the final focused run exited **0** with this observed output (durations vary between runs):

```text
✔ a real Worker error response produces exactly one safe local error notification (126.927ms)
✔ a separate successful Worker request above the fixture-only threshold produces one safe latency notification (5.0322ms)
✔ separate successful Worker requests below and at the threshold produce no notifications or output (2.89ms)
ℹ tests 3
ℹ suites 0
ℹ pass 3
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 584.01
```

The documented `npm run check:docs` exited **0** and reported:

```text
Definitions: B: 114, P: 11, A: 103; delivery coverage: 103; local links: 83
```

The full local regression command, `node --test --test-concurrency=1 tests/*.test.mjs`, also exited **0**: 166 passed, 0 failed, 0 skipped, including the three local alert tests.

## Limits

This is a deterministic local simulation of the observation and receiving boundary, not a measurement of real Worker latency, a B72 alarm, a production SLO, hosted alert configuration or external delivery. It creates no route, deployed fault/delay switch, production instrumentation, cloud configuration or persistent telemetry. It does not verify a provider, staging environment, real data, alert windows or operational notification procedures; those remain outside this test.
