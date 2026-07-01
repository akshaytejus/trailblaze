# Trailblaze skill setup

This skill is installed automatically by the Trailblaze CLI:

```bash
npm install -g @akshaytejus/trailblaze   # installs the `blaze` command
blaze init                               # copies this skill to ~/.claude/skills/trailblaze + installs Chromium
```

The skill is documentation + shared `helpers.js`; the real work is done by the `blaze` CLI, which ships its own pinned Playwright. Project suites (`e2e/`) symlink their `node_modules` to the CLI's install, so the browser is downloaded once.

Requirements: Node ≥ 18. Headful runs need a desktop session; use `--headless` in CI.
