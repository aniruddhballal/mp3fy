import assert from 'node:assert/strict';
import test from 'node:test';
import { isTrackInFolder } from '../src/library/folderPaths';

test('matches folder descendants without matching similarly named folders', () => {
  assert.equal(isTrackInFolder('C:\\Music\\Album\\song.mp3', 'c:/music'), true);
  assert.equal(isTrackInFolder('/home/user/music/song.mp3', '/home/user/music'), true);
  assert.equal(isTrackInFolder('C:\\Music Videos\\song.mp3', 'C:\\Music'), false);
});
