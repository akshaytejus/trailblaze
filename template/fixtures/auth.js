// Auth helpers. Credentials come from E2E_USER/E2E_PASS (never hardcoded).
// Login form selectors + paths are configured in e2e.config.json -> creds.login.
const fs = require('fs');
const path = require('path');

function config() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'e2e.config.json'), 'utf8'));
}

function resolveCreds() {
  const cfg = config();
  const envCfg = cfg.envs[process.env.E2E_ENV || 'local'] || cfg.envs.local;
  return {
    user: process.env.E2E_USER || envCfg.creds?.defaultUser || null,
    pass: process.env.E2E_PASS || null,
    login: envCfg.creds?.login || cfg.envs.local.creds?.login || {},
  };
}

// UI login via the configured form; verifies the success URL (observable outcome).
async function login(page, { user, pass } = {}) {
  const c = resolveCreds();
  user = user || c.user; pass = pass || c.pass;
  if (!user || !pass) throw new Error('missing creds: set E2E_USER and E2E_PASS');
  const s = c.login;
  await page.goto(s.path || '/login', { waitUntil: 'domcontentloaded' });
  await page.locator(s.email || '#email').pressSequentially(user, { delay: 60 });
  await page.locator(s.password || '#password').pressSequentially(pass, { delay: 60 });
  await page.locator(s.submit || 'button[type=submit]').first().click();
  if (s.successUrl) await page.waitForURL((u) => String(u).includes(s.successUrl), { timeout: 30000 });
  return { user };
}

module.exports = { resolveCreds, login };
