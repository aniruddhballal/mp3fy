import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DesktopCloudSync } from '../src/cloud/service';
import { desktopCounters } from '../src/cloud/codec';
import { EMPTY_WRAPPED_STATE, recordListening } from '../src/wrapped/wrappedState';
import type { DesktopAppState } from '../src/library/types';
import { setup, counters, local, key } from '../../cloud-sync/tests/harness';
const track = {
  path: '/Music/song.mp3',
  title: 'Song',
  artist: 'Artist',
  album: 'Album',
  uri: '',
  artworkUri: null,
  trackNumber: '',
};
const initial = (): DesktopAppState => ({
  selectedFolderPath: '/Music',
  selectedFolderPaths: ['/Music'],
  cachedTracks: [track],
  playlists: [],
  playback: null,
  wrapped: recordListening(EMPTY_WRAPPED_STATE, track, 100, '2026-12-04', true),
});
const vault = {
  available: () => true,
  encrypt: (value: string) => Buffer.from(value).toString('base64'),
  decrypt: (value: string) => Buffer.from(value, 'base64').toString(),
};
test('desktop merge keeps late local listening, persists the marker, and remains stable after restart', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'mp3fy-cloud-service-'));
  const { db, client, request } = setup();
  let state = initial(),
    backups = 0,
    announced = 0;
  let late = false;
  const intercepted = (async (input: any, init: any) => {
    if (late && String(input).endsWith('/v1/state')) {
      late = false;
      state = { ...state, wrapped: recordListening(state.wrapped, track, 2, '2026-12-04', false) };
    }
    return request(input, init);
  }) as typeof fetch;
  const service = () =>
    new DesktopCloudSync(
      path.join(folder, 'credentials.json'),
      vault,
      async () => state,
      async (update) => {
        state = { ...state, ...update(state) };
      },
      async (engine) => {
        state = { ...state, cloudSync: engine };
      },
      async () => {
        backups++;
      },
      () => {
        announced++;
      },
      intercepted,
    );
  try {
    const desktop = service();
    await desktop.configure('https://test.invalid', key, 'Ubuntu');
    await desktop.sync('shared', true);
    assert.ok(state.cloudSync?.linked);
    assert.equal(backups, 1);
    await client.upload('windows-device-000001', counters(20, 1));
    late = true;
    await desktop.sync();
    assert.equal(state.wrapped.trackTotals[track.path].listeningSeconds, 122);
    assert.equal(state.wrapped.trackTotals[track.path].plays, 2);
    assert.equal(announced, 2);
    const restarted = service();
    await restarted.sync();
    assert.equal(state.wrapped.trackTotals[track.path].listeningSeconds, 122);
    assert.deepEqual(
      state.cloudSync!.materialized,
      desktopCounters(state.wrapped, state.cachedTracks),
    );
    const credentials = await readFile(path.join(folder, 'credentials.json'), 'utf8');
    assert.ok(!credentials.includes(key));
    await restarted.disconnect();
    assert.equal((await restarted.status()).linked, false);
    const identity = state.cloudSync!.deviceId;
    await restarted.configure('https://test.invalid', key, 'Ubuntu');
    assert.equal(state.cloudSync!.deviceId, identity);
    await restarted.disconnect();
    await restarted.configure('https://other.invalid', key, 'Ubuntu');
    assert.notEqual(state.cloudSync!.deviceId, identity);
    assert.equal(state.cloudSync!.linked, false);
    assert.equal(state.wrapped.trackTotals[track.path].listeningSeconds, 122);
  } finally {
    db.close();
    await rm(folder, { recursive: true, force: true });
  }
});

test('offline failures and an unavailable keyring preserve desktop history and linking state', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'mp3fy-cloud-service-'));
  let state = initial();
  const service = new DesktopCloudSync(
    path.join(folder, 'credentials.json'),
    vault,
    async () => state,
    async (update) => {
      state = { ...state, ...update(state) };
    },
    async (engine) => {
      state = { ...state, cloudSync: engine };
    },
    async () => {},
    () => {},
    async () => {
      throw new Error('offline');
    },
  );
  try {
    await service.configure('https://test.invalid', key, 'Ubuntu');
    const original = JSON.stringify(state.wrapped);
    await assert.rejects(service.sync('shared', true), /offline/);
    assert.equal(JSON.stringify(state.wrapped), original);
    assert.equal(state.cloudSync!.linked, false);
    assert.ok(state.cloudSync!.pendingSeed);
    const locked = new DesktopCloudSync(
      path.join(folder, 'other.json'),
      { ...vault, available: () => false },
      async () => state,
      async () => {},
      async () => {},
      async () => {},
      () => {},
    );
    await assert.rejects(locked.configure('https://test.invalid', key, 'Ubuntu'), /keyring/);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});
