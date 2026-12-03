#!/usr/bin/env node
// Grout Control: the private, local-only admin dashboard for this portfolio.
// Zero dependencies. Run from the repo root:  node admin/server.mjs
//
// It reads and writes the site's own HTML files (the same files Vercel serves),
// so the dashboard and the live site can never drift apart. Nothing here is
// deployed: .vercelignore keeps the admin/ folder off Vercel.

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ADMIN_DIR = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(ADMIN_DIR, '..');
const PUBLIC_DIR = path.join(ADMIN_DIR, 'public');
const ENV_FILE = path.join(ADMIN_DIR, '.env');
const BANNED_FILE = path.join(ADMIN_DIR, 'banned-words.local.txt');
const BACKUP_DIR = path.join(ADMIN_DIR, '.backups');
const HOST = '127.0.0.1';

// ---------- config & secret ----------------------------------------------
function readEnv() {
  const env = {};
  if (fs.existsSync(ENV_FILE)) {
    for (const line of fs.readFileSync(ENV_FILE, 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z_]+)\s*=\s*(.*)\s*$/);
      if (m) env[m[1]] = m[2];
    }
  }
  return env;
}
let env = readEnv();
let firstRun = false;
if (!env.ADMIN_PASSWORD && !process.env.ADMIN_PASSWORD) {
  const words = ['huss', 'grout', 'chai', 'moye', 'pawri', 'sigma', 'aura', 'tung', 'rizz', 'bhai'];
  const pick = () => words[crypto.randomInt(words.length)];
  const pass = `${pick()}-${pick()}-${pick()}-${crypto.randomBytes(3).toString('hex')}`;
  fs.writeFileSync(ENV_FILE, `# Local only. Never commit this file (it is in .gitignore).\nADMIN_PASSWORD=${pass}\nPORT=4747\n`);
  env = readEnv();
  firstRun = true;
}
const PASSWORD = process.env.ADMIN_PASSWORD || env.ADMIN_PASSWORD;
const PORT = Number(process.env.PORT || env.PORT || 4747);

// ---------- what the dashboard may touch ---------------------------------
const PAGES = ['index.html', 'about.html', 'skills.html', 'contact.html', '404.html'];
const ASSETS = {
  'Suleman_Ahmed_Cheema_CV.pdf': { kind: 'pdf', label: 'CV (PDF)' },
  'og-image.png': { kind: 'png', label: 'Link preview image' },
  'apple-touch-icon.png': { kind: 'png', label: 'Apple touch icon' },
  'favicon-192.png': { kind: 'png', label: 'Favicon 192px' },
  'favicon-32.png': { kind: 'png', label: 'Favicon 32px' },
  'favicon-16.png': { kind: 'png', label: 'Favicon 16px' },
  'favicon.ico': { kind: 'ico', label: 'Favicon .ico' },
};
const MAGIC = {
  pdf: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-',
  png: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  ico: (b) => b.length > 4 && b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] === 0,
};
const SHIPPABLE = new Set([...PAGES, ...Object.keys(ASSETS)]);

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

// ---------- sessions & the gate ------------------------------------------
const sessions = new Map(); // sid -> expiry
const SESSION_MS = 12 * 60 * 60 * 1000;
let failed = 0;
let lockedUntil = 0;

function cookie(req, name) {
  const m = (req.headers.cookie || '').match(new RegExp(`(?:^|;\\s*)${name}=([^;]+)`));
  return m ? m[1] : null;
}
function authed(req) {
  const sid = cookie(req, 'gc_sid');
  if (!sid || !sessions.has(sid)) return false;
  if (sessions.get(sid) < Date.now()) { sessions.delete(sid); return false; }
  return true;
}
function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

// ---------- helpers -------------------------------------------------------
function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const payload = isBuf || typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': isBuf || typeof body === 'string' ? headers['Content-Type'] || 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...headers,
  });
  res.end(payload);
}
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(Object.assign(new Error('Too big'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}
async function readJson(req) {
  const buf = await readBody(req, 5 * 1024 * 1024);
  try { return JSON.parse(buf.toString('utf8') || '{}'); } catch { throw Object.assign(new Error('Bad JSON'), { status: 400 }); }
}
function git(args) {
  return new Promise((resolve) => {
    execFile('git', args, { cwd: ROOT, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      resolve({ ok: !err, code: err ? err.code : 0, out: String(stdout).trimEnd(), err: String(stderr).trim() });
    });
  });
}
async function backup(file) {
  const src = path.join(ROOT, file);
  if (!fs.existsSync(src)) return;
  await fsp.mkdir(BACKUP_DIR, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await fsp.copyFile(src, path.join(BACKUP_DIR, `${stamp}__${file}`));
  // keep the newest 60 backups
  const all = (await fsp.readdir(BACKUP_DIR)).sort();
  for (const old of all.slice(0, Math.max(0, all.length - 60))) await fsp.rm(path.join(BACKUP_DIR, old), { force: true });
}
async function writeAtomic(file, data) {
  const dest = path.join(ROOT, file);
  const tmp = `${dest}.gc-tmp`;
  await fsp.writeFile(tmp, data);
  await fsp.rename(tmp, dest);
}
function readBanned() {
  if (!fs.existsSync(BANNED_FILE)) return [];
  return fs.readFileSync(BANNED_FILE, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !s.startsWith('#'));
}

async function pageState(file) {
  const buf = await fsp.readFile(path.join(ROOT, file));
  const raw = buf.toString('utf8');
  const crlf = raw.includes('\r\n');
  return { file, text: crlf ? raw.replace(/\r\n/g, '\n') : raw, crlf, sha: sha(buf) };
}
async function assetState() {
  const out = [];
  for (const [name, meta] of Object.entries(ASSETS)) {
    const p = path.join(ROOT, name);
    const st = fs.existsSync(p) ? await fsp.stat(p) : null;
    out.push({ name, ...meta, size: st ? st.size : 0, mtime: st ? st.mtimeMs : 0 });
  }
  return out;
}
async function gitState() {
  await git(['update-index', '-q', '--refresh']); // ignore stale stat info (e.g. line-ending only)
  const branch = await git(['rev-parse', '--abbrev-ref', 'HEAD']);
  const status = await git(['status', '--porcelain', '--', ...SHIPPABLE]);
  const ahead = await git(['rev-list', '--count', '@{u}..HEAD']);
  const last = await git(['log', '-1', '--format=%h %s (%cr)']);
  const changed = status.ok ? status.out.split('\n').filter(Boolean).map((l) => l.slice(3).replace(/^"|"$/g, '')) : [];
  return { ok: branch.ok, branch: branch.out, changed, ahead: ahead.ok ? Number(ahead.out) : 0, last: last.out };
}

// ---------- static files ---------------------------------------------------
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon', '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.webp': 'image/webp',
  '.jpg': 'image/jpeg', '.woff2': 'font/woff2',
};
async function serveFile(res, base, rel) {
  const clean = path.normalize(decodeURIComponent(rel)).replace(/^([/\\])+/, '');
  if (clean.split(/[/\\]/).some((seg) => seg.startsWith('.'))) return send(res, 404, 'nope');
  const full = path.join(base, clean);
  if (!full.startsWith(base)) return send(res, 404, 'nope');
  // The site root never serves the admin folder (secrets and backups live there).
  if (base === ROOT && (full === ADMIN_DIR || full.startsWith(ADMIN_DIR + path.sep))) return send(res, 404, 'nope');
  try {
    const st = await fsp.stat(full);
    if (!st.isFile()) throw new Error('dir');
    const data = await fsp.readFile(full);
    send(res, 200, data, { 'Content-Type': TYPES[path.extname(full).toLowerCase()] || 'application/octet-stream' });
  } catch {
    send(res, 404, 'Not found');
  }
}

// ---------- routes ---------------------------------------------------------
const allowedHosts = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);

const server = http.createServer(async (req, res) => {
  try {
    // DNS-rebinding and CSRF guards: only our own host, only our own origin.
    if (!allowedHosts.has(req.headers.host || '')) return send(res, 421, 'Wrong host');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.headers.origin;
      if (!origin || !allowedHosts.has(origin.replace(/^https?:\/\//, ''))) return send(res, 403, 'Bad origin');
    }
    const url = new URL(req.url, `http://${req.headers.host}`);
    const p = url.pathname;

    if (p === '/' || p === '/admin') { res.writeHead(302, { Location: '/admin/' }); return res.end(); }
    if (p.startsWith('/admin/')) return serveFile(res, PUBLIC_DIR, p.slice('/admin/'.length) || 'index.html');

    if (p === '/api/login' && req.method === 'POST') {
      if (Date.now() < lockedUntil) return send(res, 429, { error: 'cooldown', wait: Math.ceil((lockedUntil - Date.now()) / 1000) });
      const { password } = await readJson(req);
      if (!password || !safeEqual(password, PASSWORD)) {
        failed += 1;
        if (failed >= 5) { lockedUntil = Date.now() + 30_000 * (failed - 4); }
        await new Promise((r) => setTimeout(r, 400));
        return send(res, 401, { error: 'wrong' });
      }
      failed = 0;
      const sid = crypto.randomBytes(32).toString('hex');
      sessions.set(sid, Date.now() + SESSION_MS);
      return send(res, 200, { ok: true }, { 'Set-Cookie': `gc_sid=${sid}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_MS / 1000}` });
    }
    if (p === '/api/logout' && req.method === 'POST') {
      sessions.delete(cookie(req, 'gc_sid'));
      return send(res, 200, { ok: true }, { 'Set-Cookie': 'gc_sid=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0' });
    }
    if (p.startsWith('/api/')) {
      if (!authed(req)) return send(res, 401, { error: 'login' });

      if (p === '/api/state' && req.method === 'GET') {
        const pages = {};
        for (const f of PAGES) pages[f] = await pageState(f);
        return send(res, 200, { pages, assets: await assetState(), banned: readBanned(), git: await gitState() });
      }

      if (p === '/api/save' && req.method === 'POST') {
        const { changes } = await readJson(req);
        if (!Array.isArray(changes) || !changes.length) return send(res, 400, { error: 'Nothing to save' });
        // Check every file first: if anything changed on disk since the dashboard loaded it,
        // refuse the whole save instead of overwriting someone else's edit.
        const conflicts = [];
        for (const c of changes) {
          if (!PAGES.includes(c.file) || typeof c.text !== 'string') return send(res, 400, { error: `Not editable: ${c.file}` });
          const now = await pageState(c.file);
          if (now.sha !== c.baseSha) conflicts.push(c.file);
        }
        if (conflicts.length) return send(res, 409, { error: 'conflict', conflicts });
        const saved = {};
        for (const c of changes) {
          const cur = await pageState(c.file);
          const out = cur.crlf ? c.text.replace(/\n/g, '\r\n') : c.text;
          await backup(c.file);
          await writeAtomic(c.file, out);
          saved[c.file] = sha(Buffer.from(out, 'utf8'));
        }
        return send(res, 200, { ok: true, saved, git: await gitState() });
      }

      if (p === '/api/asset' && req.method === 'POST') {
        const name = url.searchParams.get('name');
        const meta = ASSETS[name];
        if (!meta) return send(res, 400, { error: 'Not an editable asset' });
        const buf = await readBody(req, 15 * 1024 * 1024);
        if (!buf.length || !MAGIC[meta.kind](buf)) return send(res, 415, { error: `That is not a real ${meta.kind.toUpperCase()} file` });
        await backup(name);
        await writeAtomic(name, buf);
        return send(res, 200, { ok: true, assets: await assetState(), git: await gitState() });
      }

      if (p === '/api/git' && req.method === 'GET') return send(res, 200, await gitState());

      if (p === '/api/diff' && req.method === 'GET') {
        const d = await git(['diff', '--stat', '--', ...SHIPPABLE]);
        return send(res, 200, { stat: d.out });
      }

      if (p === '/api/ship' && req.method === 'POST') {
        const { message } = await readJson(req);
        const st = await gitState();
        if (!st.ok) return send(res, 500, { error: 'git is not available here' });
        if (st.branch !== 'main') return send(res, 409, { error: `You are on branch "${st.branch}". Ship only works from main.` });
        if (st.changed.length) {
          const add = await git(['add', '--', ...st.changed]);
          if (!add.ok) return send(res, 500, { error: add.err });
          const msg = (String(message || '').trim() || 'Update portfolio content') + '\n\nShipped from Grout Control (local admin dashboard).';
          const commit = await git(['commit', '-m', msg, '--', ...st.changed]);
          if (!commit.ok) return send(res, 500, { error: commit.err || commit.out });
        } else if (!st.ahead) {
          return send(res, 400, { error: 'Nothing to ship. Save something first.' });
        }
        const push = await git(['push', 'origin', 'main']);
        if (!push.ok) return send(res, 502, { error: `Committed locally, but the push failed: ${push.err}` });
        return send(res, 200, { ok: true, git: await gitState() });
      }

      return send(res, 404, { error: 'No such route' });
    }

    // Everything else: the site itself, so the live preview loads real CSS, JS and images.
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
    let rel = p === '/' ? 'index.html' : p;
    if (!path.extname(rel)) rel += '.html'; // mimic Vercel cleanUrls
    return serveFile(res, ROOT, rel);
  } catch (err) {
    send(res, err.status || 500, { error: err.message || 'Server error' });
  }
});

server.listen(PORT, HOST, () => {
  const line = '─'.repeat(54);
  console.log(`\n${line}\n  GROUT CONTROL is live (local only)\n  Open:  http://localhost:${PORT}/admin/\n${line}`);
  if (firstRun) {
    console.log(`  First run: your password is  ${PASSWORD}`);
    console.log('  It is saved in admin/.env (git-ignored). Change it there any time.');
  } else {
    console.log('  Password: the ADMIN_PASSWORD in admin/.env');
  }
  console.log('  Stop with Ctrl+C. Huss huss huss.\n');
});
