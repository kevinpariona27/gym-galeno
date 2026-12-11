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

## Remaining acceptance

The available DevTools Lighthouse tool explicitly excludes Performance, and no Lighthouse CLI was installed or present in the offline npm cache. Actual Lighthouse Performance scores were not captured. Authenticated route-state Lighthouse audits, complete keyboard journeys for every screen including recovery and Reception role, and verification of any actionable findings remain necessary. The earlier [audit](../proposals/issue-52-accessibility.md) and [interaction timings](../proposals/issue-52-performance-evidence.md) are separate historical runs, not results from this run. The keyboard test and Lighthouse fixture each independently build the same source with the same production build function; they did not share one physical build output. A future audit should reuse one output for all measurements and retain reports alongside its evidence.
