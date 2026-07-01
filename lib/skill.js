// `blaze init` — install the Trailblaze Claude Code skill and ensure the browser.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execSync } = require('child_process');
const { SKILL_SRC, PKG_ROOT, TOOL, BIN, log, copyDir } = require('./util');

function ensureBrowser() {
  try {
    log('ensuring Playwright Chromium is installed...');
    execSync('npx playwright install chromium', { cwd: PKG_ROOT, stdio: 'inherit' });
  } catch (e) { log(`WARN: could not install Chromium automatically (${e.message}). Run: npx playwright install chromium`); }
}

function installSkill() {
  const dest = path.join(os.homedir(), '.claude', 'skills', TOOL);
  if (!fs.existsSync(path.join(os.homedir(), '.claude'))) {
    log('~/.claude not found — Claude Code not detected; skipping skill install (CLI still works).');
    return false;
  }
  fs.mkdirSync(dest, { recursive: true });
  copyDir(SKILL_SRC, dest, { overwrite: true });
  log(`installed Claude skill -> ${dest}`);
  return true;
}

function run(args) {
  const skipBrowser = args.includes('--no-browser');
  if (!skipBrowser) ensureBrowser();
  installSkill();
  log(`init complete. In a project run \`${BIN} install\`, then \`${BIN} run\`.`);
}

module.exports = { run, installSkill, ensureBrowser };
