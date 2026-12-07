# Integrative Project: Gym Management System

Academic draft — single-location gym pilot, Peru

Student: [Name] · Institution: [Institution] · Course: [Course] · Supervisor: [Name] · Date: [Date]

## Executive summary

This project brings membership, payments, entry and training workflows into one system for a single gym. The local implementation is verified with synthetic data. The proposed Cloudflare deployment and GitHub publication have not occurred. The evidence supports a local demonstration, not a production launch or a legal compliance claim.

## Problem and objectives

Reception needs to determine whether a member can enter, register payments and close cash without seeing the expected total beforehand. Trainers need to assign routines and review workouts within their access scope. Members need to view their routines and record training without exposing personal information through shared devices or browser caches.

The objective is to join these workflows while enforcing role-specific permissions and producing auditable records. The pilot covers one location. Membership freezing is out of scope. The project has not measured changes in staff productivity or member satisfaction.

## Implemented scope

| Area | Local behavior |
| --- | --- |
| Identity and membership | Staff and member sessions, member onboarding, profile access and membership rules. |
| Payments and cash | Payment recording and reversal, cash sessions and blind closing. |
| Entry | QR or DNI-assisted lookup, private photo access during an authorized check and staff confirmation before attendance is recorded. |
| Training | Exercise catalog, routine assignment, workout sessions and history. |
| Member PWA | Installable member interface; static assets can be cached. Private responses and offline writes are not queued by the service worker. |
| Staff dashboard | Distinct Admin, Reception and Trainer views. Admin finance is withheld while a cash session is open; Trainer visibility is limited to currently assigned members. |

## Architecture and development method

The proposed target uses Cloudflare Pages for React/Vite, Workers for the Hono/TypeScript API, D1 for relational data and private R2 objects for files. Local tests exercise D1 and R2 through Miniflare. Role permissions and OpenAPI contracts precede endpoint implementation; acceptance scenarios trace behavior to the requirements. Money is stored in integer céntimos and business dates use America/Lima.

## Verification and results

| Evidence | Observed result | What it does not establish |
| --- | --- | --- |
| Full local build and serial suite | Build passed; 98 of 98 tests passed at the benchmark baseline. | Cloud configuration or production availability. |
| Check-in benchmark | Three independent 500-member runs, 250 QR and 250 DNI flows each, five logical staff lanes, 1,500 verified check-ins and no errors. Mixed p95: 51.58–55.84 ms; throughput: 121.82–124.71 check-ins/s. | B72 server-only p95, physical-device performance or production capacity. |
| Restore drill | Five linked synthetic D1 records and one R2 PNG were restored; object bytes and ownership metadata matched. | Scheduling, encrypted backup storage, expiry or recovery from an external copy. |
| Privacy revalidation | 34 of 34 targeted synthetic tests passed, covering onboarding, medical access, entry, PWA caching and local restore. | Approved notices, automated anonymization or legal compliance. |

The benchmark timed complete local staff flows, including request/response handling: scan, synthetic photo and confirmation for QR; lookup and confirmation for DNI. Setup, token issuance and warm-up were excluded. B72 calls for server-only p95 below 500 ms in a test environment. The local elapsed times cannot be used to mark that requirement as passed.

## Privacy and pilot gates

Registration requires consent and records a timestamp, but it does not capture the policy version. Medical information has separate consent, local AES-GCM encryption and access restricted by role and assignment. These controls do not prove production key custody or fulfill the need to approve the notices and retention periods. Automated anonymization and production backup expiry have not been demonstrated.

1. Confirm the notices and retention rules with the gym owner and a qualified legal reviewer. Implement and verify registration policy-version capture.
2. Verify production roles, secrets and private file storage. Exercise encrypted backups, external-copy restore and retention in an authorized environment.
3. Measure B72 using server-side timing in an authorized test environment and record the workload and configuration.
4. Obtain separate authorization for GitHub publication and Cloudflare deployment before either action. Use only synthetic data in the demonstration.

## Demonstration sequence

1. Register a synthetic member, activate the account and record a membership payment.
2. Confirm a QR or DNI-assisted entry as Reception. Show that lookup alone does not create attendance.
3. Assign a routine as Trainer and complete a workout as the member. Compare the three staff dashboard views.
4. Present the local load and restore evidence, then explain which production checks remain open.

## Conclusion and source evidence

The local build demonstrates the core workflows and gives the project reproducible verification evidence. The next milestone is an authorized pilot with approved privacy rules, verified operational controls and server-side performance evidence—not a production claim based on local results.

- [Requirements and acceptance scenarios](requirements.md), [role permissions](permissions.md) and [delivery plan](delivery-plan.md).
- [Architecture](architecture.md) and [API contracts](api/README.md).
- [Benchmark method and results](synthetic-checkin-benchmark.md), [raw benchmark output](evidence/synthetic-checkin-benchmark.json), [restore drill](synthetic-restore-drill.md) and [privacy review](privacy-readiness.md).
