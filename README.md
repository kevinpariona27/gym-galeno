# Gym platform — specification baseline

Planning baseline for a single-location gym in Peru, combining a real pilot with an academic project. No application has been implemented or deployed.

## Review path

0. Agents: read [AGENTS.md](AGENTS.md) (working rules) and [MEMORY.md](MEMORY.md) (current state).
1. Read [requirements](docs/requirements.md): confirmed business rules and acceptance scenarios.
2. Read [architecture](docs/architecture.md): proposed implementation, not an approved deployment.
3. Read [permission matrix](docs/permissions.md): confirmed, proposed and unresolved action-by-role policies.
4. Read [delivery plan](docs/delivery-plan.md): implementation order, checks and unresolved decisions.
5. Read the [U2 identity contract guide](docs/api/README.md) and OpenAPI before identity behavior.

## Status

| Area | Status |
| --- | --- |
| Business scope | Initial baseline captured; open questions are explicit |
| Architecture | Proposed |
| Application and infrastructure | No business application or cloud resources; empty TypeScript workspace scaffolds only |
| Tests | 14 tooling, contract and validator tests passed; no business runtime acceptance tests implemented |
| Dependencies | Exact versions installed with `package-lock.json`; clean `npm ci` and independent verification passed; npm reported 0 vulnerabilities |
| Git | Local branch `feature/local-foundation`; specification baseline commit `a57fe63`; no remote configured |
| Cloudflare account access | Saved session and read-only account query verified; provisioning/deployment not tested |

## Local tooling evidence

Current U1 checks use Node.js v24.21.0 and npm 11.19.0 with project-local Wrangler 4.171.0. Earlier inspection found Cloudflare `cf` v0.15.0; no Cloudflare MCP tools are accessible in the agent session. Installed tools do not establish authentication or account permissions.

No installation is necessary to read these Markdown specifications. Application setup and Cloudflare access checks belong to the implementation preparation phase.

## Local workspace checks

Use Node.js 24.21.0 (the version in `.node-version`) and npm 11.19.0, observed locally. The manifests declare compatible minimum engines. Initial setup uses `npm install`; after a lockfile is generated and committed, reproduce dependencies with `npm ci`.

```sh
npm test
npm run check:docs
npm run check:api
npm run typecheck
npm run build
npm run wrangler:version
```

`build` compiles empty TypeScript scaffolds in `apps/web`, `apps/api` and `packages/db`. It does not produce a deployable website, Worker API, database schema or migrations. React/Vite/Hono/Drizzle behavior is deferred to its own delivery. No login or cloud credentials are needed for these local tooling checks.

Direct tool versions are pinned: TypeScript 7.0.2, Wrangler 4.171.0, Workers types 5.20261203.1 and Redocly CLI 2.87.0 for OpenAPI validation. Initial install, four tooling tests, documentation checks, typecheck, scaffold build and local Wrangler version all passed on Node 24.21.0/npm 11.19.0. npm lists pending install-script allowlist entries for esbuild/workerd; no blanket script approval was applied. Independent U1 verification and an isolated real `npm ci` reproduction passed. A synthetic local workerd probe also passed. Native review was approved and acknowledged for the U1 tooling candidate, committed as `01f5a67`.

`.atl`, dependency/build outputs, `.env*` (except `.env.example`) and `.dev.vars*` are ignored. Never add credentials or production data to tracked files.

## Source and precedence

The user-provided gym project document is the initial source. Subsequent explicit user decisions override it, particularly the exclusion of membership freezing. Requirements distinguish confirmed decisions, source-document scope and proposals. Open decisions must not silently become implementation requirements.

## Next step

U1 local foundation is complete: see [task tracking](odd/tasks/local-foundation.md). Tooling tests, documentation checks, typecheck, scaffold build, Wrangler version, clean installation and independent verification passed; native review was approved and acknowledged. The [U2 identity OpenAPI contract](docs/api/README.md) is validated, independently rechecked and natively approved (`c040d90`). Identity behavior remains unimplemented. Before implementing staff credential setup, document its staff-DNI identity source (non-blocking follow-up R3-001); then implement against the reviewed contracts. Installation permission alone is not permission to deploy, publish, create paid resources or modify production data.
