# gym-galeno for Claude Code

@AGENTS.md

Read [MEMORY.md](MEMORY.md) for the current state before you start.

## Commands

- Install: `npm ci` (Node.js version in `.node-version`). Run it again in every new worktree.
- Build: `npm run build`
- Typecheck: `npm run typecheck`
- Tests, the way CI runs them: `npm run build && node --test --test-concurrency=1 tests/*.test.mjs`
- One test file: `npm run build && node --test tests/<name>.test.mjs`
- Browser tests: `npm run test:browser` (set `CHROME_PATH` to a Chrome binary)
- Requirements traceability and links: `npm run check:docs`
- One OpenAPI contract: `npm run check:api -- docs/api/<contract>`

## AI software factory workflow

One issue, one branch, one pull request. The human decides what gets built and merges; agents never merge.

1. **Intake:** the issue uses the Feature template: why, the B/A ids it touches and a "Done means" checklist.
2. **Plan:** use the `planner` subagent. Post its plan on the issue and wait for the human's approval. If it says BLOCKED, stop and ask.
3. **Tests first:** use the `test-writer` subagent to add failing tests for each "Done means" item.
4. **Build:** implement until those tests, the typecheck and `npm run check:docs` pass.
5. **Review:** use the `reviewer` subagent on the diff, fix what it finds that affects correctness, then open the PR with the template, including the commands you ran and their output.
6. **Merge:** the human reads every line, waits for green CI and merges.

For parallel work, start each issue in its own worktree: `claude -w <issue>-<slug>`. Only run issues in parallel when they touch different files.

Branch names: `feat/<issue>-<slug>`, `fix/<issue>-<slug>`, `test/<issue>-<slug>`, `docs/<issue>-<slug>`. Commit messages follow the existing `type(scope): summary` style in English.

## Never

- Never deploy, and never run `wrangler deploy` without `--dry-run`. The Cloudflare demo depends on this repository.
- Never change `wrangler*.jsonc`, `.github/` or `AGENTS.md` unless the issue explicitly asks for it.
- Never read or commit secrets, `.env` or `.dev.vars` files, or real people's data. Use synthetic data only.
- Never push to `main` or force-push. Never merge.
