import assert from 'node:assert/strict';
import test from 'node:test';
import { playbackShortcut } from '../src/renderer/shortcuts';

test('maps keyboard and media keys to playback actions', () => {
  assert.equal(playbackShortcut({ key: ' ', code: 'Space', ctrlKey: false, metaKey: false, altKey: false }), 'toggle');
  assert.equal(playbackShortcut({ key: 'Unidentified', code: 'MediaPlayPause', ctrlKey: false, metaKey: false, altKey: false }), 'toggle');
  assert.equal(playbackShortcut({ key: 'ArrowRight', code: 'ArrowRight', ctrlKey: false, metaKey: false, altKey: false }), 'next');
  assert.equal(playbackShortcut({ key: 'Unidentified', code: 'MediaTrackPrevious', ctrlKey: false, metaKey: false, altKey: false }), 'previous');
  assert.equal(playbackShortcut({ key: 'f', code: 'KeyF', ctrlKey: true, metaKey: false, altKey: false }), 'focus-search');
});

test('does not steal modified playback keys', () => {
  assert.equal(playbackShortcut({ key: ' ', code: 'Space', ctrlKey: true, metaKey: false, altKey: false }), null);
  assert.equal(playbackShortcut({ key: 'ArrowRight', code: 'ArrowRight', ctrlKey: false, metaKey: false, altKey: true }), null);
});
