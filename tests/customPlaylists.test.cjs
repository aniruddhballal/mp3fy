const assert = require('node:assert/strict');
const test = require('node:test');
const { isCustomPlaylist, playlistTracks, movePlaylistSong } = require('../src/features/library/customPlaylistModel.ts');

test('custom playlists reference existing songs across folders in their chosen order', () => {
  const tracks = [
    { uri: 'folder-a/song-a.mp3', folderUri: 'folder-a', name: 'song-a.mp3' },
    { uri: 'folder-b/song-b.mp3', folderUri: 'folder-b', name: 'song-b.mp3' },
  ];
  const selected = playlistTracks(['folder-b/song-b.mp3', 'missing.mp3', 'folder-a/song-a.mp3'], tracks);
  assert.deepEqual(selected, [tracks[1], tracks[0]]);
  assert.equal(selected[0], tracks[1]);
  assert.deepEqual(tracks.map((track) => track.folderUri), ['folder-a', 'folder-b']);
});

test('reordering does not mutate the stored playlist or its song references', () => {
  const original = ['a', 'b', 'c'];
  assert.deepEqual(movePlaylistSong(original, 2, 0), ['c', 'a', 'b']);
  assert.deepEqual(original, ['a', 'b', 'c']);
});

test('rejects invalid persisted playlists', () => {
  assert.equal(isCustomPlaylist({ id: 'one', name: 'Five songs', imageUri: null, trackUris: ['a'] }), true);
  assert.equal(isCustomPlaylist({ id: 'one', name: '', imageUri: null, trackUris: ['a'] }), false);
  assert.equal(isCustomPlaylist({ id: 'one', name: 'Songs', imageUri: null, trackUris: [9] }), false);
});
