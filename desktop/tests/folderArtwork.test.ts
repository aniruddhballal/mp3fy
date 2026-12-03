import assert from 'node:assert/strict';
import test from 'node:test';
import { folderDisplayName } from '../src/library/folderPaths';

test('uses the final folder segment for the desktop home card', () => {
  assert.equal(folderDisplayName('C:\\Music\\Oppenheimer'), 'Oppenheimer');
  assert.equal(folderDisplayName('/home/user/Music'), 'Music');
});
