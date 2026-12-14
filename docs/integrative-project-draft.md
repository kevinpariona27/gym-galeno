# Integrative Project: Gym Management System

Academic draft — single-location gym pilot, Peru

Student: [Name] · Institution: [Institution] · Course: [Course] · Supervisor: [Name] · Date: [Date]

## Executive summary

This project brings membership, payments, entry and training workflows into one system for a single gym. An existing synthetic demo runs on Cloudflare Workers and D1, and the source repository is public on GitHub. The distinct academic topology with Pages, a bound Worker, D1 and private R2 completed a local rehearsal. Hosted sign-in CPU, a physical phone scan and production readiness remain open.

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

The academic target uses Cloudflare Pages for React/Vite, Workers for the Hono/TypeScript API, D1 for relational data and private R2 objects for files. A Pages Function forwards the original same-origin API request to the Worker. Role permissions and OpenAPI contracts precede endpoint implementation. Money is stored in integer céntimos and business dates use America/Lima.

## Verification and results

| Evidence | Observed result | What it does not establish |
| --- | --- | --- |
| Full local build and serial suite | Build passed; 98 of 98 tests passed at the benchmark baseline. | Cloud configuration or production availability. |
| Check-in benchmark | Three independent 500-member runs, 250 QR and 250 DNI flows each, five logical staff lanes, 1,500 verified check-ins and no errors. Mixed p95: 51.58–55.84 ms; throughput: 121.82–124.71 check-ins/s. | B72 server-only p95, physical-device performance or production capacity. |
| Restore drill | Five linked synthetic D1 records and one R2 PNG were restored; object bytes and ownership metadata matched. | Scheduling, encrypted backup storage, expiry or recovery from an external copy. |
| Privacy revalidation | 34 of 34 targeted synthetic tests passed, covering onboarding, medical access, entry, PWA caching and local restore. | Approved notices, automated anonymization or legal compliance. |

The benchmark timed complete local staff flows, including request/response handling: scan, synthetic photo and confirmation for QR; lookup and confirmation for DNI. Setup, token issuance and warm-up were excluded. B72 calls for server-only p95 below 500 ms in a test environment. The local elapsed times cannot be used to mark that requirement as passed.

Local Chromium verified the Admin price editor and public catalog. Monthly changed from S/70 to S/82.50 in D1. The first sale remained S/70, the next sold at S/82.50, and the initial catalog was restored. The local Pages rehearsal also verified session cookies, role and origin checks, private photo retrieval, a first QR entry and second-entry refusal, a completed workout, and balanced cash. A separate Worker-side local check-in benchmark recorded a mixed p95 of 37–80 ms over three runs of 500 synthetic check-ins each. [Rehearsal and evidence](academic-demo-rehearsal.md)

## Privacy and pilot gates

Registration records consent time and the academic identifier `registration-local-v1` for new registrations. Earlier versions remain unknown. Medical information has separate consent, local AES-GCM encryption and access restricted by role and assignment. These controls do not prove production key custody or fulfill the need to approve the notices and retention periods. Automated anonymization and production backup expiry have not been demonstrated.

1. Confirm the notices and retention rules with the gym owner and a qualified legal reviewer. Verify the approved notice against the recorded version before real use.
2. Verify production roles, secrets and private file storage. Exercise encrypted backups, external-copy restore and retention in an authorized environment.
3. Measure B72 using server-side timing in an authorized test environment and record the workload and configuration.
4. Obtain authorization for the academic deployment and submission push. Recheck free-tier usage and sign-in CPU with synthetic data. Use only synthetic data in the demonstration.

## Demonstration sequence

1. Save a Monthly price change in Administration, show the new D1 value and reload the public home. Compare a sale before and after the change.
2. Register and activate a synthetic member, sell their plan and record the payment. Upload a synthetic photo and exercise the QR workflow, including a denied second entry.
3. Assign a routine as Trainer, record a set and finish the workout as the member, then reconcile cash in Reception.
4. Restore the starting catalog and present the local load and restoration evidence. Show the separate checklist for a small reception pilot.

## Conclusion and source evidence

The local build and the protected API rehearsal demonstrate the academic walkthrough with synthetic records. Release work proceeds from free-tier verification to a small reception pilot once privacy, external backups and device readiness are approved.

- [Requirements and acceptance scenarios](requirements.md), [role permissions](permissions.md) and [delivery plan](delivery-plan.md).
- [Architecture](architecture.md) and [API contracts](api/README.md).
- [Reception pilot checklist](reception-pilot.md) and [public source repository](https://github.com/kevinpariona27/gym-galeno).
- [Benchmark method and results](synthetic-checkin-benchmark.md), [raw benchmark output](evidence/synthetic-checkin-benchmark.json), [restore drill](synthetic-restore-drill.md) and [privacy review](privacy-readiness.md).
