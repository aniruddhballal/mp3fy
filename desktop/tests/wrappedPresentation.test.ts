import assert from 'node:assert/strict';
import test from 'node:test';
import { listeningDuration, listeningShare, shareLabel } from '../src/renderer/wrappedPresentation';

test('listening duration retains seconds for short and long sessions', () => {
  assert.equal(listeningDuration(0), '0s');
  assert.equal(listeningDuration(59.9), '59s');
  assert.equal(listeningDuration(80), '1m 20s');
  assert.equal(listeningDuration(4458.24), '1h 14m 18s');
  assert.equal(listeningDuration(NaN), '0s');
});
test('percentages use all listening time and handle empty or very small shares', () => {
  assert.equal(listeningShare(400, 500), 80);
  assert.equal(shareLabel(400, 500), '80%');
  assert.equal(shareLabel(1, 5000), '<0.1%');
  assert.equal(shareLabel(0, 0), '0%');
  assert.equal(shareLabel(12, 10), '100%');
});
