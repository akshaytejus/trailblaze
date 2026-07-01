---
name: trailblaze
description: Trailblaze — run and maintain a graph-aware, human-emulated E2E regression suite (Playwright) for a project. Install a project-local suite, derive flows + coverage from routes, and run them headful (watchable) or headless (full sweep). Triggers - "e2e test", "regression suite", "trailblaze", "test the app", "smoke test", "watch it click through the app", "run the e2e suite".
version: 0.1.0
dependencies: "@playwright/test"
---

# Trailblaze — installable, graph-aware E2E regression

Trailblaze turns end-to-end testing into a **persisted, project-local Playwright suite** managed by the `blaze` CLI. It is modeled on graphify: a global skill orchestrates, a CLI does the work, and a `e2e/` footprint lives in the project.

**If `e2e/e2e.config.json` exists in the project, drive Trailblaze via the CLI — don't hand-write throwaway scripts.**

## Commands

```bash
blaze init                     # once per machine: install this skill + Playwright browser
blaze install [path]           # scaffold e2e/ into a project (auto-detects framework/port/routes)
blaze derive                   # build e2e/flows.manifest.json + e2e-out/coverage.md
blaze run [opts]               # run the suite
blaze list                     # flows + coverage
blaze status [--quiet]         # installed? stack up? last run?
```

`blaze run` options: `--env local|dev|prod`, `--base-url <url>`, `--flow <name>` / `--grep <re>`, `--headed`/`--headless`, `--changed`, `--allow-prod`, `--keep-up`, `--no-db`.

## Behaviors to know

- **Graph-first derive.** `blaze derive` reads `graphify-out/graph.json` when present (route inventory, implemented-vs-Placeholder, per-page API calls); otherwise it static-parses the app's routes file (React Router `App.jsx`). With no routes file it still reports flows/coverage discovered from spec files (via `// @covers /route-regex` comments).
- **Run-mode split.** Single flow / `--headed` / debugging → **headful + slowMo** (a real, watchable Chromium window). The full sweep → **headless + parallel** with trace/video artifacts to replay. Lean headful when the user wants to watch.
- **Envs.** `local` auto-brings-up the dev server (only if the port is down) using `envs.local.dev.command`; `dev`/`prod` require `--base-url` + `E2E_USER`/`E2E_PASS`; **prod is read-only and gated behind `--allow-prod`** (specs tagged `@mutates` are skipped).
- **Verify-first.** A flow passes only on a confirmed post-condition (URL/text/count change, element appears, 2xx). "No exception" is not a pass.
- **Writing flows.** Add specs under `e2e/specs/`, annotate `// @covers <regex>` for coverage, `require('../helpers')` for human-emulation helpers, `require('../fixtures/auth')` for login. Assert on observable outcomes + network responses.

## Advanced (multi-service / DB)

For monorepos that need several services + a database reset per run, add a `stack` block to `e2e.config.json` (`compose`, `services[]`, `db`). Then `blaze run --env local` boots each service if down, snapshots the DB before and restores after. See the repo README "Advanced stack".

Skill base dir (installed by `blaze init`): `~/.claude/skills/trailblaze/`. Reusable helpers: `helpers.js`.
