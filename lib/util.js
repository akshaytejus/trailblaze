// Shared utilities for the Trailblaze CLI.
const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { execSync } = require('child_process');

// Package root (this file lives in <pkg>/lib). Deps + skill + template ship here.
const PKG_ROOT = path.resolve(__dirname, '..');
const SKILL_SRC = path.join(PKG_ROOT, 'skill');
const TEMPLATE_DIR = path.join(PKG_ROOT, 'template');
const PKG_NODE_MODULES = path.join(PKG_ROOT, 'node_modules');
const TOOL = 'trailblaze';
const BIN = 'blaze';

function log(msg) { process.stdout.write(`[blaze] ${msg}\n`); }
function die(msg, code = 1) { process.stderr.write(`[blaze] ERROR: ${msg}\n`); process.exit(code); }

// Locate the installed suite: walk up from startDir for e2e/e2e.config.json.
function findProject(startDir = process.cwd()) {
  let dir = path.resolve(startDir);
  for (;;) {
    const cfgPath = path.join(dir, 'e2e', 'e2e.config.json');
    if (fs.existsSync(cfgPath)) return { root: dir, e2eDir: path.join(dir, 'e2e'), cfgPath };
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function loadConfig(cfgPath) { return JSON.parse(fs.readFileSync(cfgPath, 'utf8')); }

function probe(url, timeoutMs = 3000) {
  return new Promise((resolve) => {
    let done = false;
    const fin = (v) => { if (!done) { done = true; resolve(v); } };
    try {
      const lib = url.startsWith('https') ? https : http;
      const req = lib.get(url, { timeout: timeoutMs, rejectUnauthorized: false }, (res) => { res.resume(); fin(res.statusCode || 0); });
      req.on('error', () => fin(0));
      req.on('timeout', () => { req.destroy(); fin(0); });
    } catch { fin(0); }
  });
}

function sh(cmd, opts = {}) { return execSync(cmd, { stdio: opts.quiet ? 'pipe' : 'inherit', encoding: 'utf8', ...opts }); }
function shOut(cmd, opts = {}) {
  try { return execSync(cmd, { stdio: ['ignore', 'pipe', 'ignore'], encoding: 'utf8', ...opts }).trim(); }
  catch { return ''; }
}

function copyDir(src, dest, { overwrite = true } = {}) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, entry.name), d = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(s, d, { overwrite });
    else if (overwrite || !fs.existsSync(d)) fs.copyFileSync(s, d);
  }
}

module.exports = { PKG_ROOT, SKILL_SRC, TEMPLATE_DIR, PKG_NODE_MODULES, TOOL, BIN, log, die, findProject, loadConfig, probe, sh, shOut, copyDir };
