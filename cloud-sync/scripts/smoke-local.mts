// Runs against an isolated local workerd/D1 instance; never connects to an account.
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import net from 'node:net';
import { once } from 'node:events';
import { SyncClient } from '../../shared/cloud-sync/client';
import { aggregate, counterKey, type Counters } from '../../shared/cloud-sync/protocol';
const root = fileURLToPath(new URL('..', import.meta.url));
const directory = await mkdtemp(path.join(tmpdir(), 'mp3fy-worker-smoke-'));
const cli = path.join(root, 'node_modules/wrangler/bin/wrangler.js');
const config = path.join(root, 'wrangler.jsonc');
const environment = { ...process.env, CLOUDFLARE_SEND_METRICS: 'false' };
const key = 'disposable-local-runtime-test-only-0123456789abcdef';
let child: ReturnType<typeof spawn> | undefined;
try {
  await promisify(execFile)(
    process.execPath,
    [
      cli,
      'd1',
      'execute',
      'mp3fy-wrapped',
      '--local',
      '--persist-to',
      directory,
      '--config',
      config,
      '--file',
      path.join(root, 'migrations.sql'),
    ],
    { env: environment },
  );
  const reservation = net.createServer();
  reservation.listen(0, '127.0.0.1');
  await once(reservation, 'listening');
  const port = (reservation.address() as net.AddressInfo).port;
  await new Promise<void>((resolve, reject) =>
    reservation.close((error) => (error ? reject(error) : resolve())),
  );
  child = spawn(
    process.execPath,
    [
      cli,
      'dev',
      '--local',
      '--ip',
      '127.0.0.1',
      '--port',
      String(port),
      '--persist-to',
      directory,
      '--config',
      config,
      '--var',
      `SYNC_ACCESS_KEY:${key}`,
    ],
    { env: environment, detached: process.platform !== 'win32', stdio: ['ignore', 'pipe', 'pipe'] },
  );
  let logs = '';
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error(`Local Worker startup timed out: ${logs}`)),
      25000,
    );
    const output = (data: Buffer) => {
      logs += data.toString();
      if (logs.includes('Ready on')) {
        clearTimeout(timer);
        resolve();
      }
    };
    child!.stdout!.on('data', output);
    child!.stderr!.on('data', output);
    child!.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child!.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Local Worker exited ${code}: ${logs}`));
    });
  });
  const url = `http://127.0.0.1:${port}`;
  const client = new SyncClient({ url, key });
  const meta = {
    kind: 'track' as const,
    period: 'all',
    id: 'file:synthetic.mp3',
    name: 'Synthetic song',
    fileName: 'synthetic.mp3',
  };
  const counters = (seconds: number, plays: number): Counters => ({
    [counterKey(meta)]: { meta, seconds, plays },
  });
  await client.seed('local-ubuntu-000001', counters(100, 5), {});
  await Promise.all([
    client.upload('local-windows-00001', counters(20, 1)),
    client.upload('local-android-00001', counters(30, 1)),
  ]);
  assert.equal(Object.values(aggregate(await client.read()))[0].seconds, 150);
  await client.upload('local-android-00001', counters(30, 1));
  assert.equal(Object.values(aggregate(await client.read()))[0].plays, 7);
  assert.equal(Object.values(aggregate(await client.read()))[0].seconds, 150);
  const denied = await fetch(url + '/v1/state');
  assert.equal(denied.status, 401);
  console.log(
    'Local workerd/D1 smoke test passed: initialization, concurrent uploads, retry deduplication, incremental reads and authentication.',
  );
} finally {
  if (child && child.exitCode === null) {
    const exited = once(child, 'exit');
    if (process.platform === 'win32') {
      // Wrangler launches workerd descendants. Killing only the launcher leaves
      // their D1 files locked while this test removes its isolated directory.
      await promisify(execFile)('taskkill', ['/PID', String(child.pid), '/T', '/F']);
    }
    else {
      try {
        process.kill(-child.pid!, 'SIGTERM');
      } catch {
        child.kill();
      }
    }
    await exited;
  }
  // Windows can retain delete-pending handles briefly after the process tree
  // exits (observed EBUSY in Miniflare's temporary storage directories).
  await rm(directory, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
