const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { log, die, probe, shOut } = require('./util');

function parseFlags(args) {
  const f = { env: 'local', flow: null, grep: null, baseURL: null, headed: false, headless: false, changed: false, keepUp: false, noDb: false, allowProd: false };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--env') f.env = args[++i];
    else if (a === '--flow') f.flow = args[++i];
    else if (a === '--grep') f.grep = args[++i];
    else if (a === '--base-url') f.baseURL = args[++i];
    else if (a === '--headed') f.headed = true;
    else if (a === '--headless') f.headless = true;
    else if (a === '--changed') f.changed = true;
    else if (a === '--keep-up') f.keepUp = true;
    else if (a === '--no-db') f.noDb = true;
    else if (a === '--allow-prod') f.allowProd = true;
  }
  return f;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUp(url, timeoutMs = 60000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) { const s = await probe(url); if (s > 0 && s < 500) return true; await sleep(1000); }
  return false;
}

function startProc(command, cwd, logFile) {
  const child = spawn('bash', ['-lc', command], { cwd, detached: true, stdio: ['ignore', fs.openSync(logFile, 'a'), fs.openSync(logFile, 'a')] });
  child.unref();
  return child.pid;
}

// Generic single dev-server bring-up.
async function bringUpDev(project, envCfg, outDir) {
  const dev = envCfg.dev; if (!dev || !dev.command) return [];
  const url = envCfg.baseURL;
  if ((await probe(url)) > 0) { log('dev server: already up'); return []; }
  const cwd = path.join(project.root, dev.cwd || '.');
  const logFile = path.join(outDir, 'dev-server.log');
  log(`starting dev server: ${dev.command}`);
  const pid = startProc(dev.command, cwd, logFile);
  if (!(await waitUp(url))) die(`dev server did not become reachable at ${url} (see ${logFile})`);
  log(`dev server up (pid ${pid})`);
  return [{ name: 'dev-server', pid }];
}

// Advanced multi-service + docker stack (power users).
async function bringUpStack(project, cfg, outDir) {
  const stack = cfg.stack; const started = [];
  if (stack.compose?.healthContainer) {
    const c = stack.compose.healthContainer;
    if (shOut(`docker inspect -f '{{.State.Health.Status}}' ${c}`) !== 'healthy') {
      log('starting backing services...'); spawnSync('bash', ['-lc', stack.compose.up], { cwd: project.root, stdio: 'inherit' });
      for (let i = 0; i < 30; i++) { if (shOut(`docker inspect -f '{{.State.Health.Status}}' ${c}`) === 'healthy') break; await sleep(2000); }
    }
  }
  for (const svc of stack.services || []) {
    if ((await probe(svc.healthUrl)) > 0) { log(`${svc.name}: already up`); continue; }
    const cwd = path.join(project.root, svc.cwd);
    if (svc.build) { log(`${svc.name}: building...`); spawnSync('bash', ['-lc', svc.build], { cwd, stdio: 'inherit' }); }
    const pid = startProc(svc.start, cwd, path.join(outDir, `${svc.name}.log`));
    started.push({ name: svc.name, pid });
    if (!(await waitUp(svc.healthUrl))) die(`${svc.name} did not become healthy`);
    log(`${svc.name}: up (pid ${pid})`);
  }
  return started;
}

function stopStarted(started) { for (const s of started) { try { process.kill(-s.pid); } catch { try { process.kill(s.pid); } catch {} } log(`stopped ${s.name}`); } }

function dbSnapshot(cfg, file) {
  const db = cfg.stack?.db; if (!db) return false;
  const r = spawnSync('bash', ['-lc', `docker exec ${db.container} sh -c "mariadb-dump -u${db.user} -p${db.pass} ${db.name} 2>/dev/null || mysqldump -u${db.user} -p${db.pass} ${db.name}" > ${JSON.stringify(file)}`], { stdio: 'ignore' });
  return r.status === 0 && fs.existsSync(file) && fs.statSync(file).size > 100;
}
function dbRestore(cfg, file) {
  const db = cfg.stack?.db; if (!db || !fs.existsSync(file)) return false;
  return spawnSync('bash', ['-lc', `docker exec -i ${db.container} sh -c "mariadb -u${db.user} -p${db.pass} ${db.name} 2>/dev/null || mysql -u${db.user} -p${db.pass} ${db.name}" < ${JSON.stringify(file)}`], { stdio: 'ignore' }).status === 0;
}

function changedFlows(project, cfg) {
  const app = path.join(project.root, cfg.target || '.');
  const files = shOut(`git -C ${JSON.stringify(app)} status --porcelain 2>/dev/null`).split('\n').map((l) => l.slice(3).trim()).filter(Boolean);
  if (!files.length) return null;
  let m; try { m = JSON.parse(fs.readFileSync(path.join(project.e2eDir, 'flows.manifest.json'), 'utf8')); } catch { return null; }
  const comps = new Set(files.map((f) => path.basename(f).replace(/\.(jsx?|tsx?)$/, '')));
  const hit = m.routes.filter((r) => comps.has(r.component)).map((r) => r.path);
  return m.flows.filter((fl) => fl.routes.some((rp) => hit.includes(rp))).map((f) => f.name);
}

async function run(project, args) {
  const f = parseFlags(args);
  const cfg = JSON.parse(fs.readFileSync(project.cfgPath, 'utf8'));
  const envCfg = cfg.envs[f.env] || die(`unknown env '${f.env}'`);
  const baseURL = f.baseURL || envCfg.baseURL;
  const outDir = path.join(project.root, 'e2e-out'); fs.mkdirSync(outDir, { recursive: true });

  if (!baseURL) die(`env '${f.env}' has no baseURL — pass --base-url <url>`);
  if (f.env === 'prod' && !f.allowProd) die(`refusing to run against prod (${baseURL}) without --allow-prod`);
  if (f.env !== 'local' && !process.env.E2E_PASS) log(`WARNING: env '${f.env}' with no E2E_PASS — auth flows will self-skip`);

  if (f.changed) {
    const flows = changedFlows(project, cfg);
    if (flows && flows.length) { f.grep = null; f.flow = flows.join('|'); log(`--changed: scoping to [${flows.join(', ')}]`); }
    else log('--changed: no matching changed flows -> full suite');
  }

  const single = !!(f.flow || f.grep);
  const headed = f.headless ? false : (f.headed || single);

  let started = [];
  const snapFile = path.join(outDir, '.db-snapshot.sql'); let snapped = false;
  if (f.env === 'local') {
    if (cfg.stack) started = await bringUpStack(project, cfg, outDir);
    else started = await bringUpDev(project, envCfg, outDir);
    if (cfg.stack?.db && envCfg.resetDb && !f.noDb) { snapped = dbSnapshot(cfg, snapFile); log(snapped ? 'db: snapshot taken' : 'db: snapshot skipped'); }
  } else log(`env '${f.env}': assuming target reachable at ${baseURL}`);

  const pw = path.join(project.e2eDir, 'node_modules', '.bin', 'playwright');
  const pwArgs = ['test', '--config', path.join(project.e2eDir, 'playwright.config.js')];
  if (f.flow) pwArgs.push(f.flow);
  if (f.grep) pwArgs.push('-g', f.grep);
  const env = { ...process.env, E2E_ENV: f.env, E2E_BASE_URL: baseURL, HEADED: headed ? '1' : '0', E2E_SINGLE: single ? '1' : '0' };
  log(`running playwright (${headed ? 'headful' : 'headless'}${single ? ', single' : ', parallel'}) env=${f.env} base=${baseURL}`);
  const res = spawnSync(pw, pwArgs, { cwd: project.e2eDir, stdio: 'inherit', env });

  if (snapped && !f.noDb) log(dbRestore(cfg, snapFile) ? 'db: restored' : 'db: restore skipped');
  if (started.length && !f.keepUp) stopStarted(started);
  else if (started.length) log('--keep-up: leaving services running');

  log(`report: ${path.join(outDir, 'report', 'index.html')}`);
  process.exit(res.status || 0);
}

module.exports = { run, parseFlags };
