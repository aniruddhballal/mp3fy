import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { WrappedDatabase } from '../src/storage/wrappedDatabase';
import { EMPTY_WRAPPED_STATE, recordListening } from '../src/wrapped/wrappedState';
import { exportWrappedBackup, parseWrappedBackup } from '../src/wrapped/backup';

const track = { path: '/song.mp3', title: 'Song', artist: 'Artist', album: 'Album', trackNumber: '1', artworkUri: null, uri: '' };

test('SQLite persists normalized history, changes only dirty rows, and survives reopening and backup export', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'mp3fy-sqlite-'));
  let database: WrappedDatabase | undefined;
  let inspection: DatabaseSync | undefined;
  try {
    const filename = path.join(directory, 'history.db');
    database = new WrappedDatabase(filename);
    assert.equal(database.migrated, false);
    const source = { id: '/music', name: 'Music', kind: 'folder' as const };
    const first = recordListening(EMPTY_WRAPPED_STATE, track, 40, '2026-12-03', true, source);
    database.save(first);
    assert.equal(database.migrated, true);
    assert.deepEqual(database.load(), first);
    inspection = new DatabaseSync(filename);
    inspection.exec('CREATE TABLE audit (row TEXT); CREATE TRIGGER track_change AFTER INSERT ON track_totals BEGIN INSERT INTO audit VALUES (NEW.path); END;');
    database.save(first);
    assert.equal(inspection.prepare('SELECT count(*) AS n FROM audit').get()!.n, 0);
    const next = recordListening(first, track, 5, '2026-12-04', false, source);
    database.save(next);
    assert.equal(inspection.prepare('SELECT count(*) AS n FROM tracks').get()!.n, 1, 'song metadata is not repeated per day');
    assert.equal(inspection.prepare('SELECT count(*) AS n FROM audit').get()!.n, 2, 'only all-time and changed day rows update');
    database.close();
    database = new WrappedDatabase(filename);
    assert.deepEqual(database.load(), next);
    assert.deepEqual(parseWrappedBackup(exportWrappedBackup(database.load())), next);
    const invalid = { ...next, dailySeconds: { ...next.dailySeconds, '2026-12-05': NaN } };
    assert.throws(() => database!.save(invalid));
    assert.deepEqual(database.load(), next, 'failed transaction cannot partially overwrite history');
    database.save(EMPTY_WRAPPED_STATE);
    assert.equal(Object.keys(database.load().trackTotals).length, 0);
  } finally {
    inspection?.close();
    database?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
