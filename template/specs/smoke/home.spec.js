// @covers ^/$
// Generic smoke test — works on almost any web app out of the box.
// It's the starting point; add real flows under specs/ (see EXAMPLE.auth.spec.js).
const { test, expect } = require('@playwright/test');

test.describe('Smoke · home', () => {
  test('home page loads and renders without console errors', async ({ page }) => {
    const consoleErrors = [];
    page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));
    page.on('pageerror', (e) => consoleErrors.push('PAGEERROR: ' + e.message));

    const resp = await page.goto('/', { waitUntil: 'domcontentloaded' });
    expect(resp?.status(), 'GET / should be < 400').toBeLessThan(400);

    // Something rendered (body has content).
    await expect(page.locator('body')).toBeVisible();
    const text = (await page.locator('body').innerText()).trim();
    expect(text.length, 'page should render visible content').toBeGreaterThan(0);

    expect(consoleErrors, `console errors: ${consoleErrors.join(' | ')}`).toHaveLength(0);
  });
});
