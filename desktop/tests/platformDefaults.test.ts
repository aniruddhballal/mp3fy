import assert from 'node:assert/strict';
import test from 'node:test';
import { platformDefaults, WINDOWS_MASTER_FOLDER, WINDOWS_WRAPPED_FOLDER } from '../src/platformDefaults';

test('Windows defaults point to the configured master music and Wrapped folders', () => {
  assert.deepEqual(platformDefaults('win32'), { musicFolder: WINDOWS_MASTER_FOLDER, wrappedFolder: WINDOWS_WRAPPED_FOLDER });
  assert.equal(WINDOWS_MASTER_FOLDER, 'E:\\music');
  assert.equal(WINDOWS_WRAPPED_FOLDER, 'E:\\music\\wrapped data');
});

test('Ubuntu and macOS keep their existing user-selected folder flow', () => {
  assert.equal(platformDefaults('linux'), null);
  assert.equal(platformDefaults('darwin'), null);
  assert.equal(platformDefaults('win32', true), null);
});
