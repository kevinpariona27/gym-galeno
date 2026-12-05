# Gym platform — specification baseline

Planning baseline for a single-location gym in Peru, combining a real pilot with an academic project. No application has been implemented or deployed.

## Review path

0. Agents: read [AGENTS.md](AGENTS.md) (working rules) and [MEMORY.md](MEMORY.md) (current state).
1. Read [requirements](docs/requirements.md): confirmed business rules and acceptance scenarios.
2. Read [architecture](docs/architecture.md): proposed implementation, not an approved deployment.
3. Read [permission matrix](docs/permissions.md): confirmed, proposed and unresolved action-by-role policies.
4. Read [delivery plan](docs/delivery-plan.md): implementation order, checks and unresolved decisions.

## Status

| Area | Status |
| --- | --- |
| Business scope | Initial baseline captured; open questions are explicit |
| Architecture | Proposed |
| Application, tests and infrastructure | Not created |
| Dependencies | Not installed |
| Git | No repository existed at the last inspection; no commits created |
| Cloudflare account access | Not verified |

## Local tooling evidence

Observed on 2026-12-04: Node.js v24.21.0 and npm 11.19.0. Earlier inspection found Cloudflare `cf` v0.15.0, no global or local Wrangler installation, and no accessible Cloudflare MCP tools in the agent session. Installed tools do not establish authentication or account permissions.

No installation is necessary to read these Markdown specifications. Application setup and Cloudflare access checks belong to the implementation preparation phase.

## Source and precedence

The user-provided gym project document is the initial source. Subsequent explicit user decisions override it, particularly the exclusion of membership freezing. Requirements distinguish confirmed decisions, source-document scope and proposals. Open decisions must not silently become implementation requirements.

## Next step

Review the open decisions in the delivery plan, then authorize the first implementation unit. Installation permission alone is not permission to deploy, publish, create paid resources or modify production data.
