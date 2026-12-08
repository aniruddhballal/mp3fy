const assert = require('node:assert/strict');
const test = require('node:test');
const { lastSyncLabel, watchSyncStatus } = require('../shared/cloud-sync/relativeTime.ts');
const now = Date.parse('2026-12-08T05:30:00Z');

test('sync age uses readable singular/plural labels and time boundaries', () => {
  for (const [seconds, expected] of [
    [0, 'just now'], [59, 'just now'], [60, '1 min ago'], [300, '5 mins ago'],
    [3599, '59 mins ago'], [3600, '1 hour ago'], [7200, '2 hours ago'],
    [86400, '1 day ago'], [2 * 86400, '2 days ago'],
    [7 * 86400, '1 week ago'], [14 * 86400, '2 weeks ago'],
    [30 * 86400, '1 month ago'], [365 * 86400, '1 year ago'],
  ]) assert.equal(lastSyncLabel(new Date(now - seconds * 1000).toISOString(), now), `Last synced ${expected}`);
  assert.equal(lastSyncLabel(new Date(now + 60000).toISOString(), now), 'Last synced just now');
  for (const value of [null, undefined, '', 'invalid']) assert.equal(lastSyncLabel(value, now), 'Not synced yet');
});

test('visible sync screen refreshes local status and clock, suspends in background, and refreshes on resume', async t => {
  t.mock.timers.enable({ apis: ['setInterval', 'Date'], now });
  let reads = 0;
  let timestamp = new Date(now - 59000).toISOString();
  const labels = [], ticks = [];
  const watcher = watchSyncStatus(async () => { reads++; return timestamp; }, value => labels.push(lastSyncLabel(value)), value => ticks.push(value));
  watcher.setActive(true); await Promise.resolve();
  assert.equal(reads, 1); assert.equal(labels.at(-1), 'Last synced just now');
  t.mock.timers.tick(30000); await Promise.resolve();
  assert.equal(reads, 2); assert.equal(labels.at(-1), 'Last synced 1 min ago');
  watcher.setActive(false);
  t.mock.timers.tick(300000); await Promise.resolve();
  assert.equal(reads, 2);
  timestamp = new Date(Date.now()).toISOString();
  watcher.setActive(true); await Promise.resolve();
  assert.equal(reads, 3); assert.equal(labels.at(-1), 'Last synced just now');
  assert.equal(ticks.at(-1), Date.now());
  watcher.dispose(); t.mock.timers.tick(60000); watcher.refresh(); watcher.setActive(true);
  await Promise.resolve(); assert.equal(reads, 3);
});

test('stale and unmounted status reads cannot overwrite a newer result', async () => {
  const pending = [], values = [];
  const watcher = watchSyncStatus(() => new Promise(resolve => pending.push(resolve)), value => values.push(value), () => {});
  watcher.setActive(true);
  watcher.refresh();
  pending[1]('new'); await Promise.resolve();
  pending[0]('old'); await Promise.resolve();
  assert.deepEqual(values, ['new']);
  watcher.refresh(); watcher.dispose(); pending[2]('unmounted'); await Promise.resolve();
  assert.deepEqual(values, ['new']);
});
