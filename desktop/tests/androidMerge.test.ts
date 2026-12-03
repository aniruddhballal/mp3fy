import assert from 'node:assert/strict';
import test from 'node:test';
import { importWrappedHistory } from '../src/wrapped/importHistory';
import { exportWrappedBackup, parseWrappedBackup } from '../src/wrapped/backup';
import { EMPTY_WRAPPED_STATE, recordListening, wrappedStateForPeriod, totalWrappedSeconds } from '../src/wrapped/wrappedState';
import { WrappedDatabase } from '../src/storage/wrappedDatabase';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
const track = { path: '/music/Oppenheimer/Artist - Song.mp3', title: 'Song', artist: 'Artist', album: 'Album', trackNumber: '1', uri: '', artworkUri: null };
const folders = ['/music/Oppenheimer'];
function backup(extra = 0) {
  return JSON.stringify({ format: 'mp3fy-wrapped', version: 1, createdAt: extra ? `2026-12-04T10:00:00.${String(extra).padStart(3, '0')}Z` : '2026-12-03T10:00:00Z', futureField: { preserved: true }, tracks: [{ songKey: 'id', fileName: 'Artist - Song.mp3', title: 'Song', artist: 'Artist' }], periods: [
    { grain: 'all', period: '*', songKey: 'id', listenedMs: (300+extra)*1000, plays: 30+extra/10 },
    { grain: 'year', period: '2026', songKey: 'id', listenedMs: (300+extra)*1000, plays: 30+extra/10 },
    { grain: 'month', period: '2026-11', songKey: 'id', listenedMs: 120000, plays: 12 },
    { grain: 'month', period: '2026-12', songKey: 'id', listenedMs: (80+extra)*1000, plays: 8+extra/10 },
    { grain: 'day', period: '2026-12-03', songKey: 'id', listenedMs: (80+extra)*1000, plays: 8+extra/10 },
  ], days: [{ period: '2026-10-24', listenedMs: 100000 }, { period: '2026-11-15', listenedMs: 120000 }, { period: '2026-12-03', listenedMs: (80+extra)*1000 }], months: [{ period: '2026-10', listenedMs: 100000 }, { period: '2026-11', listenedMs: 120000 }, { period: '2026-12', listenedMs: (80+extra)*1000 }] });
}

test('Android merge matches local songs, preserves all totals and recovers a missing month without inventing daily details', () => {
  const current = recordListening(EMPTY_WRAPPED_STATE, track, 20, '2026-12-03', true, { id: folders[0], name: 'Oppenheimer', kind: 'folder' });
  const { state, report } = importWrappedHistory(current, backup(), [track], folders);
  assert.equal(report.matched, 1);
  assert.equal(Object.keys(state.trackTotals).length, 1);
  assert.equal(state.trackTotals[track.path].plays, 31);
  assert.equal(totalWrappedSeconds(state), 320);
  assert.equal(state.trackTotals[track.path].listeningSeconds, 320);
  assert.equal(wrappedStateForPeriod(state, 'year', '2026-12-03').trackTotals[track.path].listeningSeconds, 320);
  assert.equal(wrappedStateForPeriod(state, 'month', '2026-10-24').trackTotals[track.path].listeningSeconds, 100);
  assert.equal(wrappedStateForPeriod(state, 'month', '2026-12-03').trackTotals[track.path].listeningSeconds, 100);
  assert.equal(state.dailyTrackTotals?.['2026-10-24'], undefined);
  assert.equal(state.albumTotals?.album.listeningSeconds, 320);
  assert.equal(state.collectionTotals?.[`folder:${folders[0]}`].listeningSeconds, 320);
  assert.equal(importWrappedHistory(state, JSON.stringify(JSON.parse(backup()), null, 2), [track], folders).state, state);
  const next = importWrappedHistory(state, backup(60), [track], folders).state;
  assert.equal(next.trackTotals[track.path].listeningSeconds, 380);
  assert.equal(next.trackTotals[track.path].plays, 37);
  assert.equal(totalWrappedSeconds(next), 380);
  const heard = recordListening(next, track, 5, '2026-12-03', false, { id: folders[0], name: 'Oppenheimer', kind: 'folder' });
  assert.equal(wrappedStateForPeriod(heard, 'year', '2026-12-03').trackTotals[track.path].listeningSeconds, 385);
  assert.equal(JSON.parse(Object.values(next.sourceBackups!)[0]).futureField.preserved, true);
  const later = importWrappedHistory(heard, backup(90), [track], folders).state;
  assert.equal(later.trackTotals[track.path].listeningSeconds, 415);
  assert.equal(later.trackTotals[track.path].plays, 40);
  assert.equal(totalWrappedSeconds(later), 415);
});

test('ambiguous local folders keep Android identity and unknown source, while still recovering an unambiguous album', () => {
  const { state, report } = importWrappedHistory(EMPTY_WRAPPED_STATE, backup(), [track, { ...track, path: '/other/Artist - Song.mp3' }], folders);
  assert.equal(report.ambiguous, 1);
  assert.equal(state.trackTotals['android-wrapped:id'].plays, 30);
  assert.deepEqual(state.collectionTotals, {});
  assert.equal(state.albumTotals?.album.listeningSeconds, 300);
});

test('SQLite and desktop backup round-trip historical periods and original Android source without losing data', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'mp3fy-import-')); let db: WrappedDatabase | undefined;
  try {
    const state = importWrappedHistory(EMPTY_WRAPPED_STATE, backup(), [track], folders).state;
    db = new WrappedDatabase(path.join(directory, 'wrapped.db')); db.save(state); db.close();
    db = new WrappedDatabase(path.join(directory, 'wrapped.db'));
    const restored = db.load();
    assert.equal(restored.archivedPeriods?.['year:2026'].trackTotals[track.path].plays, 30);
    assert.equal(restored.sourceBackups?.['android-v1:2026-12-03T10:00:00Z'], backup());
    assert.deepEqual(parseWrappedBackup(exportWrappedBackup(restored)), restored);
    assert.equal(importWrappedHistory(restored, backup(), [track], folders).state, restored);
  } finally { db?.close(); await rm(directory, { recursive: true, force: true }); }
});
