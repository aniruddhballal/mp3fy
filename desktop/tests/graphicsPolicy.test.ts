import assert from 'node:assert/strict';
import test from 'node:test';
import { useSoftwareRendering } from '../src/graphicsPolicy';

test('software rendering is scoped to the affected Linux NVIDIA path', () => {
  assert.equal(useSoftwareRendering('linux', true), true);
  assert.equal(useSoftwareRendering('linux', false), false);
  assert.equal(useSoftwareRendering('win32', true), false);
  assert.equal(useSoftwareRendering('darwin', true), false);
});
