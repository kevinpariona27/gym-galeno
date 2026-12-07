# Gym platform — specification baseline

Specifications and local software for a single-location gym in Peru, combining a pilot and an academic project. Local backend and member PWA evidence is tracked in [MEMORY.md](MEMORY.md); production delivery remains pending.

## Review path

0. Agents: read [AGENTS.md](AGENTS.md) (working rules) and [MEMORY.md](MEMORY.md) (current state).
1. Read [requirements](docs/requirements.md): confirmed business rules and acceptance scenarios.
2. Read [architecture](docs/architecture.md): proposed implementation, not an approved deployment.
3. Read [style guide](docs/style-guide.md) before changing a screen.
4. Read [permission matrix](docs/permissions.md): confirmed, proposed and unresolved action-by-role policies.
5. Read [delivery plan](docs/delivery-plan.md): implementation order, checks and unresolved decisions.
6. Read the [U2 identity contract guide](docs/api/README.md) and OpenAPI before identity behavior.

## Historical baseline: first staff slice

For current state and verification, see [MEMORY.md](MEMORY.md). This table records the initial implementation checkpoint.

| Area | Status |
| --- | --- |
| Business scope | Initial baseline captured; open questions are explicit |
| Architecture | Proposed |
| Application and infrastructure | Five local staff operations and loopback server implemented; independent/native review passed, committed as `1cd9be3`; no full application or cloud delivery |
| Tests | 35 current tests plus build/typecheck/OpenAPI/docs passed; clean install passed the 34-test pre-encoding-fix baseline; independent/native verification passed |
| Dependencies | Exact versions and lockfile; clean `npm ci` reproduced with 0 reported vulnerabilities; runtime reviewed for local use; install-script warnings remain unapproved |
| Git | Local branch `feature/staff-identity-local`, based on contract closure `a57d526`; reviewed runtime commit `1cd9be3`, with passive closure documented separately; no remote configured |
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

`build` compiles the TypeScript project references, with DB declarations prepared before the API, then bundles the local Worker into `apps/api/dist/worker.mjs`. `npm test` now builds first, and `typecheck` prepares the DB declarations it consumes. Derived outputs stay under ignored `dist` paths; these commands do not apply database migrations or deploy. The local API and member PWA can be exercised with synthetic data. No Cloudflare login is needed for these local tooling checks.

See the [local staff identity guide](docs/api/staff-local.md) for the operator workflow and the [member PWA guide](docs/api/README.md#run-the-local-web-app) for browser setup. For local evidence, use the [synthetic D1/R2 restore drill](docs/synthetic-restore-drill.md) or the [bounded check-in benchmark](docs/synthetic-checkin-benchmark.md). Neither command accepts existing state or a remote target. The [privacy readiness inventory](docs/privacy-readiness.md) records implemented local controls and open production gates.

Direct tool versions are pinned: TypeScript 7.0.2, Wrangler 4.171.0, Workers types 5.20261203.1 and Redocly CLI 2.87.0 for OpenAPI validation. Initial install, four tooling tests, documentation checks, typecheck, scaffold build and local Wrangler version all passed on Node 24.21.0/npm 11.19.0. npm lists pending install-script allowlist entries for esbuild/workerd; no blanket script approval was applied. Independent U1 verification and an isolated real `npm ci` reproduction passed. A synthetic local workerd probe also passed. Native review was approved and acknowledged for the U1 tooling candidate, committed as `01f5a67`.

`.atl`, dependency/build outputs, `.env*` (except `.env.example`) and `.dev.vars*` are ignored. Never add credentials or production data to tracked files.

## Source and precedence

The user-provided gym project document is the initial source. Subsequent explicit user decisions override it, particularly the exclusion of membership freezing. Requirements distinguish confirmed decisions, source-document scope and proposals. Open decisions must not silently become implementation requirements.

## Next step

U1 local foundation is complete: see [task tracking](odd/tasks/local-foundation.md). Tooling tests, documentation checks, typecheck, scaffold build, Wrangler version, clean installation and independent verification passed; native review was approved and acknowledged. The [U2 identity OpenAPI contract](docs/api/README.md) was reviewed in `c040d90`. Requirements v0.8 resolve staff DNI provenance (B77); the extension and [first local staff runtime](odd/tasks/staff-identity-local.md) passed independent/native review and 35 current tests, committed as `1cd9be3`. Clean installation passed 34 tests before the final CLI-only UTF-8 correction. Other U2/member/medical behavior remains future work; no full runtime completion is claimed. Installation permission alone is not permission to deploy, publish, create paid resources or modify production data.
