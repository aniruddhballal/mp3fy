import assert from 'node:assert/strict';
import test from 'node:test';
import { folderDisplayName, isTrackInFolder } from '../src/library/folderPaths';

test('matches folder descendants without matching similarly named folders', () => {
  assert.equal(isTrackInFolder('C:\\Music\\Album\\song.mp3', 'c:/music'), true);
  assert.equal(isTrackInFolder('/home/user/music/song.mp3', '/home/user/music'), true);
  assert.equal(isTrackInFolder('C:\\Music Videos\\song.mp3', 'C:\\Music'), false);
});

test('keeps distinct Linux folders separate when their names differ only by case', () => {
  assert.equal(isTrackInFolder('/home/user/Music/song.mp3', '/home/user/music'), false);
  assert.equal(isTrackInFolder('/home/user/music/song.mp3', '/home/user/music'), true);
});

test('preserves literal backslashes in Linux folder names', () => {
  assert.equal(isTrackInFolder('/home/user/music\\live/song.mp3', '/home/user/music/live'), false);
  assert.equal(isTrackInFolder('/home/user/music\\live/song.mp3', '/home/user/music\\live'), true);
  assert.equal(folderDisplayName('/home/user/Music\\Live/'), 'Music\\Live');
});
