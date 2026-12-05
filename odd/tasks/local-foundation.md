# Local monorepo foundation (U1)
Objective: correct stale references and deliver only local Git/workspace tooling. Branch: feature/local-foundation. Delivery: ask-on-risk; no publishing. Forecast: about 250–400 authored lines, plus a separate snapshot of existing specifications.
Checks: Node documentation/tooling smoke tests, npm workspace typecheck/build, local Wrangler version, independent environment verification. Risk: item 5 (dependencies and local toolchain).

## Specs

- S1 — User: "continuemos". Authorized context: continue the concrete proposal to correct stale references and prepare U1, Git and local monorepo. U1 reference: docs/delivery-plan.md, "Local monorepo, pinned dependencies, isolated development setup and basic checks"; acceptance: "Tooling smoke checks". This context is scope interpretation, not an additional quoted user requirement. No application behavior, UI, authentication, cloud resources or U2 implementation.
- S2 — User: "continua y si necesitas realiza instalaciones tienes mi permiso". Install only dependencies needed for U1, project-local with exact versions/lockfile and runtime compatibility evidence. No paid resources, publishing or deployment.
- S3 — User: "ve la carpeta y los archivos ya se actulizo todo". Preserve the current v0.6 requirements and decided permissions. Correct only stale recovery/technical-closure descriptions; do not reopen prices or business policy. Validate local Markdown links, defined IDs and all acceptance-to-delivery coverage.

## Tasks

- T1 [S1,S3] route=parent; status=in_progress; commit=pending — Record tracking, initialize feature-branch Git, preserve the existing documentation baseline, and correct stale wording with documentation checks.
- T2 [S1,S2] route=gentle-ai-worker (context backstop); status=pending; commit=pending — Add minimal npm workspaces apps/web, apps/api, packages/db, pinned TypeScript/Wrangler tooling, lockfile, safe ignore rules and smoke checks; observe RED/GREEN where meaningful. No frontend UI or business API. Risk: item 5.
- T3 [S1-S3] route=parent + gentle-ai-verify; status=pending; commit=pending — Independently verify U1 and parent spot-check; follow enabled native review authority, record evidence and create local work-unit commit(s); synchronize project status. No publish/deploy.

## Log

- L1 — User request verbatim: "continuemos". Preceding proposal: "El siguiente paso es corregir esas referencias y preparar U1: Git y monorepo local." This authorizes local preparation/implementation only; separate external publishing/production decisions remain withheld.
- L2 — Existing installation permission verbatim: "continua y si necesitas realiza instalaciones tienes mi permiso".
- L3 — Read-only explorer mx9nhfr2-3-3x93 mapped existing U1 and stale references. Current environment confirmed Node v24.21.0, npm 11.19.0, Git 2.55.0.windows.5; no repository yet. RDD global on, clone unset. Existing files: AGENTS.md, MEMORY.md, README.md, four docs; .atl is local runtime state and must not be committed. Existing docs are pre-existing source, not newly authored code. All business rules remain v0.6.
