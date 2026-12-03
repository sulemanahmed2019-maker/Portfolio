// Happy paths through the dashboard UI, against the local server and a sandbox repo.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  test, expect, sandbox, card, openCard, field, go, modalChoose, toast, save, fileInPreview, call, apiLogin, openApp,
} from '../support/fixtures.mjs';
import { PASSWORD } from '../support/constants.mjs';

const FIXTURES = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'fixtures');
const visibleText = (html) => html.replace(/<script[\s\S]*?<\/script>/g, '');

test('logs in through the gate and loads every page with a clean round-trip', async ({ page }) => {
  await page.goto('/admin/');
  await expect(page.locator('#gate')).toBeVisible();
  await expect(page.locator('.gate__fine')).toContainText('Local only');
  await page.locator('#gatePass').fill(PASSWORD);
  await page.locator('#gateForm button[type="submit"]').click();
  await expect(page.locator('#app')).toBeVisible();
  await expect(page.locator('#gate')).toBeHidden();
  await expect(toast(page, 'good').filter({ hasText: 'round-trip check passed' })).toBeVisible();
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'clean');
  await expect(page.locator('#saveBtn')).toBeDisabled();
});

test('every view opens, and no page is read-only', async ({ app: page }) => {
  for (const view of ['home', 'about', 'skills', 'contact', '404']) {
    await go(page, view);
    await expect(page.locator(`#nav [data-view="${view}"]`)).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('#panel .page-head h1')).toBeVisible();
    await expect(page.locator('#panel .card').first()).toBeVisible();
    await expect(page.locator('#panel .readonly')).toHaveCount(0);
  }
  await go(page, 'site');
  await expect(page.locator('#panel .card')).toHaveCount(5);
  await go(page, 'assets');
  await expect(page.locator('#panel .asset')).toHaveCount(7);
  await go(page, 'ship');
  await expect(page.locator('#panel .ship-files')).toContainText('Khali haath');
});

test('editing a field shows dirty state and live preview, and Save writes exactly that change', async ({ app: page }) => {
  const hero = card(page, 'Hero');
  await field(hero, 'Status pill').fill('Now testing admin dashboards');

  await expect(page.locator('#status')).toHaveAttribute('data-state', 'dirty');
  await expect(page.locator('#status')).toContainText('1 page unsaved');
  await expect(page.locator('#nav [data-view="home"] .dot')).toBeVisible();
  await expect(hero.locator('.dirty-tag')).toBeVisible();
  await expect(page.locator('#saveBtn')).toBeEnabled();
  await expect(fileInPreview(page).locator('.status-pill')).toContainText('Now testing admin dashboards');

  await save(page);
  await expect(toast(page, 'good').last()).toBeVisible();
  await expect(page.locator('#nav [data-view="home"] .dot')).toBeHidden();
  await expect(page.locator('#saveBtn')).toBeDisabled();
  expect(sandbox.read('index.html')).toContain('Now testing admin dashboards</p>');
  expect(sandbox.diffLines('index.html')).toBe(2); // one line out, one line in: nothing else touched
  expect(sandbox.changed()).toEqual(['index.html']);
  expect(sandbox.backups().some((b) => b.endsWith('__index.html'))).toBe(true);
});

test('Ctrl+S saves', async ({ app: page }) => {
  await field(card(page, 'Hero'), 'Role line').fill('QA Engineer · saved with the keyboard');
  await page.keyboard.press('Control+s');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'clean');
  expect(sandbox.read('index.html')).toContain('QA Engineer · saved with the keyboard');
});

test('undo and redo walk the edit history', async ({ app: page }) => {
  const role = () => field(card(page, 'Hero'), 'Role line');
  const original = await role().inputValue();
  await role().fill('Changed role');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'dirty');

  await page.locator('#undoBtn').click();
  await expect(role()).toHaveValue(original);
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'clean');

  await page.locator('#redoBtn').click();
  await expect(role()).toHaveValue('Changed role');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'dirty');
});

test('typing the original value back makes the page clean again', async ({ app: page }) => {
  const role = field(card(page, 'Hero'), 'Role line');
  const original = await role.inputValue();
  await role.fill('Something else');
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'dirty');
  await role.fill(original);
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'clean');
  await expect(page.locator('#saveBtn')).toBeDisabled();
});

test('list items can be reordered, deleted and added, and the file follows', async ({ app: page }) => {
  const runner = await openCard(page, 'Test runner');
  const items = runner.locator('.item');
  await expect(items).toHaveCount(6);

  // move the first check down one place
  await items.nth(0).getByTitle('Move down').click();
  // delete the last check, confirming in the modal
  await items.nth(5).getByTitle('Delete').click();
  await modalChoose(page, 'Haan, uda do 💥');
  await expect(items).toHaveCount(5);
  // add a new one at the end
  await runner.getByRole('button', { name: '➕ Add check' }).click();
  await expect(items).toHaveCount(6);

  await save(page);
  const html = sandbox.read('index.html');
  const checks = [...html.matchAll(/runner__name"><b>([^<]*)<\/b>([^<]*)/g)].map((m) => `${m[1]}${m[2]}`.replace(/\s+/g, ' ').trim());
  expect(checks).toEqual([
    'manual › exploratory &amp; cross-platform',
    'manual › functional &amp; regression',
    'automation › playwright (typescript)',
    'api › postman request/response',
    'ai › rag/llm hallucination checks',
    'ai › rag/llm hallucination checks',
  ]);
  expect(html).not.toContain('sdlc / stlc / defect tracking');
});

test('duplicating an item can be undone', async ({ app: page }) => {
  const runner = await openCard(page, 'Test runner');
  await runner.locator('.item').nth(1).getByTitle('Duplicate').click();
  await expect(runner.locator('.item')).toHaveCount(7);
  await page.locator('#undoBtn').click();
  await expect(runner.locator('.item')).toHaveCount(6);
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'clean');
});

test('a new tool chip lands in both marquee groups', async ({ app: page }) => {
  const marquee = await openCard(page, 'Tool marquee');
  await marquee.locator('.chips__add').fill('Vitest');
  await marquee.locator('.chips__add').press('Enter');
  await expect(marquee.locator('.chip input').last()).toHaveValue('Vitest');
  await save(page);
  expect(sandbox.read('index.html').match(/>Vitest</g)).toHaveLength(2);
});

test('sections can be reordered and the "01 /" labels renumber', async ({ app: page }) => {
  const order = await openCard(page, 'Section order');
  const glance = order.locator('.sec').filter({ hasText: 'At a glance' });
  await glance.getByRole('button', { name: '↓' }).click();
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'dirty');
  await save(page);
  const html = sandbox.read('index.html');
  expect(html).toContain('01 / What I do');
  expect(html).toContain('02 / At a glance');
  expect(html.indexOf('id="do-title"')).toBeLessThan(html.indexOf('id="glance-title"'));
});

test('site-wide brand initials change on every page in one save', async ({ app: page }) => {
  await go(page, 'site');
  const brand = await openCard(page, 'Brand');
  await field(brand, 'Logo initials').fill('QA');
  await expect(page.locator('#status')).toContainText('4 pages unsaved');
  await save(page);
  for (const f of ['index.html', 'about.html', 'skills.html', 'contact.html']) {
    expect(sandbox.read(f), f).toContain('class="brand__mark" aria-hidden="true">QA<');
  }
  expect(sandbox.changed()).toEqual(['about.html', 'contact.html', 'index.html', 'skills.html']);
});

test('find & replace everywhere counts, confirms and replaces', async ({ app: page }) => {
  await go(page, 'site');
  const fr = await openCard(page, 'Find & replace everywhere');
  await fr.getByPlaceholder('Find…').fill('Software QA Engineer');
  await fr.getByPlaceholder('Replace with…').fill('Software Quality Engineer');
  await expect(fr.locator('.note').last()).toContainText('Kitne aadmi the?');
  await expect(fr.locator('.note').last()).toContainText('index.html');
  await fr.getByRole('button', { name: '🔁 Replace everywhere' }).click();
  await modalChoose(page, 'Sab badal do');
  await expect(toast(page, 'good').filter({ hasText: 'Fanum tax collected' })).toBeVisible();
  await save(page);
  for (const f of ['index.html', 'about.html']) {
    const html = sandbox.read(f);
    expect(html, f).toContain('Software Quality Engineer');
    expect(visibleText(html), f).not.toContain('Software QA Engineer');
  }
});

test('uploading a real PNG replaces the asset', async ({ app: page }) => {
  await go(page, 'assets');
  const asset = page.locator('.asset').filter({ hasText: 'favicon-16.png' });
  await asset.locator('input[type="file"]').setInputFiles(path.join(FIXTURES, 'pixel.png'));
  await modalChoose(page, 'Replace karo');
  await expect(toast(page, 'good').filter({ hasText: 'Image replaced' })).toBeVisible();
  expect(sandbox.readBuf('favicon-16.png').length).toBe(70);
  expect(sandbox.changed()).toEqual(['favicon-16.png']);
});

test('ship commits and pushes the saved change to the remote', async ({ app: page }) => {
  await field(card(page, 'Hero'), 'Status pill').fill('Shipped from the e2e suite');
  await save(page);
  await expect(page.locator('#nav [data-view="ship"] .dot')).toHaveText('1');
  await page.locator('#shipBtn').click();
  await expect(page.locator('.ship-files')).toContainText('index.html');
  await page.locator('#panel .field input').last().fill('E2E: ship from the UI');
  await page.locator('.big-ship').click();
  await page.locator('#modal').getByRole('button', { name: 'Deploy denge 🚀' }).click();
  // a "huss huss huss" progress dialog runs while pushing, then the success dialog
  await modalChoose(page, 'Theek hai boss 🤝');
  expect(sandbox.remoteGit('log', '-1', '--format=%s', 'main')).toBe('E2E: ship from the UI');
  expect(sandbox.remoteGit('show', 'main:index.html')).toContain('Shipped from the e2e suite');
  await expect(page.locator('#nav [data-view="ship"] .dot')).toBeHidden();
});

test('log out returns to the gate and the session stops working', async ({ app: page }) => {
  await page.locator('#logoutBtn').click();
  await expect(page.locator('#gate')).toBeVisible();
  await expect(page.locator('#app')).toBeHidden();
  expect((await call(page, 'GET', '/api/state')).status).toBe(401);
});

test('preview can be hidden and switched to mobile size', async ({ app: page }) => {
  await page.locator('[data-device="mobile"]').click();
  await expect(page.locator('#stage')).toHaveClass(/\bmobile\b/);
  await page.locator('[data-device="desktop"]').click();
  await expect(page.locator('#stage')).not.toHaveClass(/\bmobile\b/);

  await page.locator('#previewBtn').click();
  await expect(page.locator('.work')).toHaveClass(/no-preview/);
  await expect(page.locator('#previewBtn')).toHaveAttribute('aria-pressed', 'false');
  await page.locator('#previewBtn').click();
  await expect(page.locator('.work')).not.toHaveClass(/no-preview/);
});

test('clicking a link in the preview switches to that page', async ({ app: page }) => {
  await fileInPreview(page).locator('a[href^="about"]').filter({ visible: true }).first().click();
  await expect(page.locator('#nav [data-view="about"]')).toHaveAttribute('aria-current', 'page');
});

test('typing "tung" turns on brainrot mode, and the button turns it off', async ({ app: page }) => {
  await page.locator('.page-head h1').click();
  await page.keyboard.type('tung');
  await expect(page.locator('body')).toHaveClass(/brainrot/);
  await expect(page.locator('#brainrotBtn')).toContainText('ON');
  await page.locator('#brainrotBtn').click();
  await expect(page.locator('body')).not.toHaveClass(/brainrot/);
});

test('a change on disk is picked up when the tab regains focus', async ({ app: page }) => {
  sandbox.write('about.html', sandbox.read('about.html').replace('</title>', ' · Synced</title>'));
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await expect(toast(page).filter({ hasText: 'about.html changed on disk' })).toBeVisible();
  await go(page, 'about');
  const meta = await openCard(page, 'Search & share preview');
  await expect(field(meta, 'Browser tab title')).toHaveValue(/Synced$/);
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'clean');
});

test('a fresh login after logout works', async ({ page }) => {
  await apiLogin(page);
  await openApp(page);
  await page.locator('#logoutBtn').click();
  await expect(page.locator('#gate')).toBeVisible();
  await apiLogin(page);
  await openApp(page);
});
