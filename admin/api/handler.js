// Hosted Grout Control: the Vercel serverless API.
//
// Vercel can't write files, so here "save" means "commit to GitHub". Every save is one
// atomic commit on main, which Vercel then deploys to the live site.
//
// Secrets live only in the Vercel project's environment variables, never in the repo:
//   ADMIN_PASSWORD   long random password (min 16 chars)
//   SESSION_SECRET   long random string used to sign the login cookie (min 32 chars)
//   GITHUB_TOKEN     fine-grained token: this repo only, Contents read & write
//                    (+ optional Commit statuses read, to show deploy status)
// Optional: BANNED_WORDS (comma-separated project names), GITHUB_OWNER, GITHUB_REPO,
//           GITHUB_BRANCH, SITE_ORIGIN.

import crypto from 'node:crypto';
import { PAGES, ASSETS, MAGIC, MAX_ASSET_BYTES, commitTitle } from '../lib/shared.mjs';

const env = process.env;
const OWNER = env.GITHUB_OWNER || 'sulemanahmed2019-maker';
const REPO = env.GITHUB_REPO || 'Portfolio';
const BRANCH = env.GITHUB_BRANCH || 'main';
const SITE = (env.SITE_ORIGIN || 'https://suleman-qa-portfolio.vercel.app').replace(/\/$/, '');
const SESSION_MS = 12 * 60 * 60 * 1000;

// ---------- auth ----------
function configError() {
  if (!env.ADMIN_PASSWORD || env.ADMIN_PASSWORD.length < 16) return 'ADMIN_PASSWORD is missing or shorter than 16 characters.';
  if (!env.SESSION_SECRET || env.SESSION_SECRET.length < 32) return 'SESSION_SECRET is missing or shorter than 32 characters.';
  if (!env.GITHUB_TOKEN) return 'GITHUB_TOKEN is missing.';
  return null;
}
// Changing the password invalidates every existing session.
const key = () => `${env.SESSION_SECRET}:${crypto.createHash('sha256').update(env.ADMIN_PASSWORD).digest('hex')}`;
const mac = (s) => crypto.createHmac('sha256', key()).update(s).digest();
function makeToken() {
  const exp = String(Date.now() + SESSION_MS);
  return `${exp}.${mac(exp).toString('hex')}`;
}
function validToken(tok) {
  const [exp, sig] = String(tok || '').split('.');
  if (!exp || !sig || !/^\d+$/.test(exp) || Number(exp) < Date.now()) return false;
  const got = Buffer.from(sig, 'hex');
  const want = mac(exp);
  return got.length === want.length && crypto.timingSafeEqual(got, want);
}
function samePassword(a) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(env.ADMIN_PASSWORD).digest();
  return crypto.timingSafeEqual(ha, hb);
}
const cookieOf = (req, name) => (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`))?.[1];
const COOKIE = (v, maxAge) => `gc_sid=${v}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`;

// ---------- github ----------
async function gh(path, opts = {}) {
  const r = await fetch(`https://api.github.com/repos/${OWNER}/${REPO}${path}`, {
    method: opts.method || 'GET',
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'grout-control',
      ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok && !opts.allowFail) throw Object.assign(new Error(`GitHub ${r.status}: ${data.message || 'request failed'}`), { status: r.status === 401 || r.status === 403 ? 502 : r.status, gh: r.status });
  return { ok: r.ok, status: r.status, data };
}
async function head() {
  const ref = await gh(`/git/ref/heads/${BRANCH}`);
  const sha = ref.data.object.sha;
  const commit = await gh(`/git/commits/${sha}`);
  const tree = await gh(`/git/trees/${commit.data.tree.sha}`);
  const entries = Object.fromEntries(tree.data.tree.map((e) => [e.path, e]));
  return { sha, commit: commit.data, entries };
}
const gitInfo = (h) => ({
  ok: true, branch: BRANCH, changed: [], ahead: 0, head: h.sha,
  last: `${h.sha.slice(0, 7)} ${h.commit.message.split('\n')[0]} (${new Date(h.commit.committer.date).toLocaleString('en-GB', { timeZone: 'UTC' })} UTC)`,
});
const assetList = (entries) => Object.entries(ASSETS).map(([name, meta]) => ({
  name, ...meta, size: entries[name]?.size || 0, mtime: 0, version: entries[name]?.sha?.slice(0, 8) || '', url: `${SITE}/${name}`,
}));
const blobSha = (buf) => crypto.createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${buf.length}\0`), buf])).digest('hex');

/** Commit files atomically on top of `base`. Returns null if the branch moved meanwhile. */
async function commitFiles(base, files, message) {
  const blobs = await Promise.all(files.map((f) => gh('/git/blobs', { method: 'POST', body: f.base64 ? { content: f.base64, encoding: 'base64' } : { content: f.text, encoding: 'utf-8' } })));
  const tree = files.map((f, i) => ({ path: f.path, mode: '100644', type: 'blob', sha: blobs[i].data.sha }));
  const shas = Object.fromEntries(files.map((f, i) => [f.path, blobs[i].data.sha]));
  const newTree = await gh('/git/trees', { method: 'POST', body: { base_tree: base.commit.tree.sha, tree } });
  const commit = await gh('/git/commits', { method: 'POST', body: { message, tree: newTree.data.sha, parents: [base.sha] } });
  const upd = await gh(`/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: commit.data.sha, force: false }, allowFail: true });
  if (!upd.ok) return null;
  return { shas, sha: commit.data.sha, url: commit.data.html_url, info: gitInfo({ sha: commit.data.sha, commit: commit.data }) };
}

// ---------- request helpers ----------
async function body(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) return req.body;
    try { return JSON.parse(Buffer.isBuffer(req.body) ? req.body.toString('utf8') : req.body); } catch { return {}; }
  }
  const chunks = [];
  for await (const c of req) chunks.push(c);
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'); } catch { return {}; }
}
function send(res, status, data, headers = {}) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.end(JSON.stringify(data));
}

// ---------- routes ----------
export default async function handler(req, res) {
  try {
    const url = new URL(req.url, 'http://x');
    const route = (url.searchParams.get('route') || url.pathname.replace(/^\/api\/?/, '')).replace(/\/$/, '');
    // CSRF guard: state-changing requests must come from this same site.
    if (req.method !== 'GET') {
      const host = req.headers['x-forwarded-host'] || req.headers.host;
      const origin = req.headers.origin || '';
      if (!origin || origin.replace(/^https?:\/\//, '') !== host) return send(res, 403, { error: 'Bad origin' });
    }
    const cfg = configError();
    if (cfg) return send(res, 500, { error: `Not configured: ${cfg}` });

    if (route === 'login' && req.method === 'POST') {
      const { password } = await body(req);
      if (!password || !samePassword(password)) {
        await new Promise((r) => setTimeout(r, 1500)); // slows down guessing
        return send(res, 401, { error: 'wrong' });
      }
      return send(res, 200, { ok: true }, { 'Set-Cookie': COOKIE(makeToken(), SESSION_MS / 1000) });
    }
    if (route === 'logout' && req.method === 'POST') return send(res, 200, { ok: true }, { 'Set-Cookie': COOKIE('', 0) });

    if (!validToken(cookieOf(req, 'gc_sid'))) return send(res, 401, { error: 'login' });

    if (route === 'state' && req.method === 'GET') {
      const h = await head();
      const pages = {};
      await Promise.all(PAGES.map(async (f) => {
        const e = h.entries[f];
        const blob = await gh(`/git/blobs/${e.sha}`);
        const text = Buffer.from(blob.data.content, 'base64').toString('utf8');
        pages[f] = { file: f, text: text.replace(/\r\n/g, '\n'), crlf: false, sha: e.sha };
      }));
      const banned = (env.BANNED_WORDS || '').split(',').map((s) => s.trim()).filter(Boolean);
      return send(res, 200, { mode: 'hosted', siteOrigin: SITE, pages, assets: assetList(h.entries), banned, git: gitInfo(h) });
    }

    if (route === 'save' && req.method === 'POST') {
      const { changes, message } = await body(req);
      if (!Array.isArray(changes) || !changes.length) return send(res, 400, { error: 'Nothing to save' });
      for (const c of changes) if (!PAGES.includes(c.file) || typeof c.text !== 'string') return send(res, 400, { error: `Not editable: ${c.file}` });
      const h = await head();
      const conflicts = changes.filter((c) => h.entries[c.file]?.sha !== c.baseSha).map((c) => c.file);
      if (conflicts.length) return send(res, 409, { error: 'conflict', conflicts });
      const files = changes.map((c) => c.file);
      const msg = `${String(message || '').trim() || commitTitle(files)}\n\nSaved from Grout Control (hosted admin dashboard).`;
      const done = await commitFiles(h, changes.map((c) => ({ path: c.file, text: c.text })), msg);
      if (!done) return send(res, 409, { error: 'conflict', conflicts: files });
      return send(res, 200, { ok: true, saved: done.shas, commit: done.url, git: done.info });
    }

    if (route === 'asset' && req.method === 'POST') {
      const { name, data } = await body(req);
      const meta = ASSETS[name];
      if (!meta) return send(res, 400, { error: 'Not an editable asset' });
      const buf = Buffer.from(String(data || ''), 'base64');
      if (buf.length > MAX_ASSET_BYTES) return send(res, 413, { error: 'File is over 3.5 MB' });
      if (!buf.length || !MAGIC[meta.kind](buf)) return send(res, 415, { error: `That is not a real ${meta.kind.toUpperCase()} file` });
      const h = await head();
      if (h.entries[name]?.sha === blobSha(buf)) return send(res, 200, { ok: true, assets: assetList(h.entries), git: gitInfo(h), same: true });
      const done = await commitFiles(h, [{ path: name, base64: buf.toString('base64') }], `Replace ${meta.label}\n\nUploaded from Grout Control (hosted admin dashboard).`);
      if (!done) return send(res, 409, { error: 'The branch moved while uploading. Try again.' });
      const nh = await head();
      return send(res, 200, { ok: true, assets: assetList(nh.entries), git: gitInfo(nh) });
    }

    if (route === 'git' && req.method === 'GET') {
      const h = await head();
      const list = await gh(`/commits?sha=${BRANCH}&per_page=6`);
      const commits = await Promise.all(list.data.map(async (c) => {
        const st = await gh(`/commits/${c.sha}/status`, { allowFail: true });
        return {
          sha: c.sha.slice(0, 7), url: c.html_url, title: c.commit.message.split('\n')[0], date: c.commit.committer.date,
          deploy: st.ok ? (st.data.statuses?.length ? st.data.state : 'none') : 'unknown',
        };
      }));
      return send(res, 200, { ...gitInfo(h), commits });
    }

    return send(res, 404, { error: 'No such route' });
  } catch (err) {
    return send(res, err.status && err.status < 600 ? err.status : 500, { error: err.message || 'Server error' });
  }
}
