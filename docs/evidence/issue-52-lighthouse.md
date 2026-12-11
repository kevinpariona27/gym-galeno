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

## Remaining acceptance

Authenticated member workouts and one-time token recovery are same-document application states or require one-time credentials. The navigation audit above covers their sign-in and tokenless states. Those interactions need a separate audit method. Complete keyboard journeys for every screen and verification of performance fixes remain necessary. Earlier keyboard, [accessibility](../proposals/issue-52-accessibility.md) and [interaction timing](../proposals/issue-52-performance-evidence.md) results are separate runs.
