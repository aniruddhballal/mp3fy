import assert from 'node:assert/strict';
import test from 'node:test';
import { trackDurationLabel } from '../src/renderer/trackPresentation';

test('formats metadata durations without rounding into the next minute', () => {
  assert.equal(trackDurationLabel(214.204), '3:34');
  assert.equal(trackDurationLabel(59.9), '0:59');
  assert.equal(trackDurationLabel(3601), '60:01');
});

test('handles unavailable durations in old caches and invalid metadata', () => {
  for (const value of [undefined, null, 0, -1, NaN, Infinity]) {
    assert.equal(trackDurationLabel(value), '—');
  }
});
