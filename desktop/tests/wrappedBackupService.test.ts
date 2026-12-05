import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, mkdir, readFile, writeFile, readdir, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { WrappedBackupService, BACKUP_FILENAME } from '../src/storage/wrappedBackup';
import { exportWrappedBackup, parseWrappedBackup } from '../src/wrapped/backup';
import { EMPTY_WRAPPED_STATE, recordListening } from '../src/wrapped/wrappedState';
const track = { path: '/song.mp3', title: 'Song', artist: 'Artist', album: 'Album', trackNumber: '1', uri: '', artworkUri: null };

test('folder is remembered, manual saves overwrite one verified file, and scheduled/close flushes preserve latest history', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mp3fy-backup-'));
  try {
    const folder = path.join(root, 'external'); await mkdir(folder);
    const settings = path.join(root, 'profile', 'mp3fy-backup-settings.json');
    let state = recordListening(EMPTY_WRAPPED_STATE, track, 30, '2026-12-03', true);
    let reads = 0;
    let onSaved = () => {};
    const service = new WrappedBackupService(settings, async () => { reads++; return state; }, async () => {}, () => onSaved(), 10);
    assert.equal((await service.getStatus()).folder, null);
    await service.configure(folder);
    const destination = path.join(folder, BACKUP_FILENAME);
    state = recordListening(state, track, 10, '2026-12-03');
    await service.save();
    assert.equal(parseWrappedBackup(await readFile(destination, 'utf8')).trackTotals[track.path].listeningSeconds, 40);
    state = recordListening(state, track, 5, '2026-12-03');
    service.schedule(); service.schedule(); service.schedule();
    await service.flush();
    assert.equal(parseWrappedBackup(await readFile(destination, 'utf8')).trackTotals[track.path].listeningSeconds, 45);
    assert.equal(reads, 3, 'updates coalesce to one snapshot per write');
    assert.deepEqual(await readdir(folder), [BACKUP_FILENAME]);
    const reopened = new WrappedBackupService(settings, async () => state, async () => {});
    assert.equal((await reopened.getStatus()).folder, folder);
    assert.ok((await reopened.getStatus()).lastSavedAt);
    // Await the actual completion notification, rather than assuming a verified
    // disk write will finish inside a fixed 500 ms polling budget on Windows.
    await new Promise<void>((resolve, reject) => {
      const deadline = setTimeout(() => reject(new Error('Scheduled backup did not finish')), 10000);
      onSaved = () => { clearTimeout(deadline); resolve(); };
      state = recordListening(state, track, 5, '2026-12-03');
      service.schedule();
    });
    assert.equal((await service.getStatus()).error, null);
    assert.equal(parseWrappedBackup(await readFile(destination, 'utf8')).trackTotals[track.path].listeningSeconds, 50);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('existing valid backup can restore a fresh profile and is preserved before replacement', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mp3fy-backup-restore-'));
  try {
    const existing = exportWrappedBackup(recordListening(EMPTY_WRAPPED_STATE, track, 90, '2026-12-03', true));
    await writeFile(path.join(root, BACKUP_FILENAME), existing);
    let state = EMPTY_WRAPPED_STATE;
    const service = new WrappedBackupService(path.join(root, 'settings.json'), async () => state, async contents => { state = parseWrappedBackup(contents); });
    await service.configure(root);
    assert.equal(state.trackTotals[track.path].listeningSeconds, 90);
    const previous = (await readdir(root)).find(name => name.endsWith('.previous.json'))!;
    assert.equal(await readFile(path.join(root, previous), 'utf8'), existing);
    await service.save();
    assert.equal(parseWrappedBackup(await readFile(path.join(root, BACKUP_FILENAME), 'utf8')).trackTotals[track.path].plays, 1);
  } finally { await rm(root, { recursive: true, force: true }); }
});

test('invalid existing files and unavailable destinations never silently destroy the previous backup', async () => {
  const root = await mkdtemp(path.join(tmpdir(), 'mp3fy-backup-errors-'));
  try {
    const folder = path.join(root, 'external'); await mkdir(folder);
    const file = path.join(folder, BACKUP_FILENAME); await writeFile(file, 'keep this file');
    const service = new WrappedBackupService(path.join(root, 'settings.json'), async () => EMPTY_WRAPPED_STATE, async () => {});
    await assert.rejects(service.configure(folder));
    assert.equal((await service.getStatus()).folder, null);
    assert.equal(await readFile(file, 'utf8'), 'keep this file');
    await writeFile(file, exportWrappedBackup(EMPTY_WRAPPED_STATE)); await service.configure(folder);
    const before = await readFile(file, 'utf8');
    await rename(folder, path.join(root, 'disconnected'));
    service.schedule(); await assert.rejects(service.flush());
    assert.ok((await service.getStatus()).error);
    assert.equal(await readFile(path.join(root, 'disconnected', BACKUP_FILENAME), 'utf8'), before);
    await rename(path.join(root, 'disconnected'), folder); await service.save();
    assert.equal((await service.getStatus()).error, null);
  } finally { await rm(root, { recursive: true, force: true }); }
});
