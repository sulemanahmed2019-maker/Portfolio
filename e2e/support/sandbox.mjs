// A throwaway copy of the repo with its own fake "origin", plus helpers to run the
// local admin server against it. Nothing here touches the real working tree.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { PASSWORD, BANNED_WORD } from './constants.mjs';

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

// Never copied: git internals, deps, the tests themselves, and anything private.
const SKIP = [
  /^\.git$/, /^node_modules$/, /^e2e$/, /^\.vercel$/, /^\.github$/,
  /^admin[\\/]\.env/, /^admin[\\/]\.backups$/, /^admin[\\/]banned-words\.local\.txt$/, /\.gc-tmp$/,
];

export const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

export function createSandbox() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'grout-e2e-'));
  const work = path.join(dir, 'repo');
  const remote = path.join(dir, 'remote.git');
  fs.cpSync(REPO_ROOT, work, {
    recursive: true,
    filter: (src) => {
      const rel = path.relative(REPO_ROOT, src);
      return !rel || !SKIP.some((re) => re.test(rel));
    },
  });
  fs.writeFileSync(path.join(work, 'admin', 'banned-words.local.txt'), `# test list\n${BANNED_WORD}\n`);

  git(dir, 'init', '-q', '--bare', '-b', 'main', remote);
  git(work, 'init', '-q', '-b', 'main');
  git(work, 'config', 'core.autocrlf', 'false');
  git(work, 'config', 'user.name', 'E2E Bot');
  git(work, 'config', 'user.email', 'e2e@example.invalid');
  git(work, 'config', 'commit.gpgsign', 'false');
  git(work, 'add', '-A');
  git(work, 'commit', '-q', '-m', 'Sandbox base');
  git(work, 'remote', 'add', 'origin', remote);
  git(work, 'push', '-q', '-u', 'origin', 'main');
  const base = git(work, 'rev-parse', 'HEAD');
  return { dir, work, remote, base };
}

/** Put the sandbox (working tree and fake remote) back to the base commit. */
export function resetSandbox({ work, base }) {
  git(work, 'reset', '-q', '--hard', base);
  git(work, 'clean', '-fdq');
  git(work, 'push', '-q', '-f', 'origin', `${base}:main`);
  fs.rmSync(path.join(work, 'admin', '.backups'), { recursive: true, force: true });
}

function ping(port) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/admin/', headers: { Host: `127.0.0.1:${port}` } }, (res) => { res.resume(); resolve(res.statusCode === 200); });
    req.on('error', () => resolve(false));
    req.setTimeout(1000, () => { req.destroy(); resolve(false); });
  });
}

/** Start admin/server.mjs from the sandbox on `port`. Resolves to a stop() function. */
export async function startServer(work, port) {
  if (await ping(port)) throw new Error(`Port ${port} is already in use. Stop whatever runs there and retry.`);
  const child = spawn(process.execPath, [path.join(work, 'admin', 'server.mjs')], {
    cwd: work,
    env: { ...process.env, ADMIN_PASSWORD: PASSWORD, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let log = '';
  child.stdout.on('data', (d) => { log += d; });
  child.stderr.on('data', (d) => { log += d; });
  const deadline = Date.now() + 15_000;
  while (!(await ping(port))) {
    if (child.exitCode !== null || Date.now() > deadline) {
      child.kill();
      throw new Error(`Admin server did not start on ${port}:\n${log}`);
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return async () => {
    if (child.exitCode !== null) return;
    const gone = new Promise((r) => child.once('exit', r));
    child.kill();
    await gone;
  };
}
