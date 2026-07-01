# 🔥 Trailblaze

**Graph-aware, human-emulated end-to-end regression suites you can *watch* drive your app.**

Trailblaze installs a persisted, project-local [Playwright](https://playwright.dev) suite and manages it with one small CLI (`blaze`). It derives your **flows and coverage** from your routes (and a [graphify](https://github.com/) knowledge graph if you have one), runs a single flow **headful** so you can watch it, and runs the **full sweep headless + parallel** for fast regression. Built to pair with [Claude Code](https://claude.ai/code) (ships a skill), but the CLI works on its own.

> Turn "test this feature in a browser" into "re-check every user flow on every change."

---

## Why

- **Persisted, not throwaway.** A real `e2e/` suite in your repo — versioned, extendable, CI-ready.
- **Graph-first coverage.** Reads `graphify-out/graph.json` to inventory routes, tell implemented pages from stubs, and map each page to the APIs it calls. Falls back to parsing your React-Router routes file, or to spec-declared coverage.
- **Watchable.** Single-flow/debug runs open a real, slowed-down Chromium window. Full runs go headless + parallel with trace/video artifacts to replay.
- **Human-emulated.** Types char-by-char, hovers before clicking, dismisses overlays, survives dev TLS certs, handles cross-origin login iframes and both flavors of drag-and-drop.
- **Safe by default.** Local auto-boots your dev server (only if it's down). `dev`/`prod` need an explicit URL + creds; **prod is read-only and gated behind `--allow-prod`**.

## Install

```bash
npm install -g @akshaytejus/trailblaze   # installs the `blaze` (and `trailblaze`) command
blaze init                               # installs the Claude Code skill + Playwright Chromium (once)
```

## Use

```bash
cd your-project
blaze install            # scaffolds e2e/ ; auto-detects framework, port, routes file
blaze derive             # builds e2e/flows.manifest.json + e2e-out/coverage.md
E2E_USER=you@example.com E2E_PASS='secret' blaze run          # full sweep (headless, parallel)
blaze run --flow home                                          # one flow, headful & watchable
blaze list               # flows + coverage
blaze status             # installed? dev server up? last run?
```

### `blaze run` options

| Flag | Meaning |
|---|---|
| `--env local\|dev\|prod` | Target environment (default `local`) |
| `--base-url <url>` | Override base URL (required for `dev`/`prod`) |
| `--flow <name>` / `--grep <re>` | Run one flow/pattern (implies **headful + single**) |
| `--headed` / `--headless` | Force run mode (default: headful for single, headless for full) |
| `--changed` | Impact-scope to flows touching changed files (git) |
| `--allow-prod` | Required to target prod (read-only; `@mutates` specs skipped) |
| `--keep-up` / `--no-db` | Leave started services up / skip DB snapshot |

Credentials always come from `E2E_USER` / `E2E_PASS` — never hardcode them.

## What gets created

```
e2e/                     # committed suite
  e2e.config.json        # marker + env profiles + login selectors + (optional) stack
  playwright.config.js
  flows.manifest.json    # derived: routes, implemented-vs-stub, per-flow coverage
  fixtures/auth.js       # configurable login helper
  helpers/index.js       # re-exports human-emulation helpers
  specs/                 # your flows (start from specs/smoke/home.spec.js)
e2e-out/                 # gitignored: HTML report, traces, videos, coverage.md
```

## Writing a flow

Add a spec under `e2e/specs/`. Annotate coverage, assert observable outcomes:

```js
// @covers /products
const { test, expect } = require('@playwright/test');

test('browse products and open one', async ({ page }) => {
  const resp = page.waitForResponse(r => /\/api\/products/.test(r.url()));
  await page.goto('/products', { waitUntil: 'domcontentloaded' });
  expect((await resp).status()).toBe(200);
  await page.locator('a[href^="/products/"]').first().click();
  await expect(page).toHaveURL(/\/products\/.+/);
});
```

Use `require('../helpers')` for `humanType`/`humanClick`/`visibleDrag`/`gotoResilient`, and `require('../fixtures/auth')` for login.

## Advanced: multi-service stacks + DB reset

For monorepos, add a `stack` block to `e2e.config.json` and Trailblaze will boot each service (if down) and snapshot/restore your database around the run:

```jsonc
{
  "stack": {
    "compose": { "up": "docker-compose up -d", "healthContainer": "myapp-db-1" },
    "services": [
      { "name": "api", "cwd": "api", "build": "go build -o bin/api ./cmd/server", "start": "./bin/api", "healthUrl": "http://localhost:8001/health", "port": 8001 },
      { "name": "web", "cwd": "web", "start": "npm run dev", "healthUrl": "http://localhost:8002/", "port": 8002 }
    ],
    "db": { "container": "myapp-db-1", "name": "app_db", "user": "root", "pass": "secret" }
  }
}
```

## Claude Code integration

`blaze init` installs a skill so Claude Code drives Trailblaze for you ("run the e2e suite", "watch it click through the app"). `blaze install` also wires a SessionStart hook that refreshes the flow manifest and reports coverage each session.

## Requirements

Node ≥ 18. Headful runs need a desktop session (use `--headless` in CI).

## License

MIT © Akshay Tejus
