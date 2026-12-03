import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { serveMedia } from '../src/library/mediaServer';

test('serves full and partial local media responses for browser playback and seeking', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'mp3fy-media-'));
  const filePath = path.join(directory, 'fixture.mp3');
  const bytes = Uint8Array.from({ length: 256 }, (_, index) => index);
  await writeFile(filePath, bytes);
  const mediaUrl = `mp3fy-media://track?path=${encodeURIComponent(filePath)}`;
  try {
    const full = await serveMedia(new Request(mediaUrl));
    assert.equal(full.status, 200);
    assert.equal(full.headers.get('accept-ranges'), 'bytes');
    assert.deepEqual(new Uint8Array(await full.arrayBuffer()), bytes);

    const partial = await serveMedia(new Request(mediaUrl, { headers: { Range: 'bytes=100-119' } }));
    assert.equal(partial.status, 206);
    assert.equal(partial.headers.get('content-range'), 'bytes 100-119/256');
    assert.deepEqual(new Uint8Array(await partial.arrayBuffer()), bytes.slice(100, 120));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
