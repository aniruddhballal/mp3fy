import assert from 'node:assert/strict';
import test from 'node:test';
import { createBufferedWriter } from '../src/storage/bufferedWriter';

test('flush saves the latest staged snapshot and avoids redundant writes', async () => {
  const saved: number[] = [];
  const writer = createBufferedWriter<number>(async value => { saved.push(value); });
  writer.stage(1);
  writer.stage(2);
  await writer.flush();
  await writer.flush();
  assert.deepEqual(saved, [2]);
});

test('updates during an in-flight save coalesce without losing the newest state', async () => {
  const saved: number[] = [];
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const writer = createBufferedWriter<number>(async value => {
    saved.push(value);
    if (value === 1) await gate;
  });
  writer.stage(1);
  const pending = writer.flush();
  writer.stage(2);
  writer.stage(3);
  release();
  await pending;
  await writer.flush();
  assert.deepEqual(saved, [1, 3]);
});

test('a failed save remains dirty and can be flushed again', async () => {
  let attempts = 0;
  const saved: number[] = [];
  const writer = createBufferedWriter<number>(async value => {
    if (++attempts === 1) throw new Error('disk unavailable');
    saved.push(value);
  });
  writer.stage(7);
  await assert.rejects(writer.flush(), /disk unavailable/);
  await writer.flush();
  assert.deepEqual(saved, [7]);
});
