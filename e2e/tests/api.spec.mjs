// The local admin API: auth, guards and validation. No browser UI involved.
import { test, expect, apiLogin, call, sandbox, ORIGIN } from '../support/fixtures.mjs';
import { PORT } from '../support/constants.mjs';
import http from 'node:http';

const state = async (page) => (await call(page, 'GET', '/api/state')).json;

/** Plain HTTP so we can send a wrong Host header (browsers won't let us). */
function raw({ path, method = 'GET', headers = {}, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path, method, headers }, (res) => {
      let data = '';
      res.on('data', (d) => { data += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: data, headers: res.headers }));
    });
    req.on('error', reject);
    if (body) req.write(body);
    req.end();
  });
}

test.describe('API happy path', () => {
  test('login, read state, save one page, git status, diff and logout', async ({ page }) => {
    await apiLogin(page);
    const s = await state(page);
    expect(s.mode).toBe('local');
    expect(Object.keys(s.pages).sort()).toEqual(['404.html', 'about.html', 'contact.html', 'index.html', 'skills.html']);
    expect(s.banned).toEqual(['Zorblax']);
    expect(s.git.branch).toBe('main');
    expect(s.git.changed).toEqual([]);

    const p = s.pages['404.html'];
    const text = p.text.replace('</title>', ' (edited)</title>');
    const r = await call(page, 'POST', '/api/save', { changes: [{ file: '404.html', text, baseSha: p.sha }] });
    expect(r.status).toBe(200);
    expect(r.json.saved['404.html']).toMatch(/^[0-9a-f]{64}$/);
    expect(r.json.git.changed).toEqual(['404.html']);
    expect(sandbox.read('404.html')).toContain('(edited)</title>');
    expect(sandbox.backups().some((b) => b.endsWith('__404.html'))).toBe(true);

    const d = await call(page, 'GET', '/api/diff');
    expect(d.json.stat).toContain('404.html');

    expect((await call(page, 'POST', '/api/logout', {})).status).toBe(200);
    expect((await call(page, 'GET', '/api/state')).status).toBe(401);
  });

  test('ship commits only content files and pushes to the remote', async ({ page }) => {
    await apiLogin(page);
    const s = await state(page);
    const p = s.pages['about.html'];
    await call(page, 'POST', '/api/save', { changes: [{ file: 'about.html', text: `${p.text}<!-- shipped -->\n`, baseSha: p.sha }] });
    sandbox.write('scratch-not-content.txt', 'must not be committed');
    const r = await call(page, 'POST', '/api/ship', { message: 'E2E ship test' });
    expect(r.status).toBe(200);
    expect(r.json.git.changed).toEqual([]);
    expect(sandbox.remoteGit('log', '-1', '--format=%s', 'main')).toBe('E2E ship test');
    expect(sandbox.remoteGit('show', '--name-only', '--format=', 'main')).toBe('about.html');
  });

  test('a valid PNG upload replaces the asset and keeps a backup', async ({ page }) => {
    await apiLogin(page);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const r = await call(page, 'POST', '/api/asset', { name: 'favicon-16.png', data: png.toString('base64') });
    expect(r.status).toBe(200);
    expect(sandbox.readBuf('favicon-16.png').equals(png)).toBe(true);
    expect(sandbox.backups().some((b) => b.endsWith('__favicon-16.png'))).toBe(true);
  });
});

test.describe('API negative scenarios', () => {
  test('every API route needs a login', async ({ page }) => {
    for (const [method, url] of [['GET', '/api/state'], ['GET', '/api/git'], ['GET', '/api/diff'], ['POST', '/api/save'], ['POST', '/api/asset'], ['POST', '/api/ship']]) {
      const r = await call(page, method, url, method === 'POST' ? {} : undefined);
      expect(r.status, `${method} ${url}`).toBe(401);
      expect(r.json).toEqual({ error: 'login' });
    }
  });

  test('wrong, empty and missing passwords are rejected', async ({ page }) => {
    for (const data of [{ password: 'nope' }, { password: '' }, {}]) {
      const r = await call(page, 'POST', '/api/login', data);
      expect(r.status).toBe(401);
      expect(r.json).toEqual({ error: 'wrong' });
      expect(r.headers['set-cookie']).toBeUndefined();
    }
    await apiLogin(page); // a success resets the failure counter for later tests
  });

  test('a forged session cookie is rejected', async ({ page }) => {
    const r = await call(page, 'GET', '/api/state', undefined, { Cookie: 'gc_sid=deadbeef' });
    expect(r.status).toBe(401);
  });

  test('requests from another origin, or with no origin, are refused (CSRF)', async ({ page }) => {
    await apiLogin(page);
    const evil = await call(page, 'POST', '/api/save', { changes: [] }, { Origin: 'https://evil.example' });
    expect(evil.status).toBe(403);
    const none = await raw({ path: '/api/logout', method: 'POST', headers: { Host: `127.0.0.1:${PORT}` } });
    expect(none.status).toBe(403);
  });

  test('a wrong Host header is refused (DNS rebinding)', async () => {
    const r = await raw({ path: '/admin/', headers: { Host: 'evil.example' } });
    expect(r.status).toBe(421);
  });

  test('save rejects empty, unknown, traversal and malformed requests', async ({ page }) => {
    await apiLogin(page);
    expect((await call(page, 'POST', '/api/save', { changes: [] })).json).toEqual({ error: 'Nothing to save' });
    expect((await call(page, 'POST', '/api/save', {})).status).toBe(400);
    for (const file of ['README.md', '../secret.html', 'admin/server.mjs', 'admin/.env']) {
      const r = await call(page, 'POST', '/api/save', { changes: [{ file, text: 'x', baseSha: 'x' }] });
      expect(r.status, file).toBe(400);
      expect(r.json.error).toBe(`Not editable: ${file}`);
    }
    const noText = await call(page, 'POST', '/api/save', { changes: [{ file: 'index.html', baseSha: 'x' }] });
    expect(noText.status).toBe(400);
    const bad = await page.context().request.post('/api/save', { headers: { Origin: ORIGIN, 'Content-Type': 'application/json' }, data: '{not json' });
    expect(bad.status()).toBe(400);
    expect(sandbox.git('status', '--porcelain')).toBe('');
  });

  test('save refuses to overwrite a file that changed since it was loaded (409)', async ({ page }) => {
    await apiLogin(page);
    const s = await state(page);
    sandbox.write('index.html', `${sandbox.read('index.html')}<!-- edited elsewhere -->\n`);
    const r = await call(page, 'POST', '/api/save', {
      changes: [
        { file: 'about.html', text: `${s.pages['about.html'].text}<!-- mine -->`, baseSha: s.pages['about.html'].sha },
        { file: 'index.html', text: 'mine', baseSha: s.pages['index.html'].sha },
      ],
    });
    expect(r.status).toBe(409);
    expect(r.json).toEqual({ error: 'conflict', conflicts: ['index.html'] });
    // all-or-nothing: neither file was written
    expect(sandbox.read('index.html')).toContain('<!-- edited elsewhere -->');
    expect(sandbox.read('about.html')).not.toContain('<!-- mine -->');
  });

  test('asset upload rejects unknown names, fake files, empty and oversized bodies', async ({ page }) => {
    await apiLogin(page);
    const before = sandbox.readBuf('favicon-16.png');
    const cases = [
      [{ name: 'index.html', data: 'aGk=' }, 400, 'Not an editable asset'],
      [{ name: '../admin/.env', data: 'aGk=' }, 400, 'Not an editable asset'],
      [{ name: 'favicon-16.png', data: Buffer.from('plain text').toString('base64') }, 415, 'That is not a real PNG file'],
      [{ name: 'Suleman_Ahmed_Cheema_CV.pdf', data: Buffer.from('not a pdf').toString('base64') }, 415, 'That is not a real PDF file'],
      [{ name: 'favicon.ico', data: '' }, 415, 'That is not a real ICO file'],
    ];
    for (const [body, status, error] of cases) {
      const r = await call(page, 'POST', '/api/asset', body);
      expect(r.status, body.name).toBe(status);
      expect(r.json.error).toBe(error);
    }
    const big = Buffer.alloc(3.6 * 1024 * 1024);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(big);
    const tooBig = await call(page, 'POST', '/api/asset', { name: 'favicon-16.png', data: big.toString('base64') });
    expect(tooBig.status).toBe(413);
    expect(sandbox.readBuf('favicon-16.png').equals(before)).toBe(true);
  });

  test('ship with nothing to ship is refused', async ({ page }) => {
    await apiLogin(page);
    const r = await call(page, 'POST', '/api/ship', { message: 'nothing' });
    expect(r.status).toBe(400);
    expect(r.json.error).toMatch(/Nothing to ship/);
    expect(sandbox.remoteGit('rev-parse', 'main')).toBe(sandbox.base);
  });

  test('unknown routes and wrong methods', async ({ page }) => {
    await apiLogin(page);
    expect((await call(page, 'GET', '/api/nope')).status).toBe(404);
    expect((await call(page, 'GET', '/api/save')).status).toBe(404);
    expect((await call(page, 'POST', '/index.html', {})).status).toBe(405);
  });

  test('secrets, backups, dotfiles and the admin source are never served', async ({ page }) => {
    for (const p of ['/admin/server.mjs', '/admin/.env', '/admin/../admin/.env', '/.git/config', '/.gitignore', '/%2e%2e/%2e%2e/etc/hosts', '/admin/%2e%2e/admin/.env']) {
      const r = await raw({ path: p, headers: { Host: `127.0.0.1:${PORT}` } });
      expect(r.status, p).toBe(404);
      expect(r.body).not.toContain('ADMIN_PASSWORD');
    }
    const site = await page.request.get('/about');
    expect(site.status()).toBe(200);
  });

  test('/ and /admin redirect to the dashboard', async ({ page }) => {
    for (const p of ['/', '/admin']) {
      const r = await page.request.get(p, { maxRedirects: 0 });
      expect(r.status()).toBe(302);
      expect(r.headers().location).toBe('/admin/');
    }
  });
});
