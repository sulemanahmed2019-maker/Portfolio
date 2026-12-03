import fs from 'node:fs';
import { createSandbox, startServer } from './sandbox.mjs';
import { PORT } from './constants.mjs';

export default async function globalSetup(config) {
  // Only the hosted project selected? Then there is nothing local to start.
  const wantLocal = config.projects.some((p) => p.name === 'local') && !process.argv.some((a) => a === '--project=hosted');
  if (!wantLocal) return undefined;

  const sb = createSandbox();
  process.env.GC_SANDBOX = sb.work;
  process.env.GC_REMOTE = sb.remote;
  process.env.GC_BASE = sb.base;
  const stop = await startServer(sb.work, PORT);
  return async () => {
    await stop();
    fs.rmSync(sb.dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
}
