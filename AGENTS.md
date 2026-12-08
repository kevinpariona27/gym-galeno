# AGENTS.md — working rules for AI agents

This repository is a spec-driven development (SDD) baseline for a single-location gym in Peru (real pilot + academic project). The application runs locally, and a [synthetic demo](docs/cloudflare-demo.md) is deployed on Cloudflare; there is no production deployment. Read [MEMORY.md](MEMORY.md) first for current state, then the docs in the order listed in [README.md](README.md).

## Source of truth and precedence

1. Explicit user decisions in chat (latest wins).
2. [docs/requirements.md](docs/requirements.md) — confirmed rules `Bxx`, proposals `Pxx`, acceptance scenarios `Axx`.
3. [docs/permissions.md](docs/permissions.md) — action-by-role matrix (`C`, `N`, `P`, `P: deny`, `?`).
4. [docs/architecture.md](docs/architecture.md) and [docs/delivery-plan.md](docs/delivery-plan.md) — proposals and backlog.
5. The original source document (`Proyecto_Integrador_Sistema_Gym_Cloudflare (1).docx`, not stored here). Superseded where 1–4 disagree (e.g. freezing is excluded by B14).

## Non-negotiable rules

- **No silent defaults.** An open decision stays open until the user decides it. Never turn an example value (15% cap, two-year retention, 24-hour daily plan) into a requirement.
- **Quote evidence verbatim.** Every new or revised `Bxx` row cites the user's exact words in the evidence column, in the user's language.
- **Unresolved permissions are denials.** `?` and `P` cells are not implementation authority.
- **OpenAPI before behavior (B38).** No endpoint is implemented before its contract, permission cell and acceptance links exist.
- **Artifacts in English.** Specs, code, comments and commit messages default to English; user quotes stay verbatim. The root `README.md` is in neutral Spanish because the professor reads it. UI copy is in neutral Spanish for Peru (B95), addressing people as "tú".
- **No deploys, pushes, PRs, paid resources or production data changes** without explicit user authorization for that action.

## How to change the specs

| Change | Where | Also update |
| --- | --- | --- |
| New confirmed business rule | Next free `Bxx` in requirements | Acceptance scenario `Axx`, permission row, open-decision list, revision history |
| Revised rule | Same `Bxx`, status `Confirmed revision` | Revision history entry explaining what was replaced |
| Technical recommendation | `Pxx` (requirements) or architecture | Mark as proposal |
| Open question | Delivery plan, under the unit it blocks | Permission cell `?` if it is an authorization question |
| Decision resolved | Remove it from the open list | Bump requirements version when business rules change |

IDs are never reused or renumbered. Keep `MEMORY.md` current after each session.

## Verification for documentation changes

Passive prose has no RED/GREEN. Run structural checks instead:

- Every `B/P/A` ID referenced anywhere is defined in requirements.
- Every `Axx` appears in a delivery-plan unit (ranges like `A01–A07` count).
- Relative Markdown links resolve.
- No open decision is stated as confirmed in another document.

## Implementation

U1–U7 run locally and U8 is partial; see MEMORY.md. Target stack: Cloudflare Pages (React/Vite/Tailwind) + Workers (Hono/TypeScript) + D1/Drizzle + R2. Work in vertical slices U1–U8 from the delivery plan. Test-first through the public interface; denials assert unchanged data. Money in integer céntimos; local dates in `America/Lima`.
