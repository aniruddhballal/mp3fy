import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_WRAPPED_STATE, recordListening, topWrappedGroups, wrappedStateForDays } from '../src/wrapped/wrappedState';
import { exportWrappedBackup, parseWrappedBackup, mergeWrappedState } from '../src/wrapped/backup';
import type { DesktopTrack } from '../src/library/types';
const track: DesktopTrack = { path: '/music/a.mp3', title: 'Song', artist: 'Artist', album: 'Album', trackNumber: '1', artworkUri: null, uri: '' };

test('albums combine songs by listening time; collections count only their playback source', () => {
  let state = recordListening(EMPTY_WRAPPED_STATE, track, 40, '2026-12-02', true, { id: 'a', name: 'Favorites', kind: 'playlist' });
  state = recordListening(state, { ...track, path: '/music/b.mp3', album: ' album ' }, 80, '2026-12-03', false, { id: '/music', name: 'Music', kind: 'folder' });
  assert.equal(topWrappedGroups(state.albumTotals)[0].listeningSeconds, 120);
  assert.deepEqual(topWrappedGroups(state.collectionTotals).map(row => [row.name, row.listeningSeconds]), [['Music', 80], ['Favorites', 40]]);
  const day = wrappedStateForDays(state, ['2026-12-02']);
  assert.equal(topWrappedGroups(day.albumTotals)[0].listeningSeconds, 40);
  assert.equal(topWrappedGroups(day.collectionTotals)[0].name, 'Favorites');
  const restored = parseWrappedBackup(exportWrappedBackup(state));
  assert.deepEqual(restored.albumTotals, state.albumTotals);
  assert.deepEqual(restored.dailyCollectionTotals, state.dailyCollectionTotals);
  assert.equal(topWrappedGroups(mergeWrappedState(state, restored).albumTotals)[0].listeningSeconds, 240);
});

test('missing album/source does not invent attribution and rankings cap at five', () => {
  const state = recordListening(EMPTY_WRAPPED_STATE, { ...track, album: '' }, 12, '2026-12-03');
  assert.deepEqual(state.albumTotals, {});
  assert.deepEqual(state.collectionTotals, {});
  assert.equal(state.trackTotals[track.path].listeningSeconds, 12);
  const groups = Object.fromEntries(Array.from({ length: 8 }, (_, i) => [String(i), { name: String(i), listeningSeconds: i + 1 }]));
  assert.deepEqual(topWrappedGroups(groups).map(row => row.name), ['7', '6', '5', '4', '3']);
});
