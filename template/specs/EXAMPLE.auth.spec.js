// @covers /login
// EXAMPLE flow — copy this pattern for your real journeys.
// 1. Configure creds.login selectors in e2e/e2e.config.json.
// 2. Provide E2E_USER / E2E_PASS.
// 3. Delete the `test.skip` line below to enable it.
const { test, expect } = require('@playwright/test');
const { login, resolveCreds } = require('../fixtures/auth');

test.describe('Example · sign in', () => {
  test('signs in and reaches the post-login page', async ({ page }) => {
    test.skip(true, 'EXAMPLE — configure creds.login in e2e.config.json, then remove this line');

    const { user, pass } = resolveCreds();
    test.skip(!user || !pass, 'set E2E_USER / E2E_PASS');

    const consoleErrors = [];
    page.on('console', (m) => m.type() === 'error' && consoleErrors.push(m.text()));

    await login(page); // uses creds.login selectors + successUrl from config

    // Assert an observable outcome (edit for your app):
    // await expect(page.locator('.user-menu')).toBeVisible();
    expect(consoleErrors, `console errors: ${consoleErrors.join(' | ')}`).toHaveLength(0);
  });
});
