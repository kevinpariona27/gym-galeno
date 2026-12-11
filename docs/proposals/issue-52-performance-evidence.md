# Issue 52 — local interaction timing evidence

Status: partial local evidence, 2026-12-10. This is a synthetic experiment, not a performance target or a claim about the deployed system. The issue remains open.

## Reproduce

From the repository root, with Node and Chrome available:

```sh
npm ci
npm run build
node --test scripts/issue-52-performance.mjs
```

The script copies the synthetic seeding sequence from the existing accessibility browser test and uses its Miniflare stack and CDP Chrome fixture. It builds the web app into a temporary directory, creates isolated D1/R2 data, and disposes of the stack and browser. The fixture uses headless Chrome at 1280 × 800, device scale 1, with no configured CPU or network throttling. Five sequential samples share the same browser and stack; they are not independent cold starts. No hosted service or real user data is involved.

A Node monotonic clock starts immediately before the CDP form action, including field population and submission, and ends when the fixture's 40 ms polling observes the specified DOM condition. It includes CDP round trips, scheduling and polling delay; it is not server-only time or a paint measurement. The reception action begins after its DNI field appears. Form filling is included. The clock does not measure navigation to the sign-in form or the preceding setup.

## Observed samples (milliseconds)

| Interaction and observed readiness condition | Five samples | Median |
| --- | --- | ---: |
| Member sign-in → routine screen output exists | 93.9, 49.7, 50.2, 52.2, 50.3 | 50.3 |
| Admin sign-in → summary's Administration link exists | 93.4, 55.9, 54.7, 52.0, 54.6 | 54.7 |
| Trainer sign-in → assigned Lucía button exists | 394.7, 381.2, 401.0, 396.0, 415.9 | 396.0 |
| Reception, after DNI field appears: lookup → Lucía text exists | 56.0, 56.3, 53.2, 46.0, 57.3 | 56.0 |

The reception view was accessed as Admin, who can use it; a separate Reception account was not measured. The admin link and member output are observable DOM proxies, not proof that every screen request, image, or paint has completed. Trainer and reception use different conditions and must not be compared as equivalent workloads. A prior successful run also produced five samples per interaction, but only the final script run is tabulated above. A history search attempt without dates did not produce results and is excluded, rather than counted as a successful timing.

## Limits and omissions

Only the reception lookup measures an action after readiness; post-readiness member, trainer and admin interactions and a Reception-role sign-in remain follow-up work. Recovery is omitted: the existing seed completes its token, and a repeatable non-consuming recovery interaction was not established. There are no latency thresholds, distribution estimates or production capacity conclusions from five samples on one machine. Machine load, warm caches, browser scheduling and the polling interval affect the result.

These are interaction-to-DOM-observation times, not Lighthouse navigation scores or Core Web Vitals. No Lighthouse Performance audit was run in this experiment. The earlier [accessibility audit](issue-52-accessibility.md) documents its separate Lighthouse categories and a public-page trace; those values must not be combined with these interaction samples.
