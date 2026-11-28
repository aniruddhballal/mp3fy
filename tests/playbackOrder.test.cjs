const assert = require('node:assert/strict');
const test = require('node:test');
const { buildQueue, buildScopedQueue, nextPlaybackMode, restorePlaybackMode, restoreSavedPlaybackMode } = require('../src/features/playback/playbackOrder.ts');

const tracks = [
  { uri: 'a-z', folderUri: 'folder', name: 'Artist A - Zebra.mp3' },
  { uri: 'a-a', folderUri: 'folder', name: 'Artist A - Alpha.mp3' },
  { uri: 'b-b', folderUri: 'folder', name: 'Artist B - Beta.mp3' },
  { uri: 'other', folderUri: 'other-folder', name: 'Artist C - Other.mp3' },
];

test('playback mode cycles through filename, title, shuffle, and as listed order', () => {
  assert.equal(nextPlaybackMode('folder'), 'title');
  assert.equal(nextPlaybackMode('title'), 'shuffle');
  assert.equal(nextPlaybackMode('shuffle'), 'listed');
  assert.equal(nextPlaybackMode('listed'), 'folder');
  assert.equal(restorePlaybackMode('sequential'), 'title');
  assert.equal(restorePlaybackMode('shuffle'), 'shuffle');
  assert.equal(restorePlaybackMode('listed'), 'listed');
});

test('old custom playlist playback restores as listed without changing new filename mode', () => {
  assert.equal(restoreSavedPlaybackMode('folder', 'playlist-1'), 'listed');
  assert.equal(restoreSavedPlaybackMode('folder', 'playlist-1', 2), 'folder');
  assert.equal(restoreSavedPlaybackMode('folder', undefined), 'folder');
});

test('all modes stay inside the selected custom playlist and share sorting meanings with folders', () => {
  const customOrder = [tracks[2], tracks[0], tracks[3]];
  assert.deepEqual(buildScopedQueue(customOrder, tracks[0], 'listed').queue.map((track) => track.uri), ['b-b', 'a-z', 'other']);
  assert.deepEqual(buildScopedQueue(customOrder, tracks[0], 'folder').queue.map((track) => track.uri), ['a-z', 'b-b', 'other']);
  assert.deepEqual(buildScopedQueue(customOrder, tracks[0], 'title').queue.map((track) => track.uri), ['b-b', 'other', 'a-z']);
  assert.deepEqual(new Set(buildScopedQueue(customOrder, tracks[0], 'shuffle', [], () => 0.99).queue.map((track) => track.uri)), new Set(['a-z', 'b-b', 'other']));
});

test('as listed folder order matches the title-sorted folder screen', () => {
  assert.deepEqual(buildQueue(tracks, tracks[0], 'listed').queue.map((track) => track.uri), ['a-a', 'b-b', 'a-z']);
});

test('folder order groups artists by filename while title order sorts song titles', () => {
  assert.deepEqual(buildQueue(tracks, tracks[0], 'folder').queue.map((track) => track.uri), ['a-a', 'a-z', 'b-b']);
  assert.deepEqual(buildQueue(tracks, tracks[0], 'title').queue.map((track) => track.uri), ['a-a', 'b-b', 'a-z']);
  assert.deepEqual(buildQueue(tracks, tracks[0], 'title', [], Math.random, (track) => track.uri === 'a-z' ? 'Aardvark' : track.name).queue.map((track) => track.uri), ['a-z', 'a-a', 'b-b']);
});

test('returning to shuffle changes the upcoming order if it would repeat', () => {
  const first = buildQueue(tracks, tracks[0], 'shuffle', [], () => 0.99).queue;
  const next = buildQueue(tracks, tracks[0], 'shuffle', first.map((track) => track.uri), () => 0.99).queue;
  assert.equal(first[0].uri, tracks[0].uri);
  assert.equal(next[0].uri, tracks[0].uri);
  assert.notDeepEqual(next.map((track) => track.uri), first.map((track) => track.uri));
  assert.deepEqual(new Set(next.map((track) => track.uri)), new Set(first.map((track) => track.uri)));
});

test('a separately selected song remains playable when no selected folder contains it', () => {
  assert.deepEqual(buildQueue(tracks, tracks[3], 'folder').queue.map((track) => track.uri), ['other']);
});
