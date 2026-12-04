import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import ts from 'typescript';
import { SyncClient } from '../../shared/cloud-sync/client';
import * as protocol from '../../shared/cloud-sync/protocol';
import * as codec from '../../shared/cloud-sync/android';
import { setup, counters, local, key } from '../../cloud-sync/tests/harness';
const require = createRequire(import.meta.url);
const { TestDatabase, loadStore } = require('../../tests/helpers/wrappedHarness.cjs');
function mobile(request: typeof fetch) {
  const database = new TestDatabase(),
    store = loadStore(database),
    secure = new Map<string, string>();
  let backups = 0;
  const source = readFileSync(
    new URL('../../src/features/sync/cloudSync.ts', import.meta.url),
    'utf8',
  );
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const api: any = {};
  new Function('require', 'exports', code)((id: string) => {
    if (id === 'expo-secure-store')
      return {
        getItemAsync: async (k: string) => secure.get(k) ?? null,
        setItemAsync: async (k: string, v: string) => {
          secure.set(k, v);
        },
        deleteItemAsync: async (k: string) => {
          secure.delete(k);
        },
      };
    if (id === 'expo-crypto')
      return {
        randomUUID,
        CryptoDigestAlgorithm: { SHA256: 'SHA-256' },
        digestStringAsync: async (_algorithm: string, value: string) =>
          createHash('sha256').update(value).digest('hex'),
      };
    if (id.endsWith('/cloud-sync/client'))
      return {
        SyncClient: class extends SyncClient {
          constructor(connection: any) {
            super(connection, request);
          }
        },
      };
    if (id.endsWith('/cloud-sync/protocol')) return protocol;
    if (id.endsWith('/cloud-sync/android')) return codec;
    if (id === '../wrapped/wrappedStore') return store;
    if (id === '../wrapped/wrappedBackup')
      return {
        saveAndVerifyWrappedBackup: async () => {
          backups++;
          return 'verified';
        },
        noteWrappedHistoryChanged: () => {},
      };
    throw new Error(`Unexpected import ${id}`);
  }, api);
  return { api, store, database, secure, backups: () => backups };
}
test('Android joins its existing anchor once, retries after offline failure, and uploads new album/source listening', async () => {
  const { db, client, request } = setup();
  let offline = false;
  const phone = mobile((async (input, init) => {
    if (offline) throw new Error('offline');
    return request(input, init);
  }) as typeof fetch);
  const entry = (ms: number, plays: number) => ({
    uri: 'content://song',
    fileName: 'song.mp3',
    title: 'Song',
    artist: 'Artist',
    day: '2026-12-04',
    listenedMs: ms,
    plays,
    album: 'Album',
    source: { kind: 'playlist', name: 'Phone playlist' },
  });
  try {
    // The shared baseline already contains ten seconds from this phone.
    await client.sync(
      {
        ...local('ubuntu-device-0000001'),
        pendingSeed: { baseline: counters(100.000162, 5), androidAnchor: counters(10, 1) },
      },
      counters(100.000162, 5),
      'shared',
      true,
    );
    await phone.store.recordListening([entry(15_000, 1)]);
    await phone.api.configureCloud('https://test.invalid', key, 'Phone');
    await phone.api.syncCloud('android');
    assert.equal((await phone.store.getWrappedSummary('all', '*')).listenedMs, 105_000);
    assert.equal((await phone.store.getWrappedSummary('all', '*')).totalPlays, 5);
    phone.database.db.exec(
      "CREATE TRIGGER prevent_rewrite BEFORE DELETE ON tracks BEGIN SELECT RAISE(ABORT,'unchanged rounded history must not be rewritten'); END",
    );
    await phone.api.syncCloud('android');
    assert.equal((await phone.store.getWrappedSummary('all', '*')).listenedMs, 105_000);
    await phone.store.recordListening([entry(5_000, 1)]);
    offline = true;
    await assert.rejects(phone.api.syncCloud('android'), /offline/);
    assert.equal((await phone.store.getWrappedSummary('all', '*')).listenedMs, 110_000);
    offline = false;
    await phone.api.syncCloud('android');
    const all = protocol.aggregate(await client.read());
    const song = Object.values(all).find(
      (c) => c.meta.kind === 'track' && c.meta.period === 'all',
    )!;
    assert.ok(Math.abs(song.seconds - 110.000162) < 1e-6);
    assert.equal(song.plays, 6);
    assert.equal(
      Object.values(all).find((c) => c.meta.kind === 'album' && c.meta.period === 'all')!.seconds,
      20,
    );
    const portable = await phone.store.exportWrappedBackup();
    assert.ok(!portable.includes(key));
    assert.ok(!portable.includes((await phone.store.readCloudSyncState()).deviceId));
    assert.ok(phone.backups() >= 4);
    await phone.api.disconnectCloud();
    assert.equal((await phone.api.cloudStatus()).configured, false);
  } finally {
    db.close();
    phone.database.db.close();
  }
});
