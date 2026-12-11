# Issue #52 — Bounded Keyboard, Browser Accessibility, and Lighthouse Audit

**Status:** Proposal / Audit record (local synthetic verification only; no policy or visual direction changes)\
**Scope:** Existing public (`/`), member (`/socios`), and staff (`/staff`, `/resumen`, `/admin`, `/reception`, `/trainer`, `/clave`) screens against an isolated local build with Miniflare D1/R2 and synthetic accounts.

## 1. Audit Method and Coverage

- **Live browser & accessibility tree inspection:** Chrome DevTools MCP (`take_snapshot`, `evaluate_script`, `press_key`, `resize_page`) at mobile (`390x844`) and desktop (`1280x800`) viewports across all public, member, and staff routes, including dialogs, drawers (`Sheet`), tabs, disclosures (`<details>`), and form controls.
- **Lighthouse audits:** Chrome DevTools MCP `lighthouse_audit` in `navigation` mode (unauthenticated entry routes) and `snapshot` mode (authenticated/interactive states). As documented by the `lighthouse_audit` tool schema, it audits Accessibility, Best Practices, SEO, and Agentic Browsing and excludes the Lighthouse Performance category.
- **Performance / Core Web Vitals trace:** Chrome DevTools MCP `performance_start_trace` (cold reload, 1x CPU, no network throttling) and `performance_analyze_insight` on `/` for LCP, CLS, network dependency, and asset delivery diagnostics.
- **Automated regression coverage:** Added [tests/browser/issue-52-accessibility.test.mjs](../../tests/browser/issue-52-accessibility.test.mjs) covering skip links, heading hierarchy, unique landmark names, keyboard tab/dialog/sheet activation (`Tab`, `Enter`, `Escape`, `ArrowRight`), target sizes (`>= 24x24` px), rest-timer `aria-live`, and WCAG 2.5.3 Label in Name across public, member, and staff views.

### Scope Boundaries

- Tested locally only against synthetic D1/R2 state (`127.0.0.1` ephemeral ports). No remote Cloudflare demo, production data, or physical mobile screen readers (TalkBack/VoiceOver/NVDA) were run.
- Protected screens (`/socios` authenticated, `/resumen`, `/admin`, `/reception`, `/trainer`, `/clave` with recovery token) were tested using synthetic seed accounts and `lighthouse_audit` `snapshot` mode (because `navigation` mode reloads and loses authenticated/interactive state).
- Camera QR scanning hardware was not tested here; `ScanEntry` error/status region was verified in headless Chrome, and simulated camera QR scanning remains covered by [tests/browser/e2e-browser.test.mjs](../../tests/browser/e2e-browser.test.mjs).

## 2. Lighthouse and Trace Results

### Lighthouse Summary (After Fixes)

| Route / State | Mode | Device | Accessibility | Best Practices | SEO | Agentic Browsing | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/` (Public home) | navigation | mobile | 100 | 100 | 83 | 49 | Also 100 Accessibility / 100 Best Practices on desktop |
| `/socios` (Sign-in) | navigation | mobile | 100 | 100 | 82 | 50 | — |
| `/socios` (Authenticated + workout + chart) | snapshot | mobile | 100 | 100 | 60 | 33 | — |
| `/staff` (Sign-in) | navigation | mobile | 100 | 96 | 82 | 49 | Best Practices 96 due to expected initial `401` on `GET /api/v1/sessions/current` |
| `/resumen` (Admin dashboard) | snapshot | mobile | 100 | 100 | 60 | 33 | — |
| `/admin` (Planes y precios) | snapshot | mobile | 100 | 100 | 60 | 33 | — |
| `/admin` (Promociones) | snapshot | mobile | **100** | 100 | 60 | 33 | Was **99** before fix (`heading-order`) |
| `/admin` (Personal) | snapshot | mobile | 100 | 100 | 60 | 33 | — |
| `/reception` (Initial) | snapshot | mobile | 100 | 100 | 60 | 33 | — |
| `/reception` (Member + PlanAdmin + Yape) | snapshot | mobile | **100** | 100 | 60 | 33 | Previously failed `label-content-name-mismatch` (2 nodes) before fix |
| `/trainer` (Mis socios + routine + edit) | snapshot | mobile | 100 | 100 | 60 | 33 | — |
| `/trainer` (Plantillas / Ejercicios) | snapshot | mobile | 100 | 100 | 60 | 33 | — |
| `/clave#<token>` | snapshot | mobile | 100 | 100 | 60 | 33 | — |

### Core Web Vitals & Speed Trace Observations (`/`, Desktop Cold Load)

- **LCP:** `411 ms` (TTFB `2 ms`, load delay `68 ms`, load duration `4 ms`, render delay `337 ms`) — within Good threshold (`< 2.5 s`).
- **CLS:** `0.01` on desktop trace (`0.0118` cluster from webfont swap on Work Sans / Barlow Condensed and initial `max-width` animation); `0.061` on Lighthouse mobile navigation — within Good threshold (`< 0.1`).
- **Non-blocking optimization opportunities recorded (not altered in this accessibility-only batch):**
  - `ImageDelivery`: `589.3 kB` estimated savings across `squat-wide.webp` (`1563x1250` displayed at `833x521`), `deadlift.webp`, `pulldown.webp`, `ropes.webp`, and `row.webp` (`1100x825` displayed at `539x405`).
  - `Cache`: `1.4 MB` estimated repeat-visit cache savings on local static server without long-lived `Cache-Control` headers.
  - Non-accessibility Lighthouse items: missing `<meta name="description">`, SPA fallback serving HTML for `/robots.txt`, `llms.txt`, and `/.well-known/ard.json`.

## 3. Clear Accessibility Defects Found and Fixed

1. **Skipped heading level in Admin Promotions (`heading-order` Lighthouse failure, WCAG 1.3.1 / 2.4.6)**
   - **Finding:** `/admin` renders `<h1>Administración</h1>`, while `NewPromotion` and the list heading in [apps/web/src/admin-promotions.tsx](../../apps/web/src/admin-promotions.tsx) used `<h3>`, skipping `<h2>`. Lighthouse flagged `heading-order` (score 99).
   - **Fix:** Changed both headings to `<h2>` while retaining `text-2xl` styling. Re-verified Lighthouse Accessibility score = 100.

2. **Visible label vs. accessible name mismatch in Reception PlanAdmin (`label-content-name-mismatch` Lighthouse failure, WCAG 2.5.3)**
   - **Finding:** In [apps/web/src/reception-admin.tsx](../../apps/web/src/reception-admin.tsx), buttons with visible text `Ver cobros` / `Ocultar cobros` and `Cancelar plan` had `aria-label="Cobros de ..."` and `aria-label="Cancelar ..."`, omitting the visible label text.
   - **Fix:** Updated `aria-label` to `Ver cobros de ...` / `Ocultar cobros de ...` and `Cancelar plan ...`. Re-verified Lighthouse `label-content-name-mismatch` passes (0 failing nodes).

3. **Missing `<h1>` and heading hierarchy gaps on Reception, Trainer tabs, and embedded `Mi panel` (WCAG 1.3.1 / 2.4.6)**
   - **Finding:** Initial `/reception` (before member lookup/QR scan) and `/trainer` (`Plantillas` and `Ejercicios` tabs) lacked an `<h1>`, while `ReceptionCash` used `<h3>` directly under `<main>`. Conversely, expanding `Mi panel` inside `/reception` or `/trainer` mounted `<StaffDashboard>`, injecting a second `<h1>Así va el gym</h1>` inside `<details>`, whose `<summary>` also lacked padding/target height styling.
   - **Fix:**
     - Added `<h1 className="sr-only">Recepción</h1>` in [apps/web/src/reception.tsx](../../apps/web/src/reception.tsx) when neither scan nor member panel is active, and promoted `OpenCash`/`CloseCash` headings in [apps/web/src/reception-cash.tsx](../../apps/web/src/reception-cash.tsx) from `<h3>` to `<h2>`.
     - Added `<h1 className="sr-only">{views[view]}</h1>` in [apps/web/src/trainer.tsx](../../apps/web/src/trainer.tsx) for `Plantillas` and `Ejercicios`.
     - Added `embedded` mode to [apps/web/src/staff-dashboard.tsx](../../apps/web/src/staff-dashboard.tsx) (renders `<h2>` when embedded inside [apps/web/src/app-shell.tsx](../../apps/web/src/app-shell.tsx)) and gave the `Mi panel` `<summary>` `min-h-10` target sizing.

4. **Missing skip links and sticky-header focus scroll margin (WCAG 2.4.1, 2.4.11)**
   - **Finding:** Public, member, and staff pages lacked a skip-to-content link before navigation bars, and `:focus-visible` lacked `scroll-margin-top` to clear the 64 px sticky header on `/`.
   - **Fix:** Added a keyboard-visible `Saltar al contenido` link targeting `<main id="contenido-principal" tabIndex={-1}>` in [apps/web/src/home.tsx](../../apps/web/src/home.tsx), [apps/web/src/member-app.tsx](../../apps/web/src/member-app.tsx), [apps/web/src/staff-page.tsx](../../apps/web/src/staff-page.tsx), and [apps/web/src/staff-access.tsx](../../apps/web/src/staff-access.tsx), plus `:target` and `:focus-visible` `scroll-margin-top: 5rem` in [apps/web/src/theme.css](../../apps/web/src/theme.css).

5. **Duplicate button/landmark names, rest-timer live-region spam, and missing page title (WCAG 1.3.1, 2.4.2, 2.4.4, 4.1.2, 4.1.3)**
   - **Finding:**
     - On `/`, `<section id="gym">` and inner `<Carousel>` both used `aria-labelledby="gym-titulo"`, creating two nested regions with the exact same accessible name.
     - In [apps/web/src/member-app.tsx](../../apps/web/src/member-app.tsx), `document.title` remained generic (`Gym Galeno`), history `Ver detalle` buttons lacked row context, and the rest timer `<output aria-live="polite">` updated every second while active.
     - In [apps/web/src/training.tsx](../../apps/web/src/training.tsx), repeated `Agregar serie` buttons lacked exercise names and set rows lacked group context.
   - **Fix:**
     - Set `<Carousel aria-label="Fotos del gimnasio">` in [apps/web/src/home.tsx](../../apps/web/src/home.tsx).
     - Set `document.title = 'Socios | Gym Galeno'`, added contextual `aria-label` on `Ver detalle` (`Ver detalle del día ...`), switched timer `<output>` to `aria-live="off"` with a separate `role="status"` start/finish/reset announcement in [apps/web/src/member-app.tsx](../../apps/web/src/member-app.tsx).
     - Added `aria-label="Agregar serie a ..."` and `role="group" aria-label="Serie N de ..."` in [apps/web/src/training.tsx](../../apps/web/src/training.tsx).

6. **Active tab hover contrast and decorative icon semantics (WCAG 1.4.3, 1.1.1, 2.4.7)**
   - **Finding:** Active `<Tabs.Trigger>` in [apps/web/src/admin.tsx](../../apps/web/src/admin.tsx) used `Button variant="ghost"` (`hover:bg-accent`) without preserving `bg-primary` on active hover; decorative icons in `MenuIcon`, `Carousel`, `Checkbox`, `RadioGroup`, `Dialog`, and `Sheet` lacked `aria-hidden="true"`, and `Dialog`/`Sheet` close buttons lacked explicit `focus-visible:outline-*` classes matching `Button`.
   - **Fix:** Preserved `data-[state=active]:hover:bg-primary/85 data-[state=active]:hover:text-primary-foreground` in [apps/web/src/admin.tsx](../../apps/web/src/admin.tsx), added `aria-hidden="true"` to decorative icons, and added `focus-visible` outline utilities to close buttons in [apps/web/src/components/ui/dialog.tsx](../../apps/web/src/components/ui/dialog.tsx) and [apps/web/src/components/ui/sheet.tsx](../../apps/web/src/components/ui/sheet.tsx).
