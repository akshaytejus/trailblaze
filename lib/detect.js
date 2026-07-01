// Auto-detect the app under test: framework, dev port, routes file, dev command.
// Best-effort — everything it writes into e2e.config.json is user-editable.
const fs = require('fs');
const path = require('path');

function readJSON(p) { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return null; } }

function frameworkOf(pkg) {
  const d = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
  if (d.next) return 'next';
  if (d.vite && d.react) return 'vite-react';
  if (d.vite && (d.vue || d['@vitejs/plugin-vue'])) return 'vite-vue';
  if (d.vite && d.svelte) return 'vite-svelte';
  if (d.vite) return 'vite';
  if (d['react-scripts']) return 'cra';
  if (d['@remix-run/react']) return 'remix';
  if (d.react) return 'react';
  return 'unknown';
}

function defaultPort(fw) {
  return { 'vite-react': 5173, 'vite-vue': 5173, 'vite-svelte': 5173, vite: 5173, next: 3000, cra: 3000, remix: 3000 }[fw] || 3000;
}

function portFromViteConfig(appDir) {
  for (const f of ['vite.config.js', 'vite.config.ts', 'vite.config.mjs']) {
    const p = path.join(appDir, f);
    if (fs.existsSync(p)) {
      const m = fs.readFileSync(p, 'utf8').match(/port:\s*(\d{2,5})/);
      if (m) return Number(m[1]);
    }
  }
  return null;
}

// A React-Router entry file to derive routes from, if present.
function routesFile(appDir) {
  for (const rel of ['src/App.jsx', 'src/App.tsx', 'src/routes.jsx', 'src/routes.tsx', 'src/main.jsx']) {
    if (fs.existsSync(path.join(appDir, rel))) return rel;
  }
  return null;
}

function isAppDir(dir) {
  const pkg = readJSON(path.join(dir, 'package.json'));
  return pkg && frameworkOf(pkg) !== 'unknown' ? pkg : null;
}

// Find the app: cwd itself, else the first immediate subdir that looks like a web app.
function findAppDir(root) {
  if (isAppDir(root)) return { dir: root, rel: '.' };
  const entries = fs.readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules');
  // Prefer names hinting at a frontend.
  const ranked = entries.sort((a, b) => (/(front|web|client|app|ui)/i.test(b.name) ? 1 : 0) - (/(front|web|client|app|ui)/i.test(a.name) ? 1 : 0));
  for (const e of ranked) {
    const dir = path.join(root, e.name);
    if (isAppDir(dir)) return { dir, rel: e.name };
  }
  return null;
}

function detect(root) {
  const found = findAppDir(root);
  if (!found) return { target: null, framework: 'unknown', port: null, baseURL: null, routesFile: null, devCommand: null };
  const pkg = readJSON(path.join(found.dir, 'package.json')) || {};
  const framework = frameworkOf(pkg);
  const port = portFromViteConfig(found.dir) || defaultPort(framework);
  const scripts = pkg.scripts || {};
  const devScript = scripts.dev ? 'npm run dev' : scripts.start ? 'npm start' : null;
  return {
    target: found.rel,
    framework,
    port,
    baseURL: `http://localhost:${port}`,
    routesFile: routesFile(found.dir),
    devCommand: devScript,
  };
}

module.exports = { detect };
