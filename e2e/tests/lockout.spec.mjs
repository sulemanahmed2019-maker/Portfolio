// Brute-force protection. Runs on its own server instance so the lockout
// never blocks the other tests.
import { test, expect, sandbox } from '../support/fixtures.mjs';
import { startServer } from '../support/sandbox.mjs';
import { LOCKOUT_PORT, PASSWORD } from '../support/constants.mjs';

const URL = `http://127.0.0.1:${LOCKOUT_PORT}`;
let stop;

test.describe.configure({ mode: 'serial', retries: 0 });
test.beforeAll(async () => { stop = await startServer(sandbox.work, LOCKOUT_PORT); });
test.afterAll(async () => { await stop?.(); });

const login = (request, password) => request.post(`${URL}/api/login`, { data: { password }, headers: { Origin: URL } });

test('a correct login resets the failure counter', async ({ request }) => {
  for (let i = 0; i < 4; i += 1) expect((await login(request, `wrong-${i}`)).status()).toBe(401);
  expect((await login(request, PASSWORD)).status()).toBe(200);
  // counter is back at 0: four more misses still are not a lockout
  for (let i = 0; i < 4; i += 1) expect((await login(request, `wrong-again-${i}`)).status()).toBe(401);
  expect((await login(request, PASSWORD)).status()).toBe(200);
});

test('five wrong passwords lock the gate, even for the right password', async ({ request, page }) => {
  for (let i = 0; i < 5; i += 1) expect((await login(request, `nope-${i}`)).status()).toBe(401);
  const locked = await login(request, PASSWORD);
  expect(locked.status()).toBe(429);
  const body = await locked.json();
  expect(body.error).toBe('cooldown');
  expect(body.wait).toBeGreaterThan(0);

  // and the UI tells you to wait instead of saying "wrong password"
  await page.goto(`${URL}/admin/`);
  await page.locator('#gatePass').fill(PASSWORD);
  await page.locator('#gateForm button[type="submit"]').click();
  await expect(page.locator('#gateMsg')).toContainText(/ruko, phir try karo/);
  await expect(page.locator('#app')).toBeHidden();
});
