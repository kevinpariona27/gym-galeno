# U2 identity contract

[identity.openapi.json](identity.openapi.json) defines the proposed U2 HTTP interface before behavior implementation. It is OpenAPI 3.1 JSON with a relative `/api/v1` server, reusable schemas/responses and explicit operation-level role, ownership and requirement/acceptance metadata.

## Review path

1. Read the contract alongside the [permission matrix](../permissions.md) and [requirements v0.8](../requirements.md).
2. Review authentication, non-enumeration, profile field boundaries and medical consent/access separately.
3. Run the local validation and tests below.
4. Implement behavior only after contract review; passing schema checks is not proof of runtime security.

## Scope

The 18 operations cover member registration, administrator-created staff, member activation, member/staff login, recovery, own password changes, own-current-email verification, profiles, administrator-only DNI correction and protected medical reads/writes.

- No public member/staff signup, HTTP bootstrap or sole-administrator recovery route.
- Member login uses DNI; staff login uses email.
- Emergency contact requires name and phone; relationship is optional.
- Member medical writes are own-record only; administrator may correct them; both require separate consent and audit. Trainer read access remains assigned-member only; reception has no medical access (B55/B76/A57).
- Cookie transport and session invalidation are explicitly labeled technical design choices, not newly confirmed business policy.
- The reviewed [local staff slice](staff-local.md) implements five staff operations, local D1 constraints/session storage and operator bootstrap. The local member slice covers registration, in-person activation issuance, activation, member sign-in, member own-profile editing, and Admin/Reception profile editing. DNI correction, medical data, email delivery and sole-admin operator recovery remain future work.

## Credential lifecycle

Authorized in-person activation/recovery issuance returns a target-bound credential and expiry to the issuing staff caller. Sensitive responses require no-store handling; plaintext credentials are not logged or stored server-side. The local staff implementation returns setup/recovery credentials only to the authorized caller; no email delivery or real accounts were provisioned.

Staff creation returns `staffId`. Administrator-assisted recovery for that staff account supplies the token used to establish the first password through the existing completion flow; there is still no HTTP bootstrap/sole-admin recovery.

For local member onboarding, apply the local migrations first (see the [operator commands](staff-local.md#operator-foundation)). With an Admin or Reception session, send `POST /members` and use the returned `id` in `POST /members/{memberId}/activation`. Staff must verify the physical document before submitting `originalDocumentChecked: true`; the API records that confirmation, not a document image. Submit the DNI, code and new password to `POST /activation`, then sign in with `POST /sessions/member`. These paths are relative to `/api/v1`.

The code expires after 72 hours, is single-use, locks after five failed attempts, and is replaced on reissue. Member login locks for 15 minutes after five failures and uses an opaque, hashed-at-rest session in a separate store from staff. A member session cannot authorize staff operations. Use only synthetic data in the local development flow; it does not validate legal consent or production readiness.

A member can use the sign-in cookie on `PATCH /me/profile` to edit their own phone, email or emergency contact; omit fields to keep their values. A supplied contact requires both name and phone. The endpoint does not accept DNI or medical data. Changing the email clears its verification in the same write as the profile change. Migration `0005` adds the generation that future verification tokens must match, so changing away from and back to an address will not re-enable older tokens. This operation does not issue or send verification messages.

An Admin or Reception user can use `PATCH /members/{memberId}/profile` to edit those same fields and the member's name. The route rejects staff with a temporary password, Trainers, and member sessions. DNI correction and medical data are outside this route. Staff email edits follow the same verification invalidation rule as member own-profile edits.

Both contracted email-verification operations require an own-account session and bind to the current email. Completion only verifies that email; it does not create a session or change credentials. Its 30-minute token lifetime is a labeled technical choice. Resend setup remains a prerequisite for real delivery.

## Local commands

```sh
npm ci
npm run check:api
npm test
npm run check:docs
npm run typecheck
npm run build
```

The project-local validator is pinned to `@redocly/cli` 2.87.0. `check:api` has no download/network fallback and fails if the local CLI is absent. Optional input:

```sh
npm run check:api -- tests/fixtures/openapi/valid-3.1.json
```

Positive/negative fixture tests execute the same public command: the valid 3.1 nullable type array passes; invalid schema, invalid version and unresolved references must return nonzero with diagnostics. This is empirical coverage of these cases, not certification of every OpenAPI/JSON Schema feature.

The suite covers public local CLI/Worker lifecycle and concurrency, tooling configuration, documentation checks, and contract and validator behavior. Schema assertions alone are not runtime proof.

## Readiness and limits

- Initial contract, fixture validation, typecheck and empty-scaffold build passed on Node 24.21.0/npm 11.19.0.
- Independent verification identified B1–B3; one correction batch and a focused recheck resolved all three. Native review approved/acknowledged the candidate committed as `c040d90`.
- R3-001 staff identity provenance is resolved in requirements v0.8 (B77/A58): staff creation and first-admin bootstrap require an 8-digit Peruvian DNI, retained for authorized original-document checks. The local staff slice enforces the original-document/DNI check and completed independent/native review in `1cd9be3`.
- Build emits a local Worker bundle; no frontend or complete U2 application is delivered. Member registration/issuance passed native review; native review of member activation/sign-in was declined for that candidate. Independent checks and the full serial suite passed locally for all four member operations.
- This is loopback-only. The member own-profile route consumes member sessions; it never accepts staff sessions. Staff and member login use the same cookie name and path, so the latest sign-in replaces the browser cookie. Before external exposure, review request limits, abuse controls, multi-role browser behavior and activation response privacy.
- Resend account/domain setup and legal validation of consent/medical information remain prerequisites before production.
- Contract-only work does not require Cloudflare resources. No endpoint was deployed or exercised against real members.

See [task evidence](../../odd/tasks/identity-contracts.md) for the exact authorized scope and observed checks.
