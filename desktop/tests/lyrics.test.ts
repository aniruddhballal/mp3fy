import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchLyrics } from '../src/lyrics/lyrics';

test('parses synced LRCLIB lyrics and keeps duplicate timestamps ordered', async () => {
  const result = await fetchLyrics({ title: 'Song', artist: 'Artist' }, async () => new Response(JSON.stringify({
    trackName: 'Song', artistName: 'Artist', albumName: 'Album', syncedLyrics: '[00:01.20]First\n[00:02.000][00:03]Second',
  }), { status: 200, headers: { 'content-type': 'application/json' } }));
  assert.deepEqual(result, {
    kind: 'synced', title: 'Song', artist: 'Artist', album: 'Album',
    lines: [{ timestampMs: 1200, text: 'First' }, { timestampMs: 2000, text: 'Second' }, { timestampMs: 3000, text: 'Second' }],
  });
});

test('returns not-found and network results distinctly', async () => {
  const missing = await fetchLyrics({ title: 'Missing', artist: 'Artist' }, async () => new Response('', { status: 404 }));
  assert.deepEqual(missing, { kind: 'not-found' });
  const offline = await fetchLyrics({ title: 'Song', artist: 'Artist' }, async () => { throw new Error('offline'); });
  assert.equal(offline.kind, 'error');
  assert.equal(offline.reason, 'network');
});
