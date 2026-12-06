# Local staff identity slice

The local implementation passed integration and independent functional checks for S1–S4. Commit-integrity recheck and native review passed; the corrected work unit is committed as `1cd9be3`. This is not a production deployment or the whole U2 module.

## Intended public lifecycle

1. Apply the local identity migration to a dedicated state directory.
2. Bootstrap the first administrator through the operator CLI, never HTTP.
3. Sign in with that temporary credential and change it before privileged actions.
4. Administrator creates a staff account with name, DNI, email and one role.
5. Administrator checks the original document and supplies its observed DNI for assisted credential issuance.
6. Staff completes the single-use recovery credential to set a password, then signs in.
7. Server-side roles reject unauthorized staff creation/recovery.

The implemented HTTP subset is limited to:

| Method and path under `/api/v1` | Successful result |
| --- | --- |
| POST `/sessions/staff` | 204 with a session cookie |
| PATCH `/me/password` | 204 |
| POST `/staff` | 201 with staff identifier |
| POST `/staff/{staffId}/assisted-recovery` | 200 with target-bound credential and expiry, no-store |
| POST `/recovery/completions` | 204 |

This table describes the original staff HTTP slice, not all current [identity operations](README.md). There is no HTTP bootstrap, sole-Administrator recovery or public account signup.

## Operator foundation

Use the pinned Node.js 24.21.0 development runtime. The operator now consumes the built public `@gym/db` entry rather than importing TypeScript source. Run `npm run build` before state operations; help and invalid-argument handling do not require that built entry. The build also creates the standalone `apps/api/dist/worker.mjs` bundle; it never applies migrations or deploys. Other Node versions have not been directly tested here.

Create a dedicated empty local state directory under the project (for example `.gym-local/identity`) or a test-owned OS-temp directory. Do not reuse a production database or a private Wrangler SQLite path. Then:

```sh
npm run build
node scripts/identity-operator.mjs --help
node scripts/identity-operator.mjs migrate --state-dir .gym-local/identity
node scripts/identity-operator.mjs status --state-dir .gym-local/identity
```

`bootstrap` uses the same `--state-dir` argument and reads a UTF-8 JSON object from non-terminal stdin with `name`, `dni`, `email` and `password`. There is deliberately no real credential, default password or copy-paste secret command in this guide. Supply owner-controlled input through a protected pipe; do not put secrets in command arguments or shell history. Terminal stdin is rejected to avoid echoing credentials.

DNI is an eight-digit string, including leading zeroes. New-password bounds and PBKDF2 settings are documented technical choices in the OpenAPI policy. Knowing a DNI alone is not identity verification. No global staff/member DNI-uniqueness rule is introduced.

The operator prints aggregate status and success information only; it does not print stored personal records, password hashes or credentials. Successful bootstrap retains `created: true` and returns `staffId`, a non-secret operator reference for that newly created account. An existing administrator prevents another bootstrap. Invalid input or remote/unknown flags do not create an account.

## Recover the sole Administrator locally (B50/A47)

Use `recover-sole-admin --state-dir <existing-local-directory>` only with authorized infrastructure access, after stopping the local server and applying the current migrations. The operator first verifies the physical original DNI against the person and account. This check is required by the decision "Verificación presencial del DNI — recomendado"; the CLI can validate the recorded match and attestation, not perform the physical check or grant infrastructure access.

Send UTF-8 JSON on protected non-terminal stdin with exactly `email`, `observedDni`, `originalDocumentChecked: true`, and `temporaryPassword` (15–128 Unicode characters). Supply a new temporary secret; never use command arguments, logs or shell history for it. The CLI returns only `{"recovered":true}` and a newline. An ineligible target (missing, not the only Admin with a password, or mismatched identity) or unchanged password is refused without a write. A pending Admin without a password does not block recovery. Invalid input, including malformed UTF-8, is refused before the state directory is opened. Non-local flags and terminal stdin are not accepted.

Recovery replaces the sole Administrator's credential, requires a password change at the next login, revokes prior staff sessions and pending recovery and verification tokens, and clears the account's login lock. The batch writes a non-secret audit entry with operation, target and time. The local operator is not a staff session; its actor ID is not fabricated. No profile, email address or role changes.

## Local persistence and concurrency limits

Miniflare uses public local D1 bindings and an explicit persistence directory, not a Cloudflare database identifier. The paired Miniflare 5 beta SDK is pinned to the installed Wrangler toolchain. Its exported compatibility converter and `resourcePersistencePath` were empirically tested; legacy flat constructor options and `d1Persist` were not valid for this version.

Separate local workerd processes can conflict on the same SQLite files. The operator serializes its own invocations with a bounded, fail-closed temporary-directory lock. The standalone API server now holds this same canonical lock throughout its lifetime; a competing operator invocation fails closed after the bounded wait, before opening D1. Stop the server before operator maintenance. A stale lock after a crash requires deliberate owner intervention, not automatic deletion or retry loops by an agent.

Same-runtime API token/credential races require their own D1 atomic tests; the CLI process-lock test is not evidence for them.

## Run the loopback server

After explicit local migration/bootstrap preparation, start the built Worker with:

```sh
npm run build
npm run dev:api -- --state-dir .gym-local/identity --port 8787
```

Use `node scripts/dev-api.mjs --help` for argument details. The server requires an existing local directory and all local migration versions; it never migrates or bootstraps automatically. For an older test store, stop the server and run the `migrate` command shown above before restarting. It binds only `127.0.0.1` and announces its actual URL after readiness checks. Port `0` selects an ephemeral test port. Graceful shutdown disposes the runtime before releasing the shared lock. This is a local development entrypoint, not deployment or production-readiness approval.

## Verification and readiness

- At data/CLI integration: 20 tests, OpenAPI lint, documentation coverage, typecheck, scaffold build and local Wrangler version passed.
- Initial CLI RED was entrypoint absence, not one behavioral RED per rule; semantic DNI/password-policy RED and a real SQLite concurrency failure were observed and corrected. No historical evidence is fabricated.
- All test accounts/state are synthetic and isolated. No real administrator was created by the agent.
- Parent integration job-25 passed 28 tests, including the five-operation real-workerd lifecycle, role denials, clock boundaries, one-use recovery and standalone Worker artifact, plus typecheck, OpenAPI lint and docs coverage.
- Subsequent deterministic login/password-rotation and login/recovery-lock races were reproduced and fixed. Parent final seam job-26 passed all 34 tests, build/typecheck/API/docs and diff checking, including the standalone loopback server and shared lock.
- Clean-install job-28 passed `npm ci`, both CLI help commands before build, all 34 tests and build/typecheck/API/docs without prior generated outputs. Its first attempt omitted validator YAML from the temporary snapshot; that preparation error was corrected, not hidden.
- Independent verification met S1–S4, including missing-build/partial-migration startup, same-runtime 12-way bootstrap and real-loopback role/token/password races. The sole blocker was an unstaged tooling test; staging, hash equality and the focused independent 4/4 recheck resolved it. Native review `review-d1346cea228fea99` approved/acknowledged after one bounded streaming-UTF-8 correction and public split-byte regression. Final main checks passed all 35 tests plus build/typecheck/API/docs. Passing contract tests alone is not runtime security proof.

## Known local-only limitations

- Own-password changes do not rate-limit wrong current-password attempts; possession of a stolen session therefore permits repeated guesses. Hardening remains necessary before broader exposure.
- Login rejects whitespace-padded email with 400, while account creation trims it.
- Lock identity includes the OS temporary directory: all same-state processes must use the same `TMPDIR`. Crash leftovers require deliberate owner intervention.
- Request-body size and existing login-password length have no explicit application bounds. The server is loopback-only; this is not production traffic readiness.
- Replayed/losing consumed-token requests count toward the documented shared target-account lockout.
- Only Node 24.21.0/npm 11.19.0 were directly exercised; minimum-engine declarations are not lower-version test evidence.
- Native R2-001 suggests named lockout constants and clearer SQL formatting; it is informational later work and does not reopen the approved review.
- Legal/provider/cost readiness and explicit production authorization remain separate requirements.

See [runtime task evidence](../../odd/tasks/staff-identity-local.md) for current status and limits.
