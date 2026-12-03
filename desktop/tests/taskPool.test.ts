import assert from 'node:assert/strict';
import test from 'node:test';
import { createTaskPool, PromiseCache } from '../src/library/taskPool';

test('metadata pool bounds concurrent tasks and releases capacity after failures', async () => {
  const run = createTaskPool(4);
  let active = 0, peak = 0;
  const results = await Promise.allSettled(Array.from({ length: 50 }, (_, i) => run(async () => {
    active++; peak = Math.max(peak, active);
    try { await new Promise(resolve => setTimeout(resolve, 1)); if (i === 5) throw new Error('bad metadata'); return i; }
    finally { active--; }
  })));
  assert.equal(peak, 4);
  assert.equal(active, 0);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 49);
});

test('artwork cache shares requests, bounds retention, and retries failed loads', async () => {
  const cache = new PromiseCache<number>(2);
  let calls = 0;
  const load = async () => ++calls;
  assert.equal(await cache.get('a', load), 1);
  assert.equal(await cache.get('a', load), 1);
  await cache.get('b', load);
  await cache.get('a', load);
  await cache.get('c', load);
  assert.equal(await cache.get('b', load), 4);
  await assert.rejects(cache.get('error', async () => { throw new Error('read failed'); }));
  assert.equal(await cache.get('error', load), 5);
});
