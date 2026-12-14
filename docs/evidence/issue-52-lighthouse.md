# Issue 52 — independent local Lighthouse and keyboard evidence

Partial audit, 2026-12-10. Base: `d33afd4e817f9d8f3577424c1c849b2a2918fbc6`. Local synthetic data only. This does not close issue 52.

## Method and observations

After `npm ci --offline` and `npm run build`, `node --test tests/browser/issue-52-accessibility.test.mjs` passed (1/1). Its fixture creates a production-mode Vite build and an isolated Miniflare D1/R2 stack with synthetic accounts. At 390 × 844 it verifies the home skip link with Tab and Enter and Escape/focus return for the menu; at 1280 × 800 it checks Admin tab ArrowRight/Enter and dialog Escape/focus return. The menu and dialog were opened programmatically, so their keyboard opening was not established. It also checks selected DOM accessibility invariants on member workout, staff login, Admin summary and tabs, Reception initial and member, and Trainer home, templates and exercises. Those DOM checks are not complete keyboard journeys. Recovery and a separate Reception role are not exercised by this test.

A separate instance of the same production-mode build and synthetic fixture was audited through Chrome DevTools Lighthouse mobile navigation, on loopback. Each score below is a single observation; it is not a field measurement. No authenticated state was audited by this run.

| Route and state | Accessibility | Best Practices | SEO | Agentic Browsing |
| --- | ---: | ---: | ---: | ---: |
| `/` public | 100 | 100 | 83 | 49 |
| `/socios` sign-in | 100 | 100 | 82 | 50 |
| `/staff` sign-in | 100 | 96 | 82 | 49 |
| `/clave` without token | 100 | 100 | 82 | 50 |

No accessibility audit failed in these four runs. Staff reported a console error from a 401 on the session check. All four reported missing meta description and invalid robots.txt; the fixture's SPA fallback serves HTML for missing paths, so the latter does not establish hosted behavior. Home and staff reported CLS 0.061 and 0.065 respectively in the Agentic Browsing category. These observations do not substitute for a Performance audit. The reports also flagged absent llms.txt and ARD metadata; those are outside this accessibility and speed slice. No application changes were made solely to address unrelated SEO findings.

## Independent mobile Performance audit

Lighthouse 13.8.0 ran after the DevTools audit on a single production build with isolated synthetic D1. Navigation used mobile Lighthouse defaults and retained storage to preserve the staff sessions. Admin, Reception and Trainer logged in via the public API in separate browser contexts. Each measured page was checked for a visible route-specific marker. These are single-run lab measurements.

| Route and state | Performance | Accessibility | LCP | CLS |
| --- | ---: | ---: | ---: | ---: |
| `/` public catalog | 79 | 100 | 5.41 s | 0.062 |
| `/inicio` public catalog alias | 78 | 100 | 5.49 s | 0.062 |
| `/socios` sign-in | 100 | 100 | 0.61 s | 0.000 |
| `/staff` sign-in | 100 | 100 | 0.81 s | 0.000 |
| `/clave` without token | 100 | 100 | 0.63 s | 0.000 |
| `/resumen` Admin dashboard | 91 | 100 | 3.48 s | 0.041 |
| `/admin` Administration | 87 | 100 | 4.09 s | 0.017 |
| `/reception` Reception | 86 | 100 | 4.21 s | 0.017 |
| `/trainer` Trainer | 89 | 100 | 3.76 s | 0.035 |

The public catalog and its alias had the slowest LCP in this run. Staff post-login screens also measured above 3 s. Repeating the audit with the checked-in script reproduced the same pattern. The portal home stayed at 79 with 5.41 s LCP, its alias moved from 78 to 79 with 5.49 s LCP, and the four authenticated scores and accessibility scores stayed the same. Performance improvements remain open.

To reproduce from the checkout root, run `npm ci`, `npm run build`, and install the audit tools in an ignored location with `npm install --prefix .gym-local/lighthouse-tools --no-package-lock --ignore-scripts lighthouse@13.8.0 puppeteer-core@26.1.0`. Set `GYM_LIGHTHOUSE_ROOT` to that tools directory and `CHROME_PATH` to an installed Chrome executable, then run `node scripts/issue-52-lighthouse.mjs .gym-local/lighthouse-observations.json`. The script uses disposable build and database locations. Store only the synthetic score summary.

After the nine navigation audits, the runner uses the same isolated stack to create one synthetic member with an assigned routine, paid membership and confirmed attendance. It signs the member in through the existing form in a separate browser context. A Lighthouse timespan starts immediately before the workout button interaction and ends when the workout heading and editor control are visible; an accessibility snapshot follows in the same editor state. This is a same-document interaction, not a navigation Performance score or LCP. On a successful run, the unchanged invocation writes the separate `.gym-local/lighthouse-observations.json.member-workout.json` summary: the snapshot accessibility score and, only when Lighthouse emits numeric values, timespan CLS and/or total blocking time in milliseconds. It does not store the full reports, raw snapshot, cookies, credentials or account identifiers. On the verified local run, the open workout editor scored 100/100 in the accessibility snapshot. The workout-opening timespan reported CLS 0.202 and total blocking time 0 ms. These are single-run lab observations, not field results, an accessibility conformance audit, or a navigation Performance score. All nine original navigation rows were preserved. A failed run does not overwrite the sidecar, so check the command exit code before using its contents.

## Focused closeout checks at `956d237`

A temporary copy of the same Lighthouse runner executed only the two missing navigation states on the local synthetic stack. The API reference was anonymous; recovery used a dedicated synthetic Reception account and a one-time token in a fresh context. The check verified that the token was removed from the URL and saved only route paths and scores. These are Lighthouse mobile lab observations, not field measurements.

| Route and state | Performance | Accessibility | LCP | CLS |
| --- | ---: | ---: | ---: | ---: |
| `/api-docs`, public reference | 100 | 100 | 652 ms | 0.0010 |
| `/clave`, one-time token form | 100 | 100 | 633 ms | 0 |

Focused keyboard checks on the same revision:

- At 390 px and 1280 px, Tab reached the public API reference link with visible focus; Enter opened it. Space expanded and collapsed the response schema while focus remained on its summary.
- A temporary copy of the existing accessibility test opened the mobile menu, followed the Administration link, opened `+ Nueva cuenta`, and activated the Trainer's `Plantillas` and `Ejercicios` controls using Tab and Enter. Its assertions for Escape, focus return and screen invariants passed. Synthetic sign-in and other actions in that fixture were still scripted; this is not a claim that the entire fixture ran without a pointer or script.

## Reproducible coverage on the `956d237` application

The checked-in Lighthouse invocation now also writes `lighthouse-observations.json.public-states.json` beside the original nine-row navigation report and the workout sidecar. It records the public API reference and the one-time token form. Only pathnames and summarized measurements are emitted. Use results from a successful command, not an older sidecar. `npm run test:browser` passed 17/17 with real Tab/Enter activation of the audited controls.

| Screen or state | Lighthouse Performance / Accessibility; LCP | Keyboard evidence |
| --- | --- | --- |
| `/` catalog | 79 / 100; 5.41 s | Skip link, menu opening and Escape focus return, API-reference link. |
| `/inicio` catalog alias | 79 / 100; 5.48 s | Same Home component; direct `#gym` regression, not a second full keyboard journey. |
| `/api-docs` | 100 / 100; 645 ms | Enter opens the reference and toggles the response schema; the temporary probe also used Space at both widths. |
| `/socios` sign-in | 100 / 100; 644 ms | Sign in by keyboard in the member workout journey. |
| `/socios` authenticated workout editor | Accessibility snapshot 100; interaction CLS 0, TBT 0 ms | Start, save a set and finish by keyboard. No navigation LCP for this same-document interaction. |
| `/staff` sign-in | 100 / 100; 792 ms | Sign in by keyboard in the Reception cash journey. |
| `/clave` without token | 100 / 100; 622 ms | Missing-link state has no password form; do not conflate it with token recovery. |
| `/clave` with synthetic token | 100 / 100; 629 ms | Complete setup by keyboard, observe heading focus and use the sign-in link. |
| `/resumen` Admin summary | 89 / 100; 3.76 s | Temporary probe activated `Actualizar datos` and observed the successful Lima-time result. |
| `/admin` default section | 86 / 100; 4.21 s | Enter on the Administration link, ArrowRight/Enter between tabs, and open/close the staff dialog by keyboard. |
| `/reception` | 85 / 100; 4.36 s | Open cash, collect a payment and close cash by keyboard in the synthetic journey. |
| `/trainer` default section | 87 / 100; 4.06 s | Enter activates templates and exercises; a temporary probe also submitted `Ver panel` by keyboard and observed the panel results. |

## Local recheck on `9075745`

The same pinned local Lighthouse runner completed on the current application tree. All 11 sampled navigation states scored 100 for automated Accessibility. The authenticated workout snapshot scored 100; its interaction timespan reported CLS 0 and TBT 0 ms. These are local synthetic measurements, not field metrics or evidence of accessibility conformance.

| Screen | Performance | LCP |
| --- | ---: | ---: |
| `/` catalog | 76 | 5.561 s |
| `/inicio` catalog alias | 79 | 5.485 s |
| `/socios` sign-in | 100 | 655 ms |
| `/staff` sign-in | 100 | 792 ms |
| `/clave` without token | 100 | 606 ms |
| `/api-docs` | 100 | 646 ms |
| `/clave` with synthetic token | 100 | 635 ms |
| `/resumen` Admin summary | 89 | 3.764 s |
| `/admin` default section | 86 | 4.212 s |
| `/reception` | 84 | 4.360 s |
| `/trainer` default section | 87 | 4.062 s |

The two catalog URLs remain the slowest measured states. Do not treat small differences from the earlier run as regressions or improvements without repeated comparable measurements. No application or hosted configuration changed for this recheck.

## Remaining acceptance

Navigation evidence covers the production paths and states above, not every authenticated subview or every interaction. The additional staff dashboard actions were observed in a temporary probe and are not asserted by `npm run test:browser`. Keep the outstanding catalog LCP visible; the measurements do not establish field performance or accessibility conformance. See the [keyboard journeys](issue-52-keyboard-journeys.md), prior [accessibility](../proposals/issue-52-accessibility.md) and [interaction timing](../proposals/issue-52-performance-evidence.md) evidence for the individual checks.
