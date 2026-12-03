import assert from 'node:assert/strict';
import test from 'node:test';
import { movePlaylistTrack } from '../src/library/playlistModel';

test('moves playlist tracks while preserving order at the boundaries', () => {
  assert.deepEqual(movePlaylistTrack(['a', 'b', 'c'], 'b', -1), ['b', 'a', 'c']);
  assert.deepEqual(movePlaylistTrack(['a', 'b', 'c'], 'b', 1), ['a', 'c', 'b']);
  assert.deepEqual(movePlaylistTrack(['a', 'b', 'c'], 'a', -1), ['a', 'b', 'c']);
  assert.deepEqual(movePlaylistTrack(['a', 'b', 'c'], 'missing', 1), ['a', 'b', 'c']);
});
