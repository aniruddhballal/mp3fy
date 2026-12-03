import assert from 'node:assert/strict';
import test from 'node:test';
import { exportWrappedBackup, mergeWrappedState, parseWrappedBackup } from '../src/wrapped/backup';
import type { DesktopWrappedState } from '../src/wrapped/wrappedState';

const state: DesktopWrappedState = {
  trackTotals: {
    'C:/Music/song.mp3': { title: 'Song', artist: 'Artist', listeningSeconds: 45, plays: 1 },
  },
  dailySeconds: { '2026-12-03': 45 },
};

test('desktop Wrapped backup round-trips its listening state', () => {
  const restored = parseWrappedBackup(exportWrappedBackup(state, '2026-12-03T10:00:00.000Z'));
  assert.deepEqual(restored, { ...state, dailyTrackTotals: {}, albumTotals: {}, collectionTotals: {}, dailyAlbumTotals: {}, dailyCollectionTotals: {} });
});

test('desktop Wrapped backup imports Android v1 totals', () => {
  const androidBackup = JSON.stringify({
    format: 'mp3fy-wrapped',
    version: 1,
    createdAt: '2026-12-03T10:00:00.000Z',
    tracks: [{ songKey: 'song-key', title: 'Song', artist: 'Artist' }],
    periods: [
      { grain: 'all', period: '*', songKey: 'song-key', listenedMs: 60000, plays: 2 },
      { grain: 'day', period: '2026-12-03', songKey: 'song-key', listenedMs: 60000, plays: 1 },
    ],
    days: [{ period: '2026-12-03', listenedMs: 60000 }],
    months: [],
  });
  const parsed = parseWrappedBackup(androidBackup);
  const { archivedPeriods, sourceBackups, importId, ...totals } = parsed;
  assert.equal(sourceBackups?.[importId!], androidBackup);
  assert.deepEqual(archivedPeriods, {});
  assert.deepEqual(totals, {
    trackTotals: { 'android-wrapped:song-key': { title: 'Song', artist: 'Artist', listeningSeconds: 60, plays: 2 } },
    dailySeconds: { '2026-12-03': 60 },
    dailyTrackTotals: { '2026-12-03': { 'android-wrapped:song-key': { title: 'Song', artist: 'Artist', listeningSeconds: 60, plays: 1 } } },
  });
});

test('Wrapped imports merge into existing history without replacing it', () => {
  const merged = mergeWrappedState(state, {
    trackTotals: {
      'C:/Music/song.mp3': { title: 'Song', artist: 'Artist', listeningSeconds: 15, plays: 1 },
      'android-wrapped:other': { title: 'Other', artist: 'Another', listeningSeconds: 30, plays: 1 },
    },
    dailySeconds: { '2026-12-03': 15, '2026-12-02': 30 },
  });
  assert.equal(merged.trackTotals['C:/Music/song.mp3'].listeningSeconds, 60);
  assert.equal(merged.trackTotals['android-wrapped:other'].plays, 1);
  assert.deepEqual(merged.dailySeconds, { '2026-12-03': 60, '2026-12-02': 30 });
});
