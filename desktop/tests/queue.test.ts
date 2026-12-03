import assert from 'node:assert/strict';
import test from 'node:test';
import { buildQueue, moveQueueItem, nextPlaybackMode, nextQueueIndex, previousQueueIndex } from '../src/playback/queue';
import type { DesktopTrack } from '../src/library/types';

function track(path: string, title: string): DesktopTrack {
  return { path, title, artist: '', album: '', trackNumber: '', artworkUri: null, uri: `file://${path}` };
}

const tracks = [track('z.mp3', 'Zulu'), track('a.mp3', 'Alpha'), track('m.mp3', 'Mike')];

test('cycles through folder, title, shuffle, and listed playback modes', () => {
  assert.equal(nextPlaybackMode('folder'), 'title');
  assert.equal(nextPlaybackMode('title'), 'shuffle');
  assert.equal(nextPlaybackMode('shuffle'), 'listed');
  assert.equal(nextPlaybackMode('listed'), 'folder');
});

test('builds filename and title queues around the selected track', () => {
  assert.deepEqual(buildQueue(tracks, tracks[0], 'folder').tracks.map((item) => item.path), ['a.mp3', 'm.mp3', 'z.mp3']);
  assert.deepEqual(buildQueue(tracks, tracks[0], 'title').tracks.map((item) => item.title), ['Alpha', 'Mike', 'Zulu']);
  assert.deepEqual(buildQueue(tracks, tracks[1], 'listed').tracks.map((item) => item.path), ['z.mp3', 'a.mp3', 'm.mp3']);
});

test('shuffle starts with the selected track and avoids the previous upcoming order', () => {
  const result = buildQueue(tracks, tracks[0], 'shuffle', ['z.mp3', 'a.mp3', 'm.mp3'], () => 0.9);
  assert.equal(result.tracks[0].path, 'z.mp3');
  assert.notDeepEqual(result.tracks.slice(1).map((item) => item.path), ['a.mp3', 'm.mp3']);
});

test('repeat-one holds the current queue position while repeat-all wraps', () => {
  assert.equal(nextQueueIndex(1, 3, 'one'), 1);
  assert.equal(nextQueueIndex(2, 3, 'all'), 0);
  assert.equal(previousQueueIndex(0, 3), 2);
});

test('reorders upcoming queue entries without moving across the current song', () => {
  assert.deepEqual(moveQueueItem(['current', 'a', 'b', 'c'], 0, 2, 1), ['current', 'b', 'a', 'c']);
  assert.deepEqual(moveQueueItem(['a', 'current', 'b', 'c'], 1, 0, 2), ['a', 'current', 'b', 'c']);
  assert.deepEqual(moveQueueItem(['a', 'current', 'b', 'c'], 1, 3, 2), ['a', 'current', 'c', 'b']);
});
