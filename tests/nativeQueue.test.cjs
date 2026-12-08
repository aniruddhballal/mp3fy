const assert = require('node:assert/strict');
const test = require('node:test');
const { applyPlaybackQueue } = require('../src/features/playback/nativeQueue.ts');

test('large Android queue changes are one native transaction without per-track edits', () => {
  const calls = [];
  const player = new Proxy({ setQueue: (...args) => calls.push(args) }, {
    get(target, key) { if (key in target) return target[key]; throw new Error(`Unexpected native operation ${String(key)}`); },
  });
  const tracks = Array.from({ length: 2000 }, (_, i) => ({ uri: `song-${i}`, name: `Song ${i}` }));
  assert.equal(applyPlaybackQueue(player, tracks, 1200, false), true);
  assert.equal(applyPlaybackQueue(player, tracks.toReversed(), 799, true), true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0][0].length, 2000);
  assert.deepEqual(calls[1].slice(1), [799, true]);
  assert.deepEqual(calls[0][0][0], { uri: 'song-0' });
});

test('invalid selections never touch the player', () => {
  assert.equal(applyPlaybackQueue({}, [], 0, false), false);
  assert.equal(applyPlaybackQueue({}, [{ uri: 'a' }], -1, true), false);
});
