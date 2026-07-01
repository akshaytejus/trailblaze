// e2e-tester helpers — reusable primitives for human-emulated Playwright E2E tests.
// Require from a temp script:
//   const os = require('os'), path = require('path');
//   const H = require(path.join(os.homedir(), '.claude/skills/e2e-tester/helpers'));
const { chromium } = require('playwright');

const DEFAULT_VIEWPORT = { width: 1440, height: 900 };

// Headed (or CI-headless) browser + context with dev-friendly defaults.
// Set HEADED=0 to force headless (CI). Returns { browser, context, page }.
async function launch(opts = {}) {
  const headed = process.env.HEADED !== '0' && !opts.headless;
  const browser = await chromium.launch({
    headless: !headed,
    slowMo: opts.slowMo != null ? opts.slowMo : (headed ? 600 : 0),
    args: opts.args || (headed ? ['--start-maximized'] : []),
  });
  const context = await browser.newContext({
    viewport: opts.viewport || DEFAULT_VIEWPORT,
    ignoreHTTPSErrors: true, // dev servers often have expired/self-signed certs
    ...(opts.contextOptions || {}),
  });
  const page = await context.newPage();
  return { browser, context, page };
}

// Resilient navigation: domcontentloaded (NEVER networkidle), retries, generous timeout.
async function gotoResilient(page, url, { tries = 3, timeout = 90000 } = {}) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try { await page.goto(url, { waitUntil: 'domcontentloaded', timeout }); return; }
    catch (e) { lastErr = e; await page.waitForTimeout(2000); }
  }
  throw lastErr;
}

// Human typing cadence (never fill() for real input).
async function humanType(locator, text, { delay = 150, clear = false } = {}) {
  await locator.waitFor({ state: 'visible', timeout: 20000 });
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  await locator.hover().catch(() => {});
  await locator.click();
  if (clear) await locator.fill('');
  await locator.pressSequentially(String(text), { delay });
}

// Hover-before-click.
async function humanClick(locator, { timeout = 20000 } = {}) {
  await locator.waitFor({ state: 'visible', timeout });
  await locator.scrollIntoViewIfNeeded().catch(() => {});
  await locator.hover();
  await locator.click();
}

// Explicit wheel scrolling (reading cadence).
async function humanScroll(page, dy = 400, steps = 3, pause = 300) {
  for (let i = 0; i < steps; i++) { await page.mouse.wheel(0, dy); await page.waitForTimeout(pause); }
}

// Find a (possibly cross-origin) frame by URL substring — login widgets often live in iframes.
async function findFrameByUrl(page, substr, { timeout = 40000 } = {}) {
  for (let waited = 0; waited < timeout; waited += 2000) {
    const f = page.frames().find(fr => fr.url().includes(substr));
    if (f) return f;
    await page.waitForTimeout(2000);
  }
  return null;
}

// Dismiss common cookie / welcome overlays so they don't eat clicks.
async function dismissOverlays(page, extraNames = []) {
  const names = [/^(accetta|accetto|accept|allow all|ok|got it|chiudi|close|non mostrare|dismiss)/i, ...extraNames];
  for (const n of names) {
    const b = page.getByRole('button', { name: n }).first();
    if (await b.isVisible().catch(() => false)) { await b.click().catch(() => {}); await page.waitForTimeout(500); }
  }
}

// Detect how an element implements drag: 'html5' (draggable="true") vs 'pointer'.
async function detectDragType(locator) {
  const draggable = await locator.evaluate((el) => {
    let n = el;
    for (let i = 0; i < 4 && n; i++) { if (n.getAttribute && n.getAttribute('draggable') === 'true') return true; n = n.parentElement; }
    return false;
  }).catch(() => false);
  return draggable ? 'html5' : 'pointer';
}

// Watchable drag that WORKS for both DnD models.
// - html5:   synthetic mouse.* does NOT trigger native drag -> dispatch DragEvents sharing one DataTransfer.
// - pointer: mechanical mouse.down/move(steps)/up.
// Both get a floating ghost + dragover-under-cursor so the drag is VISIBLE
// (Chromium paints no drag image for programmatic drags). Returns the detected type.
// Verify the move by observable state afterwards; if html5 didn't move anything, retry source.dragTo(target).
async function visibleDrag(page, source, target, { label = 'item', steps = 30, stepDelay = 70 } = {}) {
  const type = await detectDragType(source);
  const s = await source.boundingBox();
  const d = await target.boundingBox();
  if (!s || !d) throw new Error('visibleDrag: could not resolve source/target bounding boxes');
  const sx = s.x + Math.min(30, s.width / 2), sy = s.y + s.height / 2;
  const dx = d.x + Math.min(40, d.width / 2), dy = d.y + d.height / 2;

  await source.evaluate((src, { lbl, ty }) => {
    const r = src.getBoundingClientRect();
    if (ty === 'html5') {
      const dt = new DataTransfer(); window.__e2eDt = dt;
      src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, composed: true, dataTransfer: dt, clientX: r.x + 20, clientY: r.y + r.height / 2 }));
    }
    src.style.outline = '2px dashed #2563eb'; src.style.opacity = '0.4';
    const g = document.createElement('div'); g.id = '__e2eGhost'; g.textContent = '📄 ' + lbl;
    Object.assign(g.style, { position: 'fixed', left: r.x + 'px', top: r.y + 'px', padding: '6px 12px', font: '600 13px system-ui', color: '#1e3a8a', background: '#dbeafe', border: '1px solid #60a5fa', borderRadius: '8px', boxShadow: '0 8px 24px rgba(0,0,0,.35)', transform: 'rotate(-3deg)', pointerEvents: 'none', zIndex: 2147483647, opacity: '0.95' });
    document.body.appendChild(g);
  }, { lbl: label, ty: type });

  await page.mouse.move(sx, sy, { steps: 8 });
  await page.waitForTimeout(400);
  await page.mouse.down();
  for (let i = 1; i <= steps; i++) {
    const x = sx + (dx - sx) * i / steps, y = sy + (dy - sy) * i / steps;
    await page.mouse.move(x, y);
    await page.evaluate(({ x, y, ty }) => {
      const g = document.getElementById('__e2eGhost'); if (g) { g.style.left = (x + 14) + 'px'; g.style.top = (y - 6) + 'px'; }
      if (ty === 'html5') { const el = document.elementFromPoint(x, y); if (el) el.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, composed: true, dataTransfer: window.__e2eDt, clientX: x, clientY: y })); }
    }, { x, y, ty: type });
    await page.waitForTimeout(stepDelay);
  }
  await target.evaluate((el) => { el.style.outline = '2px solid #16a34a'; el.style.background = '#dcfce7'; }).catch(() => {});
  await page.waitForTimeout(700);
  await page.mouse.up();
  if (type === 'html5') {
    await target.evaluate((el) => {
      const r = el.getBoundingClientRect();
      const o = { bubbles: true, cancelable: true, composed: true, dataTransfer: window.__e2eDt, clientX: r.x + r.width / 2, clientY: r.y + r.height / 2 };
      el.dispatchEvent(new DragEvent('dragenter', o)); el.dispatchEvent(new DragEvent('dragover', o)); el.dispatchEvent(new DragEvent('drop', o));
    });
    await source.evaluate((src) => src.dispatchEvent(new DragEvent('dragend', { bubbles: true, composed: true, dataTransfer: window.__e2eDt }))).catch(() => {});
  }
  await source.evaluate((src) => { src.style.outline = ''; src.style.opacity = ''; }).catch(() => {});
  await page.evaluate(() => { const g = document.getElementById('__e2eGhost'); if (g) g.remove(); }).catch(() => {});
  return type;
}

module.exports = {
  chromium, launch, gotoResilient, humanType, humanClick, humanScroll,
  findFrameByUrl, dismissOverlays, detectDragType, visibleDrag, DEFAULT_VIEWPORT,
};
