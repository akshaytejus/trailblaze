#!/usr/bin/env node
// Trailblaze CLI (`blaze`). Thin dispatcher; logic lives in ../lib.
const path = require('path');
const fs = require('fs');
const util = require(path.join(__dirname, '..', 'lib', 'util.js'));
const { findProject, die, BIN } = util;

const [cmd, ...rest] = process.argv.slice(2);

function requireProject() {
  const p = findProject();
  if (!p) die(`no e2e/ suite found — run \`${BIN} install\` in your project first`);
  return p;
}

function cmdList() {
  const p = requireProject();
  const mPath = path.join(p.e2eDir, 'flows.manifest.json');
  if (!fs.existsSync(mPath)) die(`no manifest — run \`${BIN} derive\``);
  const m = JSON.parse(fs.readFileSync(mPath, 'utf8'));
  console.log(`Flows (source: ${m.source}, target: ${m.target}):`);
  for (const fl of m.flows) console.log(`  • ${fl.name.padEnd(18)} ${fl.spec}  covers ${fl.routes.length} route(s)`);
  console.log(`\nImplemented: ${m.counts.implemented}/${m.counts.routes} | covered: ${m.counts.coveredRoutes} | uncovered implemented: ${m.counts.uncoveredImplemented}`);
  if (m.uncoveredImplementedRoutes.length) console.log('Uncovered:\n' + m.uncoveredImplementedRoutes.map((r) => '  - ' + r).join('\n'));
}

async function cmdStatus() {
  const quiet = rest.includes('--quiet');
  const p = findProject();
  if (!p) { if (!quiet) console.log('not installed (run `' + BIN + ' install`)'); return; }
  const cfg = JSON.parse(fs.readFileSync(p.cfgPath, 'utf8'));
  let m = null; try { m = JSON.parse(fs.readFileSync(path.join(p.e2eDir, 'flows.manifest.json'), 'utf8')); } catch {}
  const local = cfg.envs.local || {};
  const up = local.baseURL ? (await util.probe(local.baseURL)) > 0 : false;
  const flows = m ? m.counts.flows : 0, uncov = m ? m.counts.uncoveredImplemented : '?';
  if (quiet) { console.log(`${flows} flows, ${uncov} implemented routes uncovered; local ${up ? 'UP' : 'down'}.`); return; }
  console.log(`Trailblaze: installed at ${p.e2eDir}`);
  console.log(`  target: ${cfg.target} (${cfg.framework}) | manifest: ${m ? m.source : 'none (run derive)'}`);
  if (m) console.log(`  flows: ${flows} | implemented: ${m.counts.implemented}/${m.counts.routes} | uncovered: ${uncov}`);
  console.log(`  local (${local.baseURL || '—'}): ${up ? 'UP' : 'down'}`);
  const resPath = path.join(p.root, 'e2e-out', 'results.json');
  if (fs.existsSync(resPath)) { try { const s = JSON.parse(fs.readFileSync(resPath, 'utf8')).stats || {}; console.log(`  last run: ${s.expected || 0} passed, ${s.unexpected || 0} failed, ${s.skipped || 0} skipped`); } catch {} }
}

const HELP = `Trailblaze (\`${BIN}\`) — graph-aware, human-emulated E2E regression suites.

Setup:
  ${BIN} init                          Install the Claude Code skill + ensure the browser (run once)
  ${BIN} install [path] [--force]      Scaffold e2e/ into a project (auto-detects your app)

Use:
  ${BIN} derive                        Build flows.manifest.json + coverage.md (uses graphify graph if present)
  ${BIN} run [opts]                    Run the suite
      --env local|dev|prod             Target env (default local)
      --base-url <url>                 Override / required for dev|prod
      --flow <name> | --grep <re>      One flow/pattern (implies headful + single)
      --headed | --headless            Force run mode (default: headful for single, headless for full)
      --changed                        Impact-scope to flows touching changed files (git)
      --allow-prod                     Required to target prod (read-only)
      --keep-up | --no-db              Leave started services up / skip DB snapshot
  ${BIN} list                          Flows + coverage
  ${BIN} status [--quiet]              Installed? stack up? last run?

Creds via E2E_USER / E2E_PASS (never hardcoded).  Docs: https://github.com/akshaytejus/trailblaze`;

(async () => {
  switch (cmd) {
    case 'init': require(path.join(__dirname, '..', 'lib', 'skill.js')).run(rest); break;
    case '_postinstall':
      console.log(`\nTrailblaze installed. Run \`${BIN} init\` once to install the Claude skill + browser, then \`${BIN} install\` in a project.\n`);
      break;
    case 'install': require(path.join(__dirname, '..', 'lib', 'install.js')).run(rest); break;
    case 'derive': require(path.join(__dirname, '..', 'lib', 'derive.js')).run(requireProject(), { now: new Date().toISOString() }); break;
    case 'run': await require(path.join(__dirname, '..', 'lib', 'run.js')).run(requireProject(), rest); break;
    case 'list': cmdList(); break;
    case 'status': await cmdStatus(); break;
    case undefined: case '-h': case '--help': case 'help': console.log(HELP); break;
    case '-v': case '--version': console.log(require(path.join(__dirname, '..', 'package.json')).version); break;
    default: die(`unknown command '${cmd}' (try \`${BIN} --help\`)`);
  }
})().catch((e) => die(e.stack || e.message));
