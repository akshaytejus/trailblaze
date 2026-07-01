const fs = require('fs');
const path = require('path');
const { SKILL_SRC, TEMPLATE_DIR, PKG_NODE_MODULES, BIN, log } = require('./util');
const { detect } = require('./detect');

// Generic config from auto-detection. Everything here is user-editable.
function buildConfig(root, det) {
  const local = {
    baseURL: det.baseURL || 'http://localhost:3000',
    // Single dev-server bring-up. Trailblaze starts this only if the port is down.
    dev: det.devCommand ? { command: det.devCommand, cwd: det.target || '.', port: det.port } : null,
    creds: {
      defaultUser: null,
      userEnv: 'E2E_USER',
      passEnv: 'E2E_PASS',
      // Used by the example auth spec + fixtures/auth.js. Edit to match your app.
      login: { path: '/login', email: '#email', password: '#password', submit: 'button[type=submit], input[type=submit]', successUrl: '/' },
    },
  };
  return {
    version: 1,
    tool: 'trailblaze',
    root,
    skillDir: SKILL_SRC,
    target: det.target || '.',
    framework: det.framework,
    // React-Router entry used by `blaze derive` to build the route inventory.
    routesFile: det.routesFile,
    envs: {
      local,
      dev: { baseURL: null, note: 'pass --base-url <url> and E2E_USER/E2E_PASS at runtime' },
      prod: { baseURL: null, readOnly: true, note: 'read-only; needs --allow-prod, --base-url, and creds' },
    },
    // Advanced (optional): multi-service + DB reset. See README "Advanced stack".
    // stack: { compose: {...}, services: [...], db: {...} }
  };
}

const HOOK = (root) => `#!/usr/bin/env bash
# Trailblaze SessionStart hook (Claude Code). Refreshes the flow manifest if an
# e2e/ suite exists. Non-blocking; mirrors graphify-refresh.sh.
set -euo pipefail
ROOT="$(cd "$(dirname "\${BASH_SOURCE[0]}")/../.." && pwd)"
[ -f "$ROOT/e2e/e2e.config.json" ] || exit 0
( ${BIN} derive >/dev/null 2>&1 || true ) &
disown || true
SUMMARY="$(${BIN} status --quiet 2>/dev/null || true)"
if [ -n "$SUMMARY" ]; then
  printf '{"hookSpecificOutput":{"hookEventName":"SessionStart","additionalContext":%s}}\\n' \
    "$(printf '%s' "Trailblaze suite present. $SUMMARY Run '${BIN} run' for the full sweep or '${BIN} run --flow <name>' to watch one." | python3 -c 'import json,sys;print(json.dumps(sys.stdin.read()))' 2>/dev/null || echo '""')"
fi
`;

function ensureJson(file, mutate) {
  let json; try { json = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { json = {}; }
  if (mutate(json)) { fs.copyFileSync(file, file + '.bak'); fs.writeFileSync(file, JSON.stringify(json, null, 2) + '\n'); return true; }
  return false;
}

function run(args) {
  const force = args.includes('--force');
  const root = path.resolve(args.find((a) => !a.startsWith('--')) || process.cwd());
  const e2eDir = path.join(root, 'e2e');
  if (!fs.existsSync(TEMPLATE_DIR)) { log(`ERROR: template missing at ${TEMPLATE_DIR}`); process.exit(1); }

  // 1. Detect + report.
  const det = detect(root);
  log(det.target ? `detected ${det.framework} app at ${det.target}/ (port ${det.port}${det.routesFile ? `, routes ${det.routesFile}` : ', no routes file'})` : 'no web app auto-detected — edit e2e/e2e.config.json manually');

  // 2. Scaffold e2e/ (preserve edits unless --force).
  fs.mkdirSync(e2eDir, { recursive: true });
  (function walk(src, dest) {
    for (const e of fs.readdirSync(src, { withFileTypes: true })) {
      const s = path.join(src, e.name), d = path.join(dest, e.name);
      if (e.isDirectory()) { fs.mkdirSync(d, { recursive: true }); walk(s, d); }
      else if (force || !fs.existsSync(d)) fs.copyFileSync(s, d);
    }
  })(TEMPLATE_DIR, e2eDir);
  log('scaffolded e2e/');

  // 3. Config.
  const cfgPath = path.join(e2eDir, 'e2e.config.json');
  if (force || !fs.existsSync(cfgPath)) { fs.writeFileSync(cfgPath, JSON.stringify(buildConfig(root, det), null, 2) + '\n'); log('wrote e2e/e2e.config.json'); }
  else log('e2e/e2e.config.json exists (kept)');

  // 4. Link deps (Playwright + browser) from the installed package.
  const nm = path.join(e2eDir, 'node_modules');
  try { fs.rmSync(nm, { recursive: true, force: true }); } catch {}
  try { fs.symlinkSync(PKG_NODE_MODULES, nm, 'dir'); log('linked e2e/node_modules -> trailblaze'); }
  catch (e) { log(`WARN: could not link node_modules (${e.message}); run \`${BIN} init\` or npm i in e2e/`); }

  // 5. gitignore + artifacts.
  fs.writeFileSync(path.join(e2eDir, '.gitignore'), 'node_modules\n');
  const outDir = path.join(root, 'e2e-out');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, '.gitignore'), '*\n');

  // 6. Claude Code wiring (only if the project uses Claude Code).
  const claude = path.join(root, '.claude');
  if (fs.existsSync(claude)) {
    const hooksDir = path.join(claude, 'hooks');
    fs.mkdirSync(hooksDir, { recursive: true });
    const hookPath = path.join(hooksDir, 'trailblaze-refresh.sh');
    fs.writeFileSync(hookPath, HOOK(root)); fs.chmodSync(hookPath, 0o755);
    const settings = path.join(claude, 'settings.json');
    if (fs.existsSync(settings)) {
      const added = ensureJson(settings, (j) => {
        j.hooks = j.hooks || {}; j.hooks.SessionStart = j.hooks.SessionStart || [];
        if (JSON.stringify(j.hooks.SessionStart).includes('trailblaze-refresh.sh')) return false;
        let g = j.hooks.SessionStart.find((x) => Array.isArray(x.hooks));
        if (!g) { g = { matcher: '', hooks: [] }; j.hooks.SessionStart.push(g); }
        g.hooks.push({ type: 'command', command: hookPath, timeout: 15, statusMessage: 'Refreshing Trailblaze flows...' });
        return true;
      });
      log(added ? 'registered SessionStart hook' : 'SessionStart hook already present');
    }
    const local = path.join(claude, 'settings.local.json');
    if (fs.existsSync(local)) {
      ensureJson(local, (j) => {
        j.permissions = j.permissions || {}; j.permissions.allow = j.permissions.allow || [];
        if (j.permissions.allow.includes(`Bash(${BIN} *)`)) return false;
        j.permissions.allow.push(`Bash(${BIN} *)`); return true;
      });
    }
  }

  log(`done. Next: \`${BIN} derive\` then \`${BIN} run\`.`);
  if (!det.baseURL) log('Heads up: set envs.local.baseURL in e2e/e2e.config.json before running.');
}

module.exports = { run, buildConfig };
