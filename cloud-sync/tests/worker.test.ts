import { counterKey, type Counters } from '../../shared/cloud-sync/protocol';
import assert from 'node:assert/strict';
import test from 'node:test';
import { setup, counters, local, key } from './harness';

test('a secondary device key grants access without replacing the existing key', async () => {
  const secondary = 'secondary-device-test-key-only-0123456789abcdef';
  const { db, request } = setup(secondary);
  try {
    for (const token of [key, secondary]) {
      const response = await request('https://test.invalid/v1/state', {
        headers: { Authorization: `Bearer ${token}` },
      });
      assert.equal(response.status, 200);
      assert.equal((await response.json()).ready, false);
    }
    for (const token of ['', 'wrong', `${secondary}x`]) {
      assert.equal((await request('https://test.invalid/v1/state', {
        headers: { Authorization: `Bearer ${token}` },
      })).status, 401);
    }
  } finally { db.close(); }
});

test('missing or short secondary keys do not grant access or break the primary key', async () => {
  for (const secondary of [undefined, '', 'short']) {
    const { db, request } = setup(secondary);
    try {
      assert.equal((await request('https://test.invalid/v1/state', {
        headers: { Authorization: `Bearer ${key}` },
      })).status, 200);
      assert.equal((await request('https://test.invalid/v1/state', {
        headers: { Authorization: `Bearer ${secondary ?? ''}` },
      })).status, 401);
    } finally { db.close(); }
  }
});
test('baseline is counted once, retry-safe counters combine across devices, and no imported totals echo back', async () => {
  const { db, client, request } = setup();
  try {
    const a = local('ubuntu-device-0000001'),
      b = local('windows-device-000001');
    const seeded = await client.sync(
      { ...a, pendingSeed: { baseline: counters(100, 5), androidAnchor: {} } },
      counters(100, 5),
      'shared',
      true,
    );
    assert.equal(Object.values(seeded.counters)[0].seconds, 100);
    const linked = await client.sync(b, counters(100, 5), 'shared', false);
    const played = await client.sync(
      { ...linked.local, materialized: counters(100, 5) },
      counters(130, 6),
      'shared',
      false,
    );
    assert.equal(Object.values(played.counters)[0].seconds, 130);
    const retry = await client.sync(
      { ...played.local, materialized: counters(130, 6) },
      counters(130, 6),
      'shared',
      false,
    );
    assert.equal(Object.values(retry.counters)[0].plays, 6);
    const again = await client.sync(
      { ...seeded.local, materialized: counters(100, 5) },
      counters(120, 6),
      'shared',
      false,
    );
    assert.equal(Object.values(again.counters)[0].seconds, 150);
    assert.equal(Object.values(again.counters)[0].plays, 7);
    const denied = await request('https://test.invalid/v1/state', {
      headers: { Authorization: 'Bearer wrong' },
    });
    assert.equal(denied.status, 401);
  } finally {
    db.close();
  }
});
test('incomplete seeds are hidden, ownership conflicts do not overwrite, and interrupted initialization resumes', async () => {
  const { db, client, request } = setup();
  try {
    const id = 'ubuntu-device-0000001';
    const post = (path: string, body: unknown) =>
      request('https://test.invalid' + path, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}` },
        body: JSON.stringify(body),
      });
    assert.equal((await post('/v1/seed', { deviceId: id, count: 1 })).status, 200);
    assert.equal((await client.read()).ready, false);
    assert.equal(
      (await post('/v1/seed', { deviceId: 'windows-device-000001', count: 1 })).status,
      409,
    );
    const result = await client.sync(
      { ...local(id), pendingSeed: { baseline: counters(100), androidAnchor: {} } },
      counters(120),
      'shared',
      true,
    );
    assert.equal(Object.values(result.counters)[0].seconds, 120);
    assert.equal(
      (
        await post('/v1/counters', {
          deviceId: id,
          rows: [{ key: 'bad', value: { seconds: -1, plays: 0 } }],
        })
      ).status,
      400,
    );
  } finally {
    db.close();
  }
});
test('Android joins subtract the already-imported phone snapshot, and uploads are chunked within free-tier query limits', async () => {
  const { db, client } = setup();
  try {
    await client.sync(
      {
        ...local('ubuntu-device-0000001'),
        pendingSeed: { baseline: counters(160, 16), androidAnchor: counters(100, 10) },
      },
      counters(160, 16),
      'shared',
      true,
    );
    const phone = await client.sync(
      local('android-device-000001'),
      counters(120, 11),
      'android',
      false,
    );
    assert.equal(Object.values(phone.counters)[0].seconds, 180);
    assert.equal(Object.values(phone.counters)[0].plays, 17);
    const many: Counters = {};
    for (let i = 0; i < 600; i++) {
      const c = Object.values(counters(i + 1, 0))[0];
      c.meta = { ...c.meta, id: `song-${i}` };
      many[counterKey(c.meta)] = c;
    }
    await client.upload('large-device-00000001', many);
    assert.equal(Object.keys((await client.read()).devices['large-device-00000001']).length, 600);
  } finally {
    db.close();
  }
});

test('a lost upload response never recounts listening on retry, including newer local listening', async () => {
  const { db, client, request } = setup();
  try {
    await client.sync(
      {
        ...local('ubuntu-device-0000001'),
        pendingSeed: { baseline: counters(100, 5), androidAnchor: {} },
      },
      counters(100, 5),
      'shared',
      true,
    );
    const linked = await client.sync(
      local('windows-device-000001'),
      counters(100, 5),
      'shared',
      false,
    );
    const marker = { ...linked.local, materialized: counters(100, 5) };
    let loseResponse = true;
    const unreliable = new (await import('../../shared/cloud-sync/client')).SyncClient(
      { url: 'https://test.invalid', key },
      async (input, init) => {
        const response = await request(input, init);
        if (loseResponse && String(input).endsWith('/v1/counters')) {
          loseResponse = false;
          throw new Error('connection lost after commit');
        }
        return response;
      },
    );
    await assert.rejects(
      unreliable.sync(marker, counters(130, 6), 'shared', false),
      /connection lost/,
    );
    const retried = await unreliable.sync(marker, counters(140, 6), 'shared', false);
    assert.equal(Object.values(retried.counters)[0].seconds, 140);
    assert.equal(Object.values(retried.counters)[0].plays, 6);
  } finally {
    db.close();
  }
});

test('concurrent devices retain both contributions and unchanged reads avoid scanning counters', async () => {
  const { db, client } = setup();
  try {
    await client.sync(
      {
        ...local('ubuntu-device-0000001'),
        pendingSeed: { baseline: counters(100, 5), androidAnchor: {} },
      },
      counters(100, 5),
      'shared',
      true,
    );
    const reads: string[] = [];
    const original = db.prepare.bind(db);
    db.prepare = ((sql: string) => {
      reads.push(sql);
      return original(sql);
    }) as typeof db.prepare;
    await client.read();
    assert.ok(!reads.some((sql) => sql.includes('FROM sync_counters')));
    await Promise.all([
      client.upload('windows-device-000001', counters(20, 1)),
      client.upload('android-device-000001', counters(30, 1)),
    ]);
    const remote = await client.read();
    const { aggregate } = await import('../../shared/cloud-sync/protocol');
    assert.equal(Object.values(aggregate(remote))[0].seconds, 150);
    assert.equal(Object.values(aggregate(remote))[0].plays, 7);
  } finally {
    db.close();
  }
});

test('incremental pulls transfer changed rows while retaining every cached device and baseline', async () => {
  const { db, client, request } = setup();
  try {
    await client.sync(
      {
        ...local('ubuntu-device-0000001'),
        pendingSeed: { baseline: counters(100, 5), androidAnchor: counters(10, 1) },
      },
      counters(100, 5),
      'shared',
      true,
    );
    await client.upload('windows-device-000001', counters(20, 1));
    const cached = await client.read();
    const revision = db.prepare('SELECT revision FROM sync_meta').get()!.revision;
    await client.upload('android-device-000001', counters(30, 1));
    const response = await request('https://test.invalid/v1/state', {
      headers: {
        Authorization: `Bearer ${key}`,
        'If-None-Match': `"ubuntu-device-0000001:${revision}:1"`,
      },
    });
    const delta = (await response.json()) as any;
    assert.equal(delta.delta, true);
    assert.deepEqual(delta.baseline, {});
    assert.equal(Object.keys(delta.devices).length, 1);
    assert.ok(delta.devices['android-device-000001']);
    const merged = await client.read();
    assert.deepEqual(merged.baseline, cached.baseline);
    assert.deepEqual(merged.androidAnchor, cached.androidAnchor);
    assert.deepEqual(
      merged.devices['windows-device-000001'],
      cached.devices['windows-device-000001'],
    );
    assert.ok(merged.devices['android-device-000001']);
  } finally {
    db.close();
  }
});
