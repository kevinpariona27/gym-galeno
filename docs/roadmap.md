# Improvement roadmap

Proposal, 2026-12-10. A 24-week plan in twelve two-week sprints: the first quarter makes the system complete for one gym, the second makes it a platform. Nothing here is a confirmed rule. Each item becomes work only after the user decides it, and then follows the usual path: `Bxx` rule with the user's words → `Axx` scenario → permission row → OpenAPI → failing test → code → recorded evidence. An item marked **Decision** has open business questions; never pick a value for them. Durations assume one implementation session working daily and the user answering decisions within a day; they are estimates, not commitments.

## How this list was built

Gym Galeno was compared with leading gym platforms and with a classmate's project (TitanCoach). The industry sources are mostly vendor pages and review sites, so they show what the market offers, not proof of value.

| Platform | What it is known for |
| --- | --- |
| Mindbody, ABC Glofox, Zen Planner, Wodify | Memberships, billing, check-in, class booking, reports ([G2 comparison](https://www.g2.com/compare/mindbody-vs-wodify-vs-zen-planner-vs-abc-glofox)) |
| PushPress, Gymdesk | Member portal, attendance, churn alerts, access control by membership status ([Gymdesk member apps](https://gymdesk.com/blog/best-gym-member-apps)) |
| Trainerize, Virtuagym | Workouts, nutrition, weekly progress reports, branded member app ([Trainerize features](https://trainerize.com/features)) |
| Fitco (Lima) | Member app, attendance, coach check-in app, online store, automatic reports ([Capterra](https://www.capterra.es/software/182579/fitco)) |
| Smart Fit | Trainer-made routines in the app, body-composition results, plan purchase ([App Store](https://apps.apple.com/BR/app/id1308265270)) |
| TitanCoach (classmate) | Live occupancy "3 de 40", check-out, opening hours, Turnstile on sign-in, own domain |

Retention tools flag members whose attendance drops and remind them before they leave; automatic payment retries are standard where cards are charged ([Glofox retention](https://glofox.com/products/gym-retention-software), [Virtuagym dunning](https://business.virtuagym.com/automated-dunning)).

## Starting point

Four roles with server-side permissions; members with DNI sign-in and in-person activation codes; five plans, fixed and manual discounts, dated promotions, cancellation and debt; cash, Yape and Plin payments with a blind daily cash close; signed 60-second QR and DNI check-in with a rejection audit; exercise catalog, templates and assignments; member PWA with workouts, sets, history and timer; role dashboards; restore drill; check-in benchmark; public home; Administration for prices, promotions and staff. 8 OpenAPI contracts, 143 passing tests, 2 ADRs.

Excluded on purpose: freezing and refunds (B14), offline writes (B42), non-DNI documents (B29). Items that would touch them say so and need the user to reopen the rule first. Multiple branches stay out: the project is one location.

## Calendar

| Sprint | Weeks | Theme | Result to show |
| --- | --- | --- | --- |
| S1 | 1–2 | Foundations and cloud parity | The cloud demo equals local; CI blocks broken pushes; architecture documented |
| S2 | 3–4 | Front desk and access | Live occupancy, check-out, hours, member list, kiosk check-in |
| S3 | 5–6 | Retention and communication | Reminders, at-risk list, prospects, scheduled jobs |
| S4 | 7–8 | Training and member experience | Progress charts, measurements, media, challenges |
| S5 | 9–10 | Business and money | Reports, products, expenses, receipts, trainer packages |
| S6 | 11–12 | Hardening and first release | Security, end-to-end tests, legal readiness, v0.9 rehearsal |
| S7 | 13–14 | Real time and events | Live occupancy without reload; notifications through a queue |
| S8 | 15–16 | Trainers and services | Appointments, assessments, goals, nutrition guidance |
| S9 | 17–18 | Commerce and loyalty | Store, coupons, referrals, points, family and company plans |
| S10 | 19–20 | Staff operations | Shifts, time clock, checklists, incidents, purchases |
| S11 | 21–22 | Devices and integrations | Door relay, scale import, health apps, webhooks |
| S12 | 23–24 | Platform and v1.0 | Data rights, feature flags, assistant, multi-gym design, v1.0 |

Each sprint ends with a demo of its result on synthetic data, the full checks green, and a short sprint note in `MEMORY.md`.

## S1 — Foundations and cloud parity (weeks 1–2)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 1.1 | Publish the current version | Pages + Worker through the service binding in [ADR 0001](adr/0001-same-origin-pages-gateway.md) | Deploy authorization |
| 1.2 | Photos and QR in the cloud | Private R2 bucket, QR signing key and medical-data key as secrets | Authorization; R2 exists on the account |
| 1.3 | Sign-in CPU | Measure against the free-plan limit as [ADR 0002](adr/0002-measure-authentication-before-free-cloud-release.md) requires; decide the fix if it fails | Cloud measurement |
| 1.4 | Staging environment | Separate synthetic D1 and Worker for testing before the demo | Authorization; free plan |
| 1.5 | Continuous integration | GitHub Actions: typecheck, `check:docs`, `check:api`, tests and build on every push and pull request | None |
| 1.6 | Module boundaries | A check that fails when one API module imports another module's internals | Which cross-module calls are allowed |
| 1.7 | Architecture views | C4 context, container and component diagrams kept in `docs/` and checked for broken links | None |
| 1.8 | Real phone | Scan a QR with a real camera; install the PWA on Android | A phone |

## S2 — Front desk and access (weeks 3–4)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 2.1 | Live occupancy | Members inside now, for Reception, the member app and the public home | Capacity number; whether the public sees it |
| 2.2 | Check-out | Reception marks exit; entries still open at closing time close automatically | Required or optional; auto-close rule |
| 2.3 | Opening hours and holidays | Admin edits weekly hours and closed dates; check-in outside hours is refused or warned | Refuse or warn; who edits |
| 2.4 | Member list | Search by name or DNI; filters: active, expiring, in debt, no plan, deactivated; paging | Which roles see which filters |
| 2.5 | Member file | One screen with plan history, payments, entries, routine and notes | What Trainer may see |
| 2.6 | Staff notes | Short notes on a member visible to staff, with author and date | Who writes and reads; privacy |
| 2.7 | Kiosk check-in | A tablet page at the door where members show their QR without a receptionist | Whether a person still confirms (today one always does) |
| 2.8 | Guest pass | A one-time entry for a visitor brought by a member | Price, limit per member, identity check |
| 2.9 | Bot protection | Cloudflare Turnstile on member and staff sign-in, verified on the server | Whether to add it to the existing lockouts |

## S3 — Retention and communication (weeks 5–6)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 3.1 | Scheduled jobs | Cron Triggers for daily tasks: auto-close entries, find expiring plans and overdue debt | ADR on scheduling and retries |
| 3.2 | Expiring plans | List and reminder N days before a plan ends | N; channel |
| 3.3 | Debt reminders | Reminder when a balance becomes overdue | Tone; frequency |
| 3.4 | At-risk members | Flag members with no entry in X days; weekly list for Reception with follow-up status | X; who follows up |
| 3.5 | WhatsApp links | Prepared messages opened with click-to-chat; no API cost | Message texts |
| 3.6 | Email | Activation, recovery and reminders through Resend (B75) | Resend account and sender domain |
| 3.7 | Prospects | Record visitors who asked for prices, their trial visit and whether they joined | Fields; consent text |
| 3.8 | Announcements | Admin posts notices shown in the member app and public home | Who publishes; expiry |
| 3.9 | Satisfaction survey | Short monthly survey in the member app with results for Admin | Questions; anonymity |
| 3.10 | Birthdays and milestones | Greeting on birthday and at attendance milestones | Whether wanted |

## S4 — Training and member experience (weeks 7–8)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 4.1 | Progress charts | Weight per exercise over time from existing workout data | None beyond scope |
| 4.2 | Personal records | Detect and show records per exercise | Which measure counts as a record |
| 4.3 | Body measurements | Weight, waist, body fat recorded by the trainer, with history and chart | Which measures; who records; privacy |
| 4.4 | Exercise media | An image or short video per catalog exercise, stored privately in R2 | Source and rights of media |
| 4.5 | Attendance calendar | Own entries by month and current streak | None beyond scope |
| 4.6 | Trainer review | Trainer sees members who missed their routine and leaves feedback on a workout | What feedback contains |
| 4.7 | Monthly challenge | Opt-in challenge (for example 12 entries this month) with a ranking by first name | Whether public; prizes |
| 4.8 | Push notifications | PWA push for routine changes and reminders | Opt-in text |
| 4.9 | Profile self-service | Change own password, see active sessions and sign out other devices | None beyond scope |

## S5 — Business and money (weeks 9–10)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 5.1 | Owner reports | Revenue by plan and method, renewals, new members, cancellations, peak-hour heat map | Which reports the owner reads |
| 5.2 | Retention metrics | Monthly churn and renewal rate with their exact formulas shown | Formula definitions |
| 5.3 | CSV export | Export of reports and member list for Admin | Which fields may leave the system |
| 5.4 | Product sales | Water, supplements: price, stock, sale in the same cash session | Whether the gym sells products |
| 5.5 | Expenses | Rent, utilities and purchases to show a simple monthly result | Categories; who records |
| 5.6 | Trainer packages | Personal-training session packs sold and consumed per session | Prices; trainer commission |
| 5.7 | Electronic receipts | Boleta through an authorized SUNAT provider | RUC, provider, cost; legal review |
| 5.8 | Online renewal | Pay from the app through a payment provider | Provider and fees; changes cash rules |
| 5.9 | Group classes | Schedule, booking, capacity and waitlist per class | Whether the gym runs classes |
| 5.10 | Equipment log | Machines, faults and maintenance dates | Whether wanted |

## S6 — Hardening and delivery (weeks 11–12)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 6.1 | Security headers | Content-Security-Policy, HSTS and related headers on every response | None |
| 6.2 | Admin second factor | TOTP for Admin accounts | Recovery path |
| 6.3 | Audit view | Admin reads who changed prices, cancelled plans, closed cash and deactivated staff | Retention period |
| 6.4 | Rate limits | Per-IP limits on sign-in, DNI lookup and activation endpoints | Limits |
| 6.5 | End-to-end tests | Browser tests for sale, check-in, workout and cash close on phone and desktop sizes | None |
| 6.6 | Load test | Synthetic load at the B72 target in staging, with results recorded | Staging from 1.4 |
| 6.7 | Accessibility and speed | Lighthouse and keyboard audit of every screen; fix findings | None |
| 6.8 | Observability | Error and latency alerts on the Worker | Alert destination |
| 6.9 | Backups | Daily external copies with a restore test (B74) | External account |
| 6.10 | Legal readiness | Consent, retention and medical data under Ley 29733 (B44, B73) | Legal review |
| 6.11 | v0.9 rehearsal | Full demo script, presentation evidence and release notes | Date |

## S7 — Real time and events (weeks 13–14)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 7.1 | Domain events | Modules publish facts (entry confirmed, payment recorded, plan expired) instead of calling each other; transactional outbox in D1 | ADR on events and outbox |
| 7.2 | Notification queue | Cloudflare Queues deliver reminders with retries and a dead-letter list Admin can read | ADR; free-plan limits |
| 7.3 | Live occupancy | A Durable Object pushes occupancy to open screens through WebSockets | ADR comparing polling and WebSockets |
| 7.4 | Idempotency everywhere | Every write that a retry could repeat accepts an idempotency key, extending what cash payments already do | None |
| 7.5 | Usage analytics | Anonymous screen and action counts in Workers Analytics Engine | What is counted; consent |
| 7.6 | Event log for Admin | Readable timeline of events per member | Which events staff may read |

## S8 — Trainers and services (weeks 15–16)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 8.1 | Trainer agenda | Trainers publish free slots; members book personal sessions | Booking window; cancellation rule |
| 8.2 | Fitness assessment | Standard tests (push-ups, plank, flexibility) recorded at intake and every N weeks | Which tests; N |
| 8.3 | Goals | Member goal with target date, tracked against measurements | Goal types |
| 8.4 | Routine programs | Multi-week programs that switch templates automatically by week | Program length |
| 8.5 | Nutrition guidance | General meal guidance attached by a qualified professional; no medical advice | Who is qualified; legal review |
| 8.6 | Other services | Bookable services such as physiotherapy or nutrition consults, with price | Whether the gym offers them |
| 8.7 | Trainer workload | Members per trainer, sessions given, follow-ups pending | Which figures Admin sees |

## S9 — Commerce and loyalty (weeks 17–18)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 9.1 | Online store | Products and plans on the public site, paid at Reception or online | Depends on 5.4 and 5.8 |
| 9.2 | Coupons | Codes with dates, limits and plans, alongside promotions (B97) | How they combine with discounts |
| 9.3 | Referrals | A member brings a new member and both get a benefit | Benefit; abuse limits |
| 9.4 | Loyalty points | Points for attendance and renewals, exchanged for products or days | Point values; expiry |
| 9.5 | Family plan | One payer, several members, shared discount | Price rule; debt rule |
| 9.6 | Company agreements | Discounted plans for employees of partner companies | Partners; proof of employment |
| 9.7 | Locker rental | Lockers rented monthly with their own balance | Number of lockers; price |
| 9.8 | Digital consent | Members sign rules and health declaration on the phone; stored with date and version | Texts; legal review |

## S10 — Staff operations (weeks 19–20)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 10.1 | Shifts | Weekly staff schedule visible to the team | Who plans |
| 10.2 | Time clock | Staff clock in and out; hours per month | Whether used for pay |
| 10.3 | Opening and closing checklists | Daily tasks per shift with who completed them | Tasks |
| 10.4 | Incidents | Report injuries, damage or conflicts with follow-up | Categories; privacy |
| 10.5 | Commissions | Trainer and Reception commissions from sales and packages | Rates |
| 10.6 | Suppliers and purchases | Purchase orders that increase product stock and record expenses | Depends on 5.4 and 5.5 |
| 10.7 | Monthly close | Owner's month summary: income, expenses, debts, members, attendance; PDF | Contents |

## S11 — Devices and integrations (weeks 21–22)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 11.1 | Door relay | A low-cost board (for example ESP32) opens the door after a confirmed check-in, with a manual override | Hardware budget; safety review |
| 11.2 | Body scale import | Import bioimpedance results from the scale's export file | Scale model |
| 11.3 | Health apps | Optional import of steps and heart rate from Health Connect | Consent; which data |
| 11.4 | Webhooks | Signed notifications to outside systems for chosen events | Which events |
| 11.5 | Public API portal | Rendered OpenAPI documentation for the published contracts | Which contracts are public |
| 11.6 | Calendar export | Classes and appointments as an iCal feed | None beyond scope |
| 11.7 | Installable app | Store-ready Android wrapper of the PWA | Developer account cost |

## S12 — Platform and v1.0 (weeks 23–24)

| # | Item | Work | Decision or need |
| --- | --- | --- | --- |
| 12.1 | Data rights | Members request access, correction or deletion of their data (Ley 29733), tracked to completion | Legal review; deadlines |
| 12.2 | Data export | A member downloads their own history | Format |
| 12.3 | Feature flags | Turn modules on or off per gym without a deploy | ADR |
| 12.4 | Routine assistant | Suggests a routine draft from the catalog; a trainer always approves it | Provider and cost; ADR on limits |
| 12.5 | Multi-gym design | ADR and data model for serving several gyms (tenant isolation, white label); code only if approved | Changes the one-location scope |
| 12.6 | Operations manual | Guides per role, runbooks for incidents and restore | None |
| 12.7 | v1.0 release | Security review, release notes, tagged version, final presentation | Release authorization |

## Dependencies

- 2.2 needs 2.1; 2.1 and 2.3 share the hours rule.
- 3.2–3.4 need 3.1; 3.5 and 3.6 deliver what 3.2–3.4 produce.
- 4.1 and 4.2 reuse workout data and can start any time after S1.
- 5.2 needs 5.1; 5.6 and 5.4 reuse the cash session.
- 6.6 needs 1.4.
- 7.2 replaces the delivery path of 3.2–3.6; 7.3 replaces the polling of 2.1.
- 8.1 and 8.6 share booking rules with 5.9.
- 9.1 needs 5.4 and 5.8; 9.2–9.5 must state how they combine with B97 promotions and fixed discounts.
- 10.5 needs 5.6; 10.6 needs 5.4 and 5.5; 10.7 needs 5.1 and 5.5.
- 11.1 needs 2.7; 12.5 must be decided before 12.3.

If time runs short, cut from the end of each sprint, not whole sprints. Items needing paid accounts or legal review (3.6, 5.7, 5.8, 6.9, 6.10) can stay as documented designs with an ADR instead of code.

## Handing a sprint to an implementation session

Give one sprint at a time with the user's decisions quoted verbatim. Each item ends with its tests passing, `typecheck`, `check:docs` and `check:api` green, its own commit, a new ADR when it makes an architectural choice, and the item marked done here.
