import { test as base, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { resetSandbox, git } from './sandbox.mjs';
import { PASSWORD, PORT } from './constants.mjs';

export const ORIGIN = `http://127.0.0.1:${PORT}`;

/** Files and git in the sandbox repo the server is editing. */
export const sandbox = {
  get work() { return process.env.GC_SANDBOX; },
  get remote() { return process.env.GC_REMOTE; },
  get base() { return process.env.GC_BASE; },
  read: (rel) => fs.readFileSync(path.join(process.env.GC_SANDBOX, rel), 'utf8'),
  readBuf: (rel) => fs.readFileSync(path.join(process.env.GC_SANDBOX, rel)),
  write: (rel, data) => fs.writeFileSync(path.join(process.env.GC_SANDBOX, rel), data),
  git: (...args) => git(process.env.GC_SANDBOX, ...args),
  remoteGit: (...args) => git(process.env.GC_REMOTE, ...args),
  backups: () => {
    const dir = path.join(process.env.GC_SANDBOX, 'admin', '.backups');
    return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
  },
  /** Tracked files with changes in the working tree, sorted. */
  changed: () => git(process.env.GC_SANDBOX, 'diff', '--name-only').split('\n').filter(Boolean).sort(),
  /** Lines added + removed in the working tree for one file. */
  diffLines: (rel) => {
    const out = git(process.env.GC_SANDBOX, 'diff', '--numstat', '--', rel);
    if (!out) return 0;
    const [a, d] = out.split(/\s+/);
    return Number(a) + Number(d);
  },
};

export const test = base.extend({
  // Every local test starts from the same pristine repo and remote.
  resetRepo: [async ({}, use) => {
    resetSandbox({ work: sandbox.work, base: sandbox.base });
    await use();
  }, { auto: true }],

  /** A page that is already logged in and showing the dashboard. */
  app: async ({ page }, use) => {
    await apiLogin(page);
    await openApp(page);
    await use(page);
  },
});
export { expect };

export async function apiLogin(page, password = PASSWORD) {
  const r = await page.context().request.post('/api/login', { data: { password }, headers: { Origin: ORIGIN } });
  expect(r.status()).toBe(200);
}

export async function openApp(page) {
  await page.goto('/admin/');
  await expect(page.locator('#app')).toBeVisible();
  await expect(page.locator('#nav [data-view="home"]')).toBeVisible();
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'clean');
}

// ---------- UI helpers ----------
export const card = (page, title) => page.locator(`article.card[data-card="${title}"]`);

export async function openCard(page, title) {
  const c = card(page, title);
  if (!(await c.evaluate((el) => el.classList.contains('open')))) await c.locator('.card__head').click();
  await expect(c).toHaveClass(/\bopen\b/);
  return c;
}

/** The input/textarea of a labelled field inside a scope. */
export const fieldWrap = (scope, label) => scope.locator('.field').filter({ has: scope.page().locator('label', { hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`) }) }).first();
export const field = (scope, label) => fieldWrap(scope, label).locator('input, textarea').first();

export const go = (page, view) => page.locator(`#nav [data-view="${view}"]`).click();

export const modal = (page) => page.locator('#modal');
export async function modalChoose(page, name) {
  const m = modal(page);
  await expect(m).toBeVisible();
  await m.getByRole('button', { name }).click();
  await expect(m).toBeHidden();
}

export const toast = (page, kind) => page.locator(`#toasts .toast${kind ? `.${kind}` : ''}`);

export async function save(page) {
  await page.locator('#saveBtn').click();
  await expect(page.locator('#status')).toHaveAttribute('data-state', 'clean');
}

export const fileInPreview = (page) => page.frameLocator('#frame');

/** Raw API call from inside the browser context (cookies included). */
export async function call(page, method, url, body, headers = {}) {
  const r = await page.context().request.fetch(url, {
    method,
    headers: { Origin: ORIGIN, ...headers },
    ...(body !== undefined ? { data: body } : {}),
    maxRedirects: 0,
  });
  let json = null;
  try { json = await r.json(); } catch { /* not json */ }
  return { status: r.status(), json, headers: r.headers() };
}
