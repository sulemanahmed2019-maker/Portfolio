// Read-only smoke checks against the deployed dashboard (GC_HOSTED_URL,
// default https://grout-control.vercel.app).
//
// Never save or upload here: on the hosted dashboard every save is a live commit
// to main. The one logged-in check only runs when GC_HOSTED_PASSWORD is set
// (a GitHub Actions secret), and it only reads.
import { test, expect } from '@playwright/test';

const base = () => test.info().project.use.baseURL;

test.describe('hosted dashboard (read-only)', () => {
  test('serves the gate with the hosted hint, locked down by headers', async ({ page }) => {
    const res = await page.goto('/');
    expect(res.status()).toBe(200);
    const h = res.headers();
    expect(h['x-robots-tag']).toMatch(/noindex/);
    expect(h['x-frame-options']).toBe('DENY');
    await expect(page.locator('#gate')).toBeVisible();
    await expect(page.locator('.gate__fine')).toContainText('Hosted on Vercel');
    await expect(page.locator('#app')).toBeHidden();
  });

  test('the API needs a login', async ({ request }) => {
    for (const p of ['/api/state', '/api/git']) {
      const r = await request.get(p);
      expect(r.status(), p).toBe(401);
      expect(await r.json()).toEqual({ error: 'login' });
    }
  });

  test('a wrong password is rejected and sets no cookie', async ({ request }) => {
    const r = await request.post('/api/login', { data: { password: 'definitely-not-the-password' }, headers: { Origin: base() } });
    expect(r.status()).toBe(401);
    expect(r.headers()['set-cookie']).toBeUndefined();
  });

  test('cross-site and origin-less writes are refused', async ({ request }) => {
    const evil = await request.post('/api/save', { data: { changes: [] }, headers: { Origin: 'https://evil.example' } });
    expect(evil.status()).toBe(403);
    const none = await request.post('/api/login', { data: { password: 'x' } });
    expect(none.status()).toBe(403);
  });

  test('server code and secrets are not served', async ({ request }) => {
    for (const p of ['/server.mjs', '/.env', '/.env.hosted', '/api/handler.js', '/lib/shared.mjs', '/banned-words.local.txt']) {
      const r = await request.get(p);
      expect(r.status(), p).not.toBe(200);
      expect(await r.text()).not.toMatch(/ADMIN_PASSWORD=|GITHUB_TOKEN=|SESSION_SECRET=/);
    }
  });

  test('logged in: pages load and Deploys lists commits (read-only)', async ({ page }) => {
    test.skip(!process.env.GC_HOSTED_PASSWORD, 'Set the GC_HOSTED_PASSWORD secret to run the logged-in hosted check.');
    await page.goto('/');
    await page.locator('#gatePass').fill(process.env.GC_HOSTED_PASSWORD);
    await page.locator('#gateForm button[type="submit"]').click();
    await expect(page.locator('#app')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#panel .readonly')).toHaveCount(0);
    await expect(page.locator('#saveBtn')).toBeDisabled();
    await page.locator('#nav [data-view="ship"]').click();
    await expect(page.locator('.deploys .deploy').first()).toBeVisible({ timeout: 20_000 });
    await page.locator('#logoutBtn').click();
    await expect(page.locator('#gate')).toBeVisible();
  });
});
