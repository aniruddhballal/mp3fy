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
  assert.equal(loaded.durationSeconds, null);
});

test('reads embedded album track number and audio duration for list rows', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'mp3fy-tagged-'));
  try {
    const frame = (id: string, value: string) => {
      const data = Buffer.from(`\x00${value}`, 'latin1');
      const header = Buffer.alloc(10);
      header.write(id);
      header.writeUInt32BE(data.length, 4);
      return Buffer.concat([header, data]);
    };
    const tags = Buffer.concat([frame('TIT2', 'Sample song'), frame('TPE1', 'Sample artist'), frame('TALB', 'Sample album'), frame('TRCK', '3/24')]);
    const header = Buffer.from([0x49, 0x44, 0x33, 3, 0, 0, 0, 0, 0, 0]);
    for (let i = 0; i < 4; i++) header[9 - i] = (tags.length >> (7 * i)) & 0x7f;
    // MPEG-1 Layer III, 128 kbps / 44.1 kHz frames for parser coverage.
    const audioFrame = Buffer.alloc(417);
    audioFrame.set([0xff, 0xfb, 0x90, 0x00]);
    const filePath = path.join(directory, 'tagged.mp3');
    await writeFile(filePath, Buffer.concat([header, tags, ...Array(20).fill(audioFrame)]));
    const track = await loadTrackDetails(filePath);
    assert.equal(track.title, 'Sample song');
    assert.equal(track.artist, 'Sample artist');
    assert.equal(track.album, 'Sample album');
    assert.equal(track.trackNumber, '3');
    assert.ok(track.durationSeconds! > 0);
    assert.ok(Number.isFinite(track.durationSeconds));
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
