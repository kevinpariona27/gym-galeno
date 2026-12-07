# Privacy readiness: local evidence and production gates

**Production privacy sign-off is pending.** Local evidence supports parts of registration, medical privacy, photo access and browser caching. Registration policy-version capture is missing; retention, anonymization and production backup controls have not been demonstrated. This inventory is not legal advice or a compliance verdict. Evidence uses synthetic data only.

## Data and access inventory

| Data | Local purpose and access | Evidence or limitation |
| --- | --- | --- |
| Member identity and contact | Registration and account recovery use DNI, name, phone and emergency contact; email, photo and birth date are optional. Member and staff access follows action-specific grants, not general profile access. | [Requirements](requirements.md) B23–B29, B35; [permissions](permissions.md); [identity contract](api/identity.openapi.json). This does not approve collecting additional fields or retaining copies of identity documents. |
| Credentials and sessions | The local account flow uses password hashes and scoped sessions. Real credentials and signing/encryption keys do not belong in this report or the repository. | [Local identity guide](api/staff-local.md) and [data store](../packages/db/src/index.ts). Production key custody, rotation and access procedures are not verified. |
| Medical information | Own member and Admin can write with separate consent; own member, Admin and currently assigned Trainer can read. Reception is denied, and Trainer cannot write. | [Medical handler](../apps/api/src/member-medical.ts), [medical migration](../packages/db/migrations/0010_member_medical.sql), [permission matrix](permissions.md) and [synthetic tests](../tests/member-profile.test.mjs). |
| Photos and entry activity | A private photo retrieval belongs to a pending check and its initiating staff actor. Object ownership and type are checked. Attendance and rejection audit are separate. | [Entry contract](api/entry-attendance.openapi.yaml), [preflight handler](../apps/api/src/entry-preflight.ts) and [synthetic tests](../tests/entry-attendance.test.mjs). No live R2 bucket policy or staff photo-provisioning procedure was verified. |
| Training, finance and audits | Training history has ownership/current assignment checks. Finance and audit access are role-scoped. Dashboard results are aggregates and do not grant access to the underlying member records. | [Workout contract](api/workout-sessions.openapi.yaml), [payments contract](api/payments-cash.openapi.yaml) and [dashboard contract](api/staff-dashboards.openapi.yaml). Retention and export permissions still need an approved operating policy. |

## Controls and gaps

| Control | Evidence available | What remains open |
| --- | --- | --- |
| Registration consent (B44, B73, A40) | The API requires `registrationConsent: true` and writes `registration_consent_at`. See [onboarding](../apps/api/src/member-onboarding.ts) and [migration 0004](../packages/db/migrations/0004_member_onboarding.sql). | **Implementation gap:** the observed registration schema does not store a consent policy version. The API boolean is not evidence of approved registration wording or a verified checkbox UI. Define the approved notice/version and capture version plus time before production. |
| Medical consent and encryption (B55, B73, B76, A57) | Separate explicit consent is required; the medical record stores the local policy identifier `medical-local-v1` and consent timestamp. Content uses AES-GCM and the route fails closed for a missing or invalid key. Writes have actor attribution. | The local identifier is not an approved notice. Verify production secret custody and rotation; field encryption here does not establish encryption of every store, export or backup. |
| Offline processing (B42, B71, A55) | [Service-worker tests](../tests/workout-pwa.test.mjs) exercise the static allowlist and API bypass. [U7 Chromium evidence](../odd/tasks/workouts-member-pwa-local.md) shows offline reload without private response caching or queued writes. | Recheck after deployment with the actual origin, cache configuration and supported browsers. No assertion about production telemetry or logs follows from the local browser results. |
| Retention and anonymization (B73, A56) | B73 records recommended periods of two years of inactivity for member-data anonymization, five years for finance/audits and 30 days for backups, subject to legal confirmation. | **Not implemented or tested:** no demonstrated scheduled anonymization, retention enforcement or deletion process. Confirm what counts as inactivity, affected records/photos and linkage to preserved financial records before designing or running a job. |
| Backup storage and restoration (B43, B74, A39, A56) | The [synthetic restore drill](synthetic-restore-drill.md) restored isolated local D1/R2 fixture data and verified rows, relationships and object bytes/metadata. | No demonstrated encrypted backup storage, separate external copy, daily schedule, 30-day expiry or restore from that external copy. Key custody and handling of restored data must be defined and exercised. |

## Local revalidation

The targeted serial run passed **34/34 tests** with synthetic state: member onboarding, member profile/medical access, entry attendance, PWA caching and the local restore drill. Schema and handler inspection identified the registration-version and retention gaps; these tests do not resolve those gaps or replace legal approval.

## Handoff for production review

Suggested owners are roles for review, not assigned people. A checked item requires dated evidence and a recorded owner decision.

- [ ] **Gym owner and qualified legal reviewer:** confirm applicable duties, purposes and notices, separate medical consent, official policy versions and retention/anonymization periods. Record approval; do not treat B73 recommendations as a legal decision (B44/B73, A40).
- [ ] **Application maintainer:** implement and verify versioned registration consent, check the actual consent UX and confirm the role-specific medical, photo and audit controls with synthetic cases. Keep denials and diagnostic output free of unnecessary personal data (A40/A57).
- [ ] **Gym owner and application maintainer:** agree how to handle requests about personal data and account access, who approves changes, and how decisions are recorded. Define and test anonymization/deletion on synthetic inactive members while preserving only the approved financial/audit records (A56).
- [ ] **Operations owner:** before release, verify environment roles and secrets, private object storage, protected backups and external-copy retention/restore. Include an isolated expiry and restoration drill; do not use the local fixture as production evidence (A39/A56).

See the [requirements](requirements.md) and [delivery plan](delivery-plan.md). No personal records, keys, legal text, change to business policy or approval to publish or deploy is included.
