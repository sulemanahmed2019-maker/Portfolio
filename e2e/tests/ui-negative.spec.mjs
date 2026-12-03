// Things that must NOT happen: bad input, refused deletes, conflicts, guards, expired sessions.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  test, expect, sandbox, card, openCard, field, fieldWrap, go, modal, modalChoose, toast, save, apiLogin,
} from '../support/fixtures.mjs';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const status = (page) => page.locator('#status');

test('a wrong password shakes the gate and keeps you out', async ({ page }) => {
  await page.goto('/admin/');
  const before = await page.locator('#gateMsg').textContent();
  await page.locator('#gatePass').fill('definitely-not-it');
  await page.locator('#gateForm button[type="submit"]').click();
  await expect(page.locator('#gateMsg')).not.toHaveText(before);
  await expect(page.locator('.gate__card')).toHaveClass(/shake/);
  await expect(page.locator('#app')).toBeHidden();
  await apiLogin(page); // reset the server's failure counter
});

test('an empty password is not even sent', async ({ page }) => {
  await page.goto('/admin/');
  let sent = false;
  page.on('request', (r) => { if (r.url().endsWith('/api/login')) sent = true; });
  await page.locator('#gateForm button[type="submit"]').click();
  await expect(page.locator('#gatePass')).toBeFocused();
  expect(await page.locator('#gatePass').evaluate((el) => el.validity.valueMissing)).toBe(true);
  expect(sent).toBe(false);
  await expect(page.locator('#app')).toBeHidden();
});

test('without a session the dashboard shows only the gate', async ({ page }) => {
  await page.goto('/admin/');
  await expect(page.locator('#gate')).toBeVisible();
  await expect(page.locator('#app')).toBeHidden();
  await expect(page.locator('#nav [data-view]')).toHaveCount(0);
});

test('an expired session sends you back to the gate instead of saving', async ({ app: page }) => {
  await field(card(page, 'Hero'), 'Role line').fill('Edit after the session died');
  await page.context().clearCookies();
  await page.locator('#saveBtn').click();
  await expect(page.locator('#gate')).toBeVisible();
  expect(sandbox.changed()).toEqual([]);
});

test('Save is disabled when nothing changed', async ({ app: page }) => {
  await expect(page.locator('#saveBtn')).toBeDisabled();
  await page.keyboard.press('Control+s');
  await expect(toast(page, 'meh').filter({ hasText: 'Save karne ko kuch nahi' })).toBeVisible();
  expect(sandbox.changed()).toEqual([]);
});

test('undo and redo with nothing to undo just say so', async ({ app: page }) => {
  await page.locator('.page-head h1').click();
  await page.keyboard.press('Control+z');
  await expect(toast(page, 'meh').filter({ hasText: 'Undo karne ko kuch nahi' })).toBeVisible();
  await page.keyboard.press('Control+y');
  await expect(toast(page, 'meh').filter({ hasText: 'Redo bhi khali hai' })).toBeVisible();
  await expect(status(page)).toHaveAttribute('data-state', 'clean');
});

test('emptying a required field is flagged', async ({ app: page }) => {
  const role = field(card(page, 'Hero'), 'Role line');
  await role.fill('');
  const wrap = fieldWrap(card(page, 'Hero'), 'Role line');
  await expect(wrap).toHaveClass(/is-empty/);
  await expect(wrap.locator('.field__err')).toHaveText('🧱 Yahan gap hai. Grout bhar do.');
});

test('invalid email, phone and profile links are refused and not applied', async ({ app: page }) => {
  await go(page, 'site');
  const contact = await openCard(page, 'Contact details');
  const cases = [
    ['Email', 'not-an-email', 'Ye email hai ya mazaak? 🤨'],
    ['Phone', 'call me maybe', 'Phone number me digits bhi hote hain bhai.'],
    ['LinkedIn URL', 'https://example.com/me', 'Must be a linkedin.com link'],
    ['GitHub URL', 'https://gitlab.com/me', 'Must be a github.com link'],
  ];
  for (const [label, value, error] of cases) {
    const input = field(contact, label);
    await input.fill(value);
    await expect(fieldWrap(contact, label).locator('.field__err')).toContainText(error);
  }
  await expect(status(page)).toHaveAttribute('data-state', 'clean');
  await expect(page.locator('#saveBtn')).toBeDisabled();
});

test('cancelling a delete keeps the item', async ({ app: page }) => {
  const runner = await openCard(page, 'Test runner');
  await runner.locator('.item').first().getByTitle('Delete').click();
  await modalChoose(page, 'Nahi bhai, rehne do');
  await expect(runner.locator('.item')).toHaveCount(6);
  await expect(status(page)).toHaveAttribute('data-state', 'clean');
});

test('closing the delete dialog with Escape also keeps the item', async ({ app: page }) => {
  const runner = await openCard(page, 'Test runner');
  await runner.locator('.item').first().getByTitle('Delete').click();
  await expect(modal(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(modal(page)).toBeHidden();
  await expect(runner.locator('.item')).toHaveCount(6);
});

test('the last item of a list cannot be deleted', async ({ app: page }) => {
  const lines = card(page, 'Hero').locator('.list').filter({ hasText: 'Headline lines' });
  for (let n = 3; n > 1; n -= 1) {
    await lines.locator('.item').first().getByTitle('Delete').click();
    await modal(page).locator('.btn--danger').click();
    await expect(lines.locator('.item')).toHaveCount(n - 1);
  }
  await lines.locator('.item').first().getByTitle('Delete').click();
  await expect(modal(page)).toBeHidden();
  await expect(toast(page, 'meh').filter({ hasText: 'Last wala hai bhai' })).toBeVisible();
  await expect(lines.locator('.item')).toHaveCount(1);
});

test('a section holding a hidden easter-egg bug cannot be deleted', async ({ app: page }) => {
  const order = await openCard(page, 'Section order');
  const rows = await order.locator('.sec').count();
  const bugRow = order.locator('.sec').filter({ hasText: 'has a hidden bug' });
  await expect(bugRow).toHaveCount(1);
  await bugRow.getByTitle('Delete section').click();
  await expect(modal(page)).toBeHidden();
  await expect(toast(page, 'bad').filter({ hasText: 'hidden bug' })).toBeVisible();
  await expect(order.locator('.sec')).toHaveCount(rows);
  await expect(status(page)).toHaveAttribute('data-state', 'clean');
});

test('a skill group must keep at least one filter category', async ({ app: page }) => {
  await go(page, 'skills');
  const groups = await openCard(page, 'Skill groups');
  const first = groups.locator('.item').first();
  await first.locator('.item__label').click();
  const manual = first.locator('.cats label').filter({ hasText: /^manual$/ }).locator('input');
  await expect(manual).toBeChecked();
  await manual.uncheck({ force: true }).catch(() => {}); // the app re-checks it
  await expect(toast(page, 'meh').filter({ hasText: 'Kam se kam ek category' })).toBeVisible();
  await expect(manual).toBeChecked();
  await expect(status(page)).toHaveAttribute('data-state', 'clean');
});

test('a project name triggers the guard; backing out saves nothing', async ({ app: page }) => {
  await field(card(page, 'Hero'), 'Role line').fill('Lead tester at Zorblax');
  await page.locator('#saveBtn').click();
  await expect(modal(page)).toContainText('Bhai kya kar raha hai tu?');
  await expect(modal(page)).toContainText('“Zorblax” in index.html');
  await modalChoose(page, 'Theek karta hoon');
  await expect(status(page)).toHaveAttribute('data-state', 'dirty');
  expect(sandbox.read('index.html')).not.toContain('Zorblax');

  // the guard card shows it too
  await go(page, 'site');
  const guard = await openCard(page, 'No-project-names guard');
  await expect(guard.locator('.note.warn')).toContainText('Zorblax');

  // "Save anyway" is a deliberate override
  await page.locator('#saveBtn').click();
  await modalChoose(page, 'Save anyway');
  await expect(status(page)).toHaveAttribute('data-state', 'clean');
  expect(sandbox.read('index.html')).toContain('Lead tester at Zorblax');
});

test('conflict: an outside edit is never silently overwritten, and "Reload" takes it', async ({ app: page }) => {
  await field(card(page, 'Hero'), 'Role line').fill('My dashboard edit');
  const outside = sandbox.read('index.html').replace('</title>', ' · outside edit</title>');
  sandbox.write('index.html', outside);

  await page.locator('#saveBtn').click();
  await expect(modal(page)).toContainText('Rasode mein kaun tha?!');
  expect(sandbox.read('index.html')).toBe(outside); // nothing written yet
  await modalChoose(page, '🔄 Reload newer version');

  await expect(status(page)).toHaveAttribute('data-state', 'clean');
  await expect(field(card(page, 'Hero'), 'Role line')).not.toHaveValue('My dashboard edit');
  expect(sandbox.read('index.html')).toBe(outside);
});

test('conflict: "Keep mine" keeps the edit and only the next save overwrites', async ({ app: page }) => {
  await field(card(page, 'Hero'), 'Role line').fill('My dashboard edit');
  const outside = sandbox.read('index.html').replace('</title>', ' · outside edit</title>');
  sandbox.write('index.html', outside);

  await page.locator('#saveBtn').click();
  await modalChoose(page, '✋ Keep mine');
  await expect(status(page)).toHaveAttribute('data-state', 'dirty');
  await expect(field(card(page, 'Hero'), 'Role line')).toHaveValue('My dashboard edit');
  expect(sandbox.read('index.html')).toBe(outside);

  await save(page);
  expect(sandbox.read('index.html')).toContain('My dashboard edit');
});

test('a disk change on a page with unsaved edits is not auto-loaded', async ({ app: page }) => {
  await field(card(page, 'Hero'), 'Role line').fill('Unsaved here');
  sandbox.write('index.html', sandbox.read('index.html').replace('</title>', ' · elsewhere</title>'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(toast(page, 'bad').filter({ hasText: 'changed on disk AND here' })).toBeVisible();
  await expect(field(card(page, 'Hero'), 'Role line')).toHaveValue('Unsaved here');
});

test('uploading a fake PNG is rejected and the file stays the same', async ({ app: page }) => {
  const before = sandbox.readBuf('favicon-16.png');
  await go(page, 'assets');
  const asset = page.locator('.asset').filter({ hasText: 'favicon-16.png' });
  await asset.locator('input[type="file"]').setInputFiles(path.join(FIXTURES, 'not-really.png'));
  await modalChoose(page, 'Replace karo');
  await expect(toast(page, 'bad').filter({ hasText: 'not a real PNG file' })).toBeVisible();
  expect(sandbox.readBuf('favicon-16.png').equals(before)).toBe(true);
  expect(sandbox.backups()).toEqual([]);
});

test('cancelling an upload sends nothing', async ({ app: page }) => {
  let sent = false;
  page.on('request', (r) => { if (r.url().endsWith('/api/asset')) sent = true; });
  await go(page, 'assets');
  const asset = page.locator('.asset').filter({ hasText: 'favicon-16.png' });
  await asset.locator('input[type="file"]').setInputFiles(path.join(FIXTURES, 'pixel.png'));
  await modalChoose(page, 'Cancel');
  expect(sent).toBe(false);
  expect(sandbox.changed()).toEqual([]);
});

test('logging out with unsaved edits asks first, and "Ruko" keeps you in', async ({ app: page }) => {
  await field(card(page, 'Hero'), 'Role line').fill('Do not lose me');
  await page.locator('#logoutBtn').click();
  await expect(modal(page)).toContainText('Unsaved changes hain');
  await modalChoose(page, 'Ruko');
  await expect(page.locator('#app')).toBeVisible();
  await expect(field(card(page, 'Hero'), 'Role line')).toHaveValue('Do not lose me');
});

test('Ship is disabled with nothing to ship, and while edits are unsaved', async ({ app: page }) => {
  await go(page, 'ship');
  await expect(page.locator('.ship-files')).toContainText('Khali haath');
  await expect(page.locator('.big-ship')).toBeDisabled();

  await go(page, 'home');
  await field(card(page, 'Hero'), 'Role line').fill('Not saved yet');
  await go(page, 'ship');
  await expect(page.locator('#panel .note.warn')).toContainText('Unsaved in the dashboard: index.html');
  await expect(page.locator('.big-ship')).toBeDisabled();
  expect(sandbox.remoteGit('rev-parse', 'main')).toBe(sandbox.base);
});

test('cancelling Ship pushes nothing', async ({ app: page }) => {
  await field(card(page, 'Hero'), 'Role line').fill('Saved but not shipped');
  await save(page);
  await go(page, 'ship');
  await page.locator('.big-ship').click();
  await modalChoose(page, 'Abhi nahi');
  expect(sandbox.remoteGit('rev-parse', 'main')).toBe(sandbox.base);
  expect(sandbox.changed()).toEqual(['index.html']);
});
