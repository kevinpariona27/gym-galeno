# Cloudflare demo

## Deployed demo (2026-12-08)

The user authorized this free-plan demo with "Sí, publicala". It runs at <https://gym-galeno-demo.kevin-pariona-27.workers.dev>, built from `0f2c1e7`, with Worker and D1 database `gym-galeno-demo` and synthetic people only. No existing resource was changed. Later deployments need their own authorization.

| Check | Observed result |
| --- | --- |
| Migrations | 19 applied |
| Pages and API routing | Five pages returned HTML; plans returned JSON; an unknown API path returned 404; the staff list without a session returned 401 |
| Main flow | Staff access, registration, sales, cash/Yape/Plin payments, DNI entry, routine, workout and cash close completed |
| Staff sign-in | 70 of 70 succeeded |
| Sign-in CPU | Median 16 ms, maximum 21 ms in 22 captured requests |

Sign-in exceeds the Free plan's 10 ms per request. It worked here, but Cloudflare may stop a Worker that exceeds the limit consistently. This is not evidence for daily use or for B72. There is no R2 binding, QR signing key or medical key, so QR entry, photos and medical data do not work in the demo.

## Preflight

This configuration is for a synthetic, single-origin demonstration, not the production architecture. It serves the web app as Worker assets, routes `/api/*` to the API, and uses a dedicated D1 binding. There is no R2 binding. QR entry with a stored photo is outside the demo; DNI entry still requires an end-to-end smoke test. No existing Cloudflare resources or real member data are needed.

## Local preflight

```sh
npm run build
npm --prefix apps/web run build
npx wrangler deploy --config wrangler.demo.jsonc --dry-run --outdir <scratch-output-directory>
npx wrangler d1 migrations apply gym-integrative-demo --config wrangler.demo.jsonc --local --persist-to <empty-scratch-directory>
npx wrangler dev --config wrangler.demo.jsonc --local --persist-to <same-scratch-directory>
```

The checked-in-style preflight config deliberately uses an all-zero D1 identifier and disables both remote access routes. Do not use it as-is for deployment. Do not enter passwords or keys in config, SQL history, browser URLs, or shell command arguments.

Observed locally: all 17 migrations applied to a fresh D1 store; `/` and `/staff` served the same SPA, and an unknown `/api/v1/*` path returned a non-HTML 404. The independent review checked the configuration and instructions without rerunning the smoke. Medical and QR features are out of scope for this demo; no medical or QR signing keys are configured. This demo does not deliver the full B78 topology.

## Remote gate

Before creating a database or deploying, confirm that Workers and D1 are on the Free plan for the approved account, and use distinct names verified unused in that account. Use a deployment-only copy of the config with the new database identifier and enable the demo `workers.dev` route only in that copy; keep preview URLs disabled. Verify routing and migrations locally first. Apply migrations only to the newly created demo database. Use an approved bootstrap method with synthetic identities and protected credentials before any functional smoke testing. Sign in repeatedly and check the Worker for exceeded-CPU errors: password hashing may exceed the Free plan's 10 ms per request, which local runs do not enforce. Confirm frontend and API routing, that authentication protects staff records, and that only synthetic data is present. This preflight is not B72 evidence and does not authorize R2, billing changes, production resources or real data.
