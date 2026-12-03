import assert from 'node:assert/strict';
import test from 'node:test';
import { parseByteRange } from '../src/library/mediaRange';

test('parses full, bounded, suffix, and invalid byte ranges', () => {
  assert.equal(parseByteRange(null, 100), null);
  assert.deepEqual(parseByteRange('bytes=0-9', 100), { start: 0, end: 9 });
  assert.deepEqual(parseByteRange('bytes=90-', 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange('bytes=-10', 100), { start: 90, end: 99 });
  assert.deepEqual(parseByteRange('bytes=95-200', 100), { start: 95, end: 99 });
  assert.equal(parseByteRange('bytes=100-110', 100), 'invalid');
});
