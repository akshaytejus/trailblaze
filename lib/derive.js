// Derive the flow/coverage manifest.
// Primary: static parse of a React-Router routes file (config.routesFile) for the
// route inventory + implemented-vs-Placeholder. Enriched by graphify-out/graph.json
// when present (component -> API endpoints, impact analysis). Degrades gracefully:
// with no routes file it still reports flows/coverage discovered from spec files.
const fs = require('fs');
const path = require('path');
const { log } = require('./util');

const LAYOUTS = new Set(['AppLayout', 'ManageLayout', 'ProtectedRoute', 'Navigate', 'Layout', 'RootLayout', 'Outlet']);

function parseReactRouterRoutes(src) {
  const stack = [];
  const routes = [];
  for (const raw of src.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('<Route')) {
      const selfClose = /\/>\s*$/.test(line);
      const pathM = line.match(/\bpath="([^"]*)"/);
      const isIndex = /\bindex\b/.test(line) && !pathM;
      const elemM = line.match(/element=\{([\s\S]*?)\}\s*\/?>/) || line.match(/element=\{([\s\S]*)$/);
      const elem = elemM ? elemM[1] : '';
      const isProtectedWrapper = /ProtectedRoute|RequireAuth|PrivateRoute/.test(elem);
      const seg = pathM ? pathM[1] : '';
      const parentProtected = stack.some((s) => s.protected);
      const compM = elem.match(/<([A-Z][A-Za-z0-9]*)/);
      const isPlaceholder = /\bP\(/.test(elem) || /Placeholder/.test(elem);
      const isLayoutOnly = !isPlaceholder && compM && LAYOUTS.has(compM[1]) && !pathM && !isIndex;
      if (!isLayoutOnly && (pathM || isIndex)) {
        const segs = stack.map((s) => s.seg).concat(seg).filter(Boolean);
        const full = '/' + segs.join('/');
        const idxPath = '/' + stack.map((s) => s.seg).filter(Boolean).join('/');
        routes.push({
          path: isIndex ? (idxPath || '/') : (full || '/'),
          index: isIndex || undefined,
          component: isPlaceholder ? 'Placeholder' : compM ? compM[1] : '?',
          implemented: !isPlaceholder && !!compM && !LAYOUTS.has(compM[1]),
          access: isProtectedWrapper || parentProtected ? 'protected' : /^\/?auth\//.test(full) ? 'guest' : 'public',
        });
      }
      if (!selfClose) stack.push({ seg, protected: isProtectedWrapper || parentProtected });
    }
    for (let i = 0; i < (line.match(/<\/Route>/g) || []).length; i++) stack.pop();
  }
  return routes;
}

function graphEndpoints(graphPath) {
  const map = {};
  try {
    const g = JSON.parse(fs.readFileSync(graphPath, 'utf8'));
    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    const epOf = (n) => (n && /(endpoints|api)\.(js|ts)/.test(n.source_file || '') ? n.norm_label || n.label : null);
    for (const link of g.links || []) {
      if (!/^(calls|imports_from|uses)$/.test(link.relation || '')) continue;
      const src = byId.get(link.source), ep = epOf(byId.get(link.target));
      if (src && ep && /\.(jsx?|tsx?)$/.test(src.source_file || '')) {
        const comp = path.basename(src.source_file).replace(/\.(jsx?|tsx?)$/, '');
        (map[comp] = map[comp] || new Set()).add(ep);
      }
    }
  } catch {}
  return Object.fromEntries(Object.entries(map).map(([k, v]) => [k, [...v]]));
}

// Discover flows from spec files + optional per-suite coverage hints in a
// `// @covers /route-regex` comment at the top of a spec.
function discoverFlows(e2eDir) {
  const specsDir = path.join(e2eDir, 'specs');
  const out = [];
  if (!fs.existsSync(specsDir)) return out;
  (function walk(dir) {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.spec\.(js|ts)$/.test(e.name)) {
        const rel = path.relative(e2eDir, p);
        const name = e.name.replace(/\.spec\.(js|ts)$/, '');
        const covers = [...fs.readFileSync(p, 'utf8').matchAll(/@covers\s+(\S+)/g)].map((m) => m[1]);
        out.push({ name, spec: rel, coversPatterns: covers });
      }
    }
  })(specsDir);
  return out;
}

function run(project, opts = {}) {
  const cfg = JSON.parse(fs.readFileSync(project.cfgPath, 'utf8'));
  let routes = [];
  let routesNote = 'no routes file — coverage from specs only';
  if (cfg.routesFile) {
    const rf = path.join(project.root, cfg.target || '.', cfg.routesFile);
    if (fs.existsSync(rf)) { routes = parseReactRouterRoutes(fs.readFileSync(rf, 'utf8')); routesNote = `parsed ${cfg.routesFile}`; }
  }

  const graphPath = path.join(project.root, 'graphify-out', 'graph.json');
  const usedGraph = fs.existsSync(graphPath);
  const epMap = usedGraph ? graphEndpoints(graphPath) : {};
  for (const r of routes) if (epMap[r.component]) r.api = epMap[r.component];

  const specFlows = discoverFlows(project.e2eDir);
  const flows = specFlows.map((f) => {
    const res = f.coversPatterns.map((p) => { try { return new RegExp(p); } catch { return null; } }).filter(Boolean);
    const covered = routes.filter((r) => r.implemented && res.some((re) => re.test(r.path)));
    return { name: f.name, spec: f.spec, routes: covered.map((r) => r.path) };
  });
  const coveredPaths = new Set(flows.flatMap((f) => f.routes));
  const implemented = routes.filter((r) => r.implemented);
  const uncovered = implemented.filter((r) => !coveredPaths.has(r.path)).map((r) => r.path);

  const manifest = {
    generatedAt: opts.now || null,
    source: (routes.length ? 'static' : 'specs') + (usedGraph ? '+graphify' : ''),
    target: cfg.target,
    framework: cfg.framework,
    counts: {
      routes: routes.length, implemented: implemented.length, placeholder: routes.length - implemented.length,
      flows: flows.length, coveredRoutes: coveredPaths.size, uncoveredImplemented: uncovered.length,
    },
    flows, uncoveredImplementedRoutes: uncovered, routes,
  };
  fs.writeFileSync(path.join(project.e2eDir, 'flows.manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  // coverage.md
  const outDir = path.join(project.root, 'e2e-out'); fs.mkdirSync(outDir, { recursive: true });
  const cov = coveredPaths;
  const rows = implemented.map((r) => `| \`${r.path}\` | ${r.component} | ${r.access} | ${cov.has(r.path) ? '✅' : '—'} |`).join('\n');
  fs.writeFileSync(path.join(outDir, 'coverage.md'), `# Trailblaze coverage — ${cfg.target}

Source: ${manifest.source} · generated: ${opts.now || 'n/a'}

Implemented routes: **${implemented.length}/${routes.length}** · covered: **${cov.size}** · uncovered implemented: **${uncovered.length}** · flows: **${flows.length}**

${routes.length ? `| Route | Component | Access | Covered |
|---|---|---|---|
${rows}

_Placeholder / not-yet-built routes are omitted._` : `_No route inventory (set \`routesFile\` in e2e.config.json for a React-Router app). ${flows.length} flow(s) discovered from specs:_
${flows.map((f) => `- ${f.name} (${f.spec})`).join('\n')}`}
`);

  log(`derive: ${implemented.length} implemented / ${routes.length} routes, ${flows.length} flows, ${uncovered.length} uncovered (${manifest.source}; ${routesNote})`);
  return manifest;
}

module.exports = { run, parseReactRouterRoutes };
