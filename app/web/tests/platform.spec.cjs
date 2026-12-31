const { createRequire } = require('node:module');
const path = require('node:path');
const fromTools = createRequire(path.join(process.env.ASEC_WEB_TOOLCHAIN || path.join(__dirname, '..'), 'package.json'));
const { test, expect } = fromTools('@playwright/test');

async function mockApi(page, role, { signedIn = true } = {}) {
  const binding = 'synthetic-session-binding';
  await page.route(/\/(?:me(?:\/.*)?|auth\/.*|dashboard\/.*|verticals|notifications|tasks(?:\/.*)?)$/, async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === '/me') {
      await route.fulfill(signedIn ? {
        json: { person: { id: 3, name: 'Test Person', role, vertical_ids: [1],
          discord_linked: true, phone: '+911234567890' } },
        headers: { 'x-asec-session': binding },
      } : { status: 401, json: { error: { code: 'UNAUTHENTICATED' } } });
    } else if (pathname === '/me/consent') {
      await route.fulfill({ json: { required_version: null, accepted_version: null, accepted_at: null } });
    } else if (pathname === '/auth/logout') {
      expect(route.request().headers()['x-asec-session']).toBe(binding);
      signedIn = false;
      await route.fulfill({ status: 204 });
    } else {
      await route.fulfill({ json: { tasks: [], notifications: [], verticals: [] } });
    }
  });
}

for (const [role, tabs] of Object.entries({
  Admin: ['System', 'Inbox'],
  FC: ['Tasks', 'Team', 'Overview', 'Inbox'],
  FCO: ['Tasks', 'Team', 'Overview', 'Inbox'],
  Head: ['Tasks', 'Team', 'Overview', 'Inbox'],
  AH: ['Tasks', 'Team', 'Inbox'],
  Volunteer: ['Tasks', 'Inbox'],
})) {
  test(`${role} restores its authorized workspace`, async ({ page }) => {
    await mockApi(page, role);
    await page.goto('/app/');
    const navigation = page.getByRole('tablist', { name: 'Main navigation' });
    await expect(navigation.getByRole('tab')).toHaveText(tabs);
  });
}

test('appearance, browser Back and logout survive navigation', async ({ page }) => {
  await mockApi(page, 'Volunteer');
  await page.goto('/app/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(page).toHaveURL(/\/settings$/);
  await page.getByRole('button', { name: 'Appearance', exact: true }).click();
  await expect(page).toHaveURL(/\/appearance$/);
  for (const theme of ['Isekai Shift', 'ASEC Classic', 'Circuit']) {
    const choice = page.getByRole('radio', { name: theme, exact: true });
    await choice.click();
    await expect(choice).toHaveAttribute('aria-checked', 'true');
  }
  await page.goBack();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
});

test('Google button starts the same-origin provider handoff', async ({ page }) => {
  await page.route('https://accounts.google.com/**', (route) => route.fulfill({ body: 'Synthetic Google sign-in' }));
  await page.goto('/app/');
  const started = page.waitForResponse('**/app/auth/google/start');
  const handoff = page.waitForRequest('https://accounts.google.com/**');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
  const response = await started;
  expect(response.ok()).toBe(true);
  expect(response.request().method()).toBe('POST');
  expect((await handoff).isNavigationRequest()).toBe(true);
});

test('a waiting service worker activates after user confirmation', async ({ page, request }) => {
  await mockApi(page, 'Volunteer', { signedIn: false });
  await page.goto('/app/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  expect((await request.post('/update-fixture')).status()).toBe(204);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
  });
  const update = page.getByRole('button', { name: 'Reload to update' });
  await expect(update).toBeVisible();
  await update.click();
  await expect(update).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
});

test('installed worker caches shell and reports offline', async ({ page, context, browserName }) => {
  await mockApi(page, 'Volunteer', { signedIn: false });
  await page.goto('/app/');
  await expect(page.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  await expect(page.getByRole('status')).toContainText('Offline');
  const cached = await page.evaluate(async () => {
    const names = await caches.keys();
    const cache = await caches.open(names.find((name) => name.startsWith('asec-shell:')));
    return (await cache.keys()).map((request) => new URL(request.url).pathname);
  });
  expect(cached.some((value) => value.startsWith('/app/assets/shell-'))).toBe(true);
  expect(cached).toEqual(expect.arrayContaining([
    '/app/icon-192.png', '/app/icon-512.png', '/app/manifest.webmanifest',
  ]));
  expect(cached.every((value) => value.startsWith('/app/'))).toBe(true);
  if (browserName === 'chromium') {
    await page.goto('/app/settings');
    await expect(page.locator('#root')).toBeVisible();
  }
  await context.setOffline(false);
  await expect(page.getByText('Offline. Changes require a connection.')).toHaveCount(0);
});
