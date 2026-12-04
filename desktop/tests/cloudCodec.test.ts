import assert from 'node:assert/strict';
import test from 'node:test';
import { desktopCounters, countersToDesktop } from '../src/cloud/codec';
import {
  EMPTY_WRAPPED_STATE,
  recordListening,
  totalWrappedSeconds,
} from '../src/wrapped/wrappedState';
import { androidCounters, countersToAndroid } from '../../shared/cloud-sync/android';
import { createHash } from 'node:crypto';
const track = {
  path: '/music/Album/Artist - Song.mp3',
  title: 'Song',
  artist: 'Artist',
  album: 'Album',
  trackNumber: '1',
  uri: '',
  artworkUri: null,
};
test('canonical history retains counts, periods and folder totals across desktop paths and repeated conversions', () => {
  const wrapped = recordListening(EMPTY_WRAPPED_STATE, track, 40, '2026-12-04', true, {
    id: '/music/Album',
    name: 'Album',
    kind: 'folder',
  });
  const current = {
    selectedFolderPath: '/music/Album',
    selectedFolderPaths: ['/music/Album'],
    cachedTracks: [track],
    playlists: [],
    playback: null,
    wrapped,
  };
  const first = desktopCounters(wrapped, [track]);
  const restored = countersToDesktop(first, current);
  assert.equal(totalWrappedSeconds(restored), 40);
  assert.equal(restored.trackTotals[track.path].plays, 1);
  assert.deepEqual(desktopCounters(restored, [track]), first);
  const elsewhere = {
    ...current,
    cachedTracks: [{ ...track, path: 'E:\\music\\Album\\Artist - Song.mp3' }],
    selectedFolderPaths: ['E:\\music\\Album'],
  };
  const windows = countersToDesktop(first, elsewhere);
  assert.equal(Object.values(windows.trackTotals)[0].plays, 1);
  assert.deepEqual(desktopCounters(windows, elsewhere.cachedTracks), first);
});
test('Android materialization preserves native totals and carries desktop album/folder metadata without credential data', async () => {
  const state = recordListening(EMPTY_WRAPPED_STATE, track, 45.125, '2026-12-04', true, {
    id: '/music/Album',
    name: 'Album',
    kind: 'folder',
  });
  const first = desktopCounters(state, [track]);
  const raw = await countersToAndroid(first, async (file) =>
    createHash('sha256').update(file).digest('hex'),
  );
  const restored = androidCounters(raw);
  assert.deepEqual(restored, first);
  assert.ok(!raw.includes('deviceId'));
  assert.ok(!raw.includes('Authorization'));
});
test('legacy songs without filenames retain their original identities through Android backups', async () => {
  const { counterKey } = await import('../../shared/cloud-sync/protocol');
  const meta = {
    kind: 'track' as const,
    period: 'all',
    id: 'legacy:android-wrapped:old-hash',
    name: 'Old song',
    artist: 'Old artist',
  };
  const counters = { [counterKey(meta)]: { meta, seconds: 61.125, plays: 2 } };
  const raw = await countersToAndroid(counters, async (file) =>
    createHash('sha256').update(file).digest('hex'),
  );
  assert.deepEqual(androidCounters(raw), counters);
});
test('new Android portable backups retain album and playlist rankings when imported on desktop', async () => {
  const { parseWrappedBackup } = await import('../src/wrapped/backup');
  const state = recordListening(EMPTY_WRAPPED_STATE, track, 45, '2026-12-04', true, {
    id: 'p1',
    name: 'My playlist',
    kind: 'playlist',
  });
  const raw = await countersToAndroid(desktopCounters(state, [track]), async (file) =>
    createHash('sha256').update(file).digest('hex'),
  );
  const parsed = parseWrappedBackup(raw);
  assert.equal(Object.values(parsed.albumTotals!)[0].listeningSeconds, 45);
  assert.equal(Object.values(parsed.collectionTotals!)[0].name, 'My playlist');
  assert.equal(Object.values(parsed.dailyCollectionTotals!['2026-12-04'])[0].kind, 'playlist');
});
test('Android subtraction anchor keeps original phone filenames when desktop import matched renamed files',async()=>{
 const {androidBaseline}=await import('../src/cloud/codec');
 const {importWrappedHistory}=await import('../src/wrapped/importHistory');
 const phoneTrack={...track,path:'/phone/old-filename.mp3'};
 const phoneState=recordListening(EMPTY_WRAPPED_STATE,phoneTrack,21.042,'2026-12-04',false);
 const raw=await countersToAndroid(desktopCounters(phoneState,[phoneTrack]),async file=>createHash('sha256').update(file).digest('hex'));
 const imported=importWrappedHistory(EMPTY_WRAPPED_STATE,raw,[track],['/music/Album']).state;
 const anchor=androidBaseline({selectedFolderPath:'/music/Album',selectedFolderPaths:['/music/Album'],cachedTracks:[track],playlists:[],playback:null,wrapped:imported});
 const {difference}=await import('../../shared/cloud-sync/protocol');
 assert.deepEqual(difference(androidCounters(raw),anchor),{});
});
