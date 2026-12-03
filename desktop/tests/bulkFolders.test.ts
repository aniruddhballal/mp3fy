import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scanSubfolders } from '../src/library/scanFolder';

test('bulk scan returns separate music children with recursive tracks, skipping empty folders and parent files', async () => {
  const parent = await mkdtemp(path.join(tmpdir(), 'mp3fy-bulk-'));
  try {
    await mkdir(path.join(parent, 'Album B', 'Disc 2'), { recursive: true });
    await mkdir(path.join(parent, 'Album A'));
    await mkdir(path.join(parent, 'Empty'));
    await writeFile(path.join(parent, 'Album A', 'One.MP3'), 'fixture');
    await writeFile(path.join(parent, 'Album B', 'Disc 2', 'Two.mp3'), 'fixture');
    await writeFile(path.join(parent, 'Empty', 'cover.jpg'), 'fixture');
    await writeFile(path.join(parent, 'Loose.mp3'), 'fixture');
    if (process.platform !== 'win32') await symlink(parent, path.join(parent, 'Album B', 'loop'));
    const results = await scanSubfolders(parent);
    assert.deepEqual(results.map(result => path.basename(result.folderPath)), ['Album A', 'Album B']);
    assert.deepEqual(results.map(result => result.tracks.length), [1, 1]);
    assert.equal(results[1].tracks[0].path, path.join(parent, 'Album B', 'Disc 2', 'Two.mp3'));
    assert.deepEqual(await scanSubfolders(path.join(parent, 'Empty')), []);
    await assert.rejects(scanSubfolders(path.join(parent, 'Missing')));
  } finally {
    await rm(parent, { recursive: true, force: true });
  }
});
