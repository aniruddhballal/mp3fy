import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { loadTrackDetails, trackFromPath } from '../src/library/metadata';
import { scanFolder } from '../src/library/scanFolder';

test('recursively scans MP3 files and ignores other file types', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'mp3fy-library-'));
  try {
    await mkdir(path.join(directory, 'nested'));
    await writeFile(path.join(directory, 'Artist - Zebra.mp3'), 'not real audio');
    await writeFile(path.join(directory, 'nested', 'Artist - Alpha.MP3'), 'not real audio');
    await writeFile(path.join(directory, 'nested', 'ignore.txt'), 'ignore');
    const tracks = await scanFolder(directory);
    assert.deepEqual(tracks.map((track) => track.title), ['Alpha', 'Zebra']);
    assert.equal(tracks[0].artist, 'Artist');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('uses safe filename fallback metadata and a media protocol URI', async () => {
  const filePath = path.join('C:', 'Music', 'Album - Track.mp3');
  const fallback = trackFromPath(filePath);
  assert.equal(fallback.title, 'Track');
  assert.equal(fallback.artist, 'Album');
  assert.match(fallback.uri, /^mp3fy-media:\/\/track\?path=/);

  const loaded = await loadTrackDetails(path.join('C:', 'Music', 'Unreadable.mp3'));
  assert.equal(loaded.title, 'Unreadable');
  assert.equal(loaded.artist, '');
});
