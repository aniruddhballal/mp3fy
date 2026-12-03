import assert from 'node:assert/strict';
import test from 'node:test';
import { backfillWrappedGroups, inferWrappedFolder } from '../src/wrapped/backfill';
import type { DesktopTrack } from '../src/library/types';
import { EMPTY_WRAPPED_STATE, recordListening, topWrappedArtists } from '../src/wrapped/wrappedState';
const track: DesktopTrack = { path: '/music/Album/song.mp3', title: 'Song', artist: 'Artist', album: 'Album', trackNumber: '1', artworkUri: null, uri: '' };

test('legacy totals gain album and deepest folder rankings for all time and each recorded day without altering counts or duration', () => {
  const recorded = recordListening(EMPTY_WRAPPED_STATE, track, 80, '2026-12-03', true);
  const legacy = { ...recorded, albumTotals: {}, dailyAlbumTotals: {} };
  const result = backfillWrappedGroups(legacy, [track], ['/music', '/music/Album']);
  assert.equal(result.albumTotals!.album.listeningSeconds, 80);
  assert.equal(result.collectionTotals!['folder:/music/Album'].listeningSeconds, 80);
  assert.deepEqual(result.dailyCollectionTotals!['2026-12-03'], result.collectionTotals);
  assert.deepEqual(result.dailyAlbumTotals!['2026-12-03'], result.albumTotals);
  assert.deepEqual(result.trackTotals, legacy.trackTotals);
  assert.deepEqual(result.dailySeconds, legacy.dailySeconds);
  assert.deepEqual(topWrappedArtists(result), topWrappedArtists(legacy));
  assert.deepEqual(backfillWrappedGroups(result, [track], ['/music', '/music/Album']), result);
});

test('recorded playlist attribution is never reassigned to a folder or counted twice', () => {
  const recorded = recordListening(EMPTY_WRAPPED_STATE, track, 30, '2026-12-03', true, { id: 'favorites', name: 'Favorites', kind: 'playlist' });
  assert.deepEqual(backfillWrappedGroups(recorded, [track], ['/music']), recorded);
});

test('missing metadata and foreign Android song identifiers do not invent an album or folder', () => {
  const legacy = { trackTotals: { foreign: { title: 'Song', artist: 'Artist', plays: 16, listeningSeconds: 50 } }, dailySeconds: { '2026-12-03': 50 } };
  const result = backfillWrappedGroups(legacy, [], ['/music']);
  assert.deepEqual(result.albumTotals, {});
  assert.deepEqual(result.collectionTotals, {});
  assert.equal(result.trackTotals.foreign.plays, 16);
});

test('legacy playback resumes with its most specific library folder as the source', () => {
  assert.deepEqual(inferWrappedFolder(track.path, ['/music', '/music/Album']), { id: '/music/Album', name: 'Album', kind: 'folder' });
  assert.equal(inferWrappedFolder('android-wrapped:foreign', ['/music']), null);
});
