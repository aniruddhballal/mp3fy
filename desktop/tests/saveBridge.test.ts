import assert from 'node:assert/strict';
import test from 'node:test';
import { saveThroughBridge } from '../src/storage/saveBridge';
import type { DesktopAppState } from '../src/library/types';
import { EMPTY_WRAPPED_STATE } from '../src/wrapped/wrappedState';
const snapshot: DesktopAppState = { selectedFolderPath: '/music', selectedFolderPaths: ['/music'], cachedTracks: [], playlists: [], playback: null, wrapped: { ...EMPTY_WRAPPED_STATE, trackTotals: { song: { title: 'Retained', artist: 'Artist', plays: 4, listeningSeconds: 120 } } } };

test('hot-reloaded renderer sends full state to a legacy replacement handler', async () => {
  let persisted: Partial<DesktopAppState> = snapshot;
  await saveThroughBridge({ saveState: async value => { persisted = value; } }, snapshot, { playback: null });
  assert.deepEqual(persisted.wrapped, snapshot.wrapped);
  assert.deepEqual(persisted.selectedFolderPaths, ['/music']);
});

test('a current main process receives small patches through the dedicated API', async () => {
  let persisted: Partial<DesktopAppState> | undefined;
  await saveThroughBridge({ saveState: async () => { throw new Error('legacy API should not be used'); }, saveStatePatch: async value => { persisted = value; } }, snapshot, { playback: null });
  assert.deepEqual(persisted, { playback: null });
});
