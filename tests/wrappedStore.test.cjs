const assert = require('node:assert/strict');
const test = require('node:test');
const { TestDatabase, loadStore, hashName } = require('./helpers/wrappedHarness.cjs');
test('Wrapped start period uses the earliest precise day or retained month', async () => {
  const store = loadStore(new TestDatabase());
  assert.equal(await store.getWrappedStartPeriod(), null);
  const entry = (day, listenedMs, plays) => ({ uri: 'song.mp3', fileName: 'song.mp3', title: 'Song', artist: 'Artist', day, listenedMs, plays });
  await store.recordListening([entry('2026-11-28', 30_000, 1), entry('2026-09-21', 0, 1)]);
  assert.equal(await store.getWrappedStartPeriod(), '2026-09-21');
  await store.recordListening([entry('2026-08-03', 10_000, 0)]);
  assert.equal(await store.getWrappedStartPeriod(), '2026-08-03');
  const database = new TestDatabase();
  const restored = loadStore(database);
  await restored.recordListening([entry('2026-11-28', 30_000, 1)]);
  database.db.prepare('INSERT INTO month_totals (month, listened_ms) VALUES (?, ?)').run('2026-10', 60_000);
  assert.equal(await restored.getWrappedStartPeriod(), '2026-10-24');
  await restored.recordListening([entry('2026-10-27', 30_000, 1)]);
  assert.equal(await restored.getWrappedStartPeriod(), '2026-10-27');
});

test('historical rankings, annual history and milestones survive', async () => {
  const database = new TestDatabase();
  const store = loadStore(database);
  await store.getAvailableYears(); // Create the schema without pruning yet.
  const today = store.localDay(new Date());
  const currentYear = today.slice(0, 4);
  const oldYear = String(Number(currentYear) - 1);
  const oldDay = `${oldYear}-06-15`;
  const oldMonth = oldDay.slice(0, 7);
  const currentMonth = today.slice(0, 7);

  database.db.prepare('INSERT INTO tracks (id, song_key, file_name, title, artist, artist_key) VALUES (1, ?, ?, ?, ?, ?)').run(hashName('old-song.mp3'), 'old-song.mp3', 'Old song', 'Old artist', 'old artist');
  database.db.prepare('INSERT INTO tracks (id, song_key, file_name, title, artist, artist_key) VALUES (2, ?, ?, ?, ?, ?)').run(hashName('new-song.mp3'), 'new-song.mp3', 'New song', 'New artist', 'new artist');
  const insertPeriod = database.db.prepare('INSERT INTO period_stats (grain, period, track_id, listened_ms, plays) VALUES (?, ?, ?, ?, ?)');
  for (const [grain, period] of [['day', oldDay], ['month', oldMonth], ['year', oldYear], ['all', '*']]) insertPeriod.run(grain, period, 1, 60_000, 1);
  for (const [grain, period] of [['day', today], ['month', currentMonth], ['year', currentYear], ['all', '*']]) insertPeriod.run(grain, period, 2, 30_000, 1);
  database.db.prepare('INSERT INTO day_totals (day, listened_ms) VALUES (?, ?)').run(oldDay, 60_000);
  database.db.prepare('INSERT INTO day_totals (day, listened_ms) VALUES (?, ?)').run(today, 30_000);

  await store.initializeWrappedStore();
  assert.equal((await store.getWrappedSummary('week', store.weekStart(today))).listenedMs, 30_000);
  assert.equal((await store.getWrappedSummary('day', oldDay)).listenedMs, 60_000);
  assert.equal((await store.getWrappedSummary('month', oldMonth)).listenedMs, 60_000);

  const oldAnnual = await store.getWrappedSummary('year', oldYear);
  assert.equal(oldAnnual.songs[0].name, 'Old song');
  assert.deepEqual({ ...oldAnnual.longestDay }, { period: oldDay, listenedMs: 60_000 });
  assert.deepEqual({ ...oldAnnual.longestMonth }, { period: oldMonth, listenedMs: 60_000 });
  assert.equal((await store.getWrappedSummary('all', '*')).listenedMs, 90_000);
  assert.ok((await store.getAvailableYears()).includes(oldYear));

  await store.recordListening([{ uri: 'new/song.mp3', fileName: 'new-song.mp3', title: 'New song', artist: 'New artist', day: today, listenedMs: 10_000, plays: 0 }]);
  assert.equal((await store.getWrappedSummary('day', today)).listenedMs, 40_000);
  assert.equal((await store.getWrappedSummary('week', store.weekStart(today))).listenedMs, 40_000);
  assert.equal((await store.getWrappedSummary('month', currentMonth)).listenedMs, 40_000);

  await store.recordListening([{ uri: 'old/song.mp3', fileName: 'old-song.mp3', title: 'Old song', artist: 'Old artist', day: oldDay, listenedMs: 5_000, plays: 0 }]);
  assert.equal((await store.getWrappedSummary('year', oldYear)).listenedMs, 65_000);
  assert.equal((await store.getWrappedSummary('month', oldMonth)).listenedMs, 65_000);
  assert.deepEqual({ ...(await store.getWrappedSummary('year', oldYear)).longestMonth }, { period: oldMonth, listenedMs: 65_000 });
  assert.equal((await store.getWrappedSummary('all', '*')).listenedMs, 105_000);
});

test('day, week and month rankings remain available across boundaries', async () => {
  let now = new Date(2026, 9, 31, 12).getTime();
  class ClockDate extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const database = new TestDatabase();
  const store = loadStore(database, ClockDate);
  const track = { uri: 'boundary/song.mp3', fileName: 'song.mp3', title: 'Boundary', artist: 'Artist' };
  await store.recordListening([{ ...track, day: '2026-10-31', listenedMs: 30_000, plays: 1 }]);
  assert.equal((await store.getWrappedSummary('day', '2026-10-31')).listenedMs, 30_000);
  assert.equal((await store.getWrappedSummary('week', '2026-10-26')).listenedMs, 30_000);
  assert.equal((await store.getWrappedSummary('month', '2026-10')).listenedMs, 30_000);

  now = new Date(2026, 10, 1, 12).getTime(); // Sunday: a new month, same week.
  await store.initializeWrappedStore();
  assert.equal((await store.getWrappedSummary('day', '2026-10-31')).listenedMs, 30_000);
  assert.equal((await store.getWrappedSummary('week', '2026-10-26')).listenedMs, 30_000);
  assert.equal((await store.getWrappedSummary('month', '2026-10')).listenedMs, 30_000);
  assert.deepEqual({ ...(await store.getWrappedSummary('year', '2026')).longestMonth }, { period: '2026-10', listenedMs: 30_000 });
  await store.recordListening([{ ...track, day: '2026-11-01', listenedMs: 10_000, plays: 0 }]);
  assert.equal((await store.getWrappedSummary('week', '2026-10-26')).listenedMs, 40_000);
  assert.equal((await store.getWrappedSummary('month', '2026-11')).listenedMs, 10_000);

  now = new Date(2026, 10, 2, 12).getTime(); // Monday: a new week.
  await store.initializeWrappedStore();
  assert.equal((await store.getWrappedSummary('week', '2026-10-26')).listenedMs, 40_000);
  assert.equal((await store.getWrappedSummary('month', '2026-11')).listenedMs, 10_000);
  assert.equal((await store.getWrappedSummary('year', '2026')).listenedMs, 40_000);
  assert.equal((await store.getWrappedSummary('all', '*')).listenedMs, 40_000);
  assert.deepEqual(await store.getAvailablePeriods('week'), ['2026-11-02', '2026-10-26']);
  const restored = loadStore(new TestDatabase(), ClockDate);
  await restored.restoreWrappedBackup(await store.exportWrappedBackup());
  assert.equal((await restored.getWrappedSummary('week', '2026-10-26')).listenedMs, 40_000);
  assert.equal((await restored.getWrappedSummary('month', '2026-10')).listenedMs, 30_000);
  assert.deepEqual(await restored.getAvailablePeriods('week'), ['2026-11-02', '2026-10-26']);
});

test('legacy URI histories merge by filename without losing plays or listening time', async () => {
  const database = new TestDatabase();
  database.db.exec(`
    CREATE TABLE tracks (id INTEGER PRIMARY KEY, uri TEXT NOT NULL UNIQUE, title TEXT NOT NULL, artist TEXT NOT NULL, artist_key TEXT NOT NULL);
    CREATE TABLE period_stats (grain TEXT NOT NULL, period TEXT NOT NULL, track_id INTEGER NOT NULL REFERENCES tracks(id), listened_ms INTEGER NOT NULL DEFAULT 0, plays INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (grain, period, track_id)) WITHOUT ROWID;
  `);
  const insertTrack = database.db.prepare('INSERT INTO tracks (id, uri, title, artist, artist_key) VALUES (?, ?, ?, ?, ?)');
  insertTrack.run(1, 'content://provider/document/primary%3AMusic%2FPlaylistA%2FSong.mp3', 'Song', 'Artist', 'artist');
  insertTrack.run(2, 'content://provider/document/primary%3AMusic%2FPlaylistB%2FSong.mp3', 'Song', 'Artist', 'artist');
  insertTrack.run(3, 'content://provider/document/primary%3AMusic%2FOther.mp3', 'Song', 'Artist', 'artist');
  const insertPeriod = database.db.prepare('INSERT INTO period_stats (grain, period, track_id, listened_ms, plays) VALUES (?, ?, ?, ?, ?)');
  for (const grain of ['year', 'all']) {
    const period = grain === 'year' ? '2025' : '*';
    insertPeriod.run(grain, period, 1, 60_000, 1);
    insertPeriod.run(grain, period, 2, 90_000, 2);
    insertPeriod.run(grain, period, 3, 30_000, 1);
  }

  const store = loadStore(database);
  await store.initializeWrappedStore();
  const tracks = database.db.prepare('SELECT song_key, file_name FROM tracks ORDER BY file_name').all();
  assert.equal(tracks.length, 2);
  assert.deepEqual(tracks.map((track) => track.file_name), ['Other.mp3', 'Song.mp3']);
  assert.equal(tracks.find((track) => track.file_name === 'Song.mp3').song_key, hashName('Song.mp3'));
  assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM period_stats').get().count, 4);
  assert.equal((await store.getWrappedSummary('year', '2025')).listenedMs, 180_000);
  assert.deepEqual((await store.getWrappedSummary('year', '2025')).songs.map(({ name, plays }) => ({ name, plays })), [
    { name: 'Song', plays: 3 }, { name: 'Song', plays: 1 },
  ]);

  const today = store.localDay(new Date());
  await store.recordListening([{ uri: 'new-folder/song.mp3', fileName: 'song.MP3', title: 'Song', artist: 'Artist', day: today, listenedMs: 30_000, plays: 1 }]);
  assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM tracks').get().count, 2);
  assert.equal((await store.getWrappedSummary('all', '*')).songs[0].plays, 4);
  assert.equal((await store.getWrappedSummary('all', '*')).listenedMs, 210_000);
});

test('matching filenames in different folders accumulate under one hashed song ID', async () => {
  const database = new TestDatabase();
  const store = loadStore(database);
  const today = store.localDay(new Date());
  const first = { uri: 'folder-a/Track.mp3', fileName: 'Track.mp3', title: 'Track', artist: 'Artist', day: today, listenedMs: 30_000, plays: 1 };
  await store.recordListening([first, { ...first, uri: 'folder-b/track.mp3', fileName: 'track.mp3', listenedMs: 45_000 }]);
  assert.equal(database.db.prepare('SELECT COUNT(*) AS count FROM tracks').get().count, 1);
  const track = database.db.prepare('SELECT song_key FROM tracks').get();
  assert.equal(track.song_key, hashName('Track.mp3'));
  assert.equal((await store.getWrappedSummary('day', today)).songs[0].plays, 2);
  assert.equal((await store.getWrappedSummary('all', '*')).songs[0].listenedMs, 75_000);
});

test('top song share uses listening time and old backup format still restores', async () => {
  const original = loadStore(new TestDatabase());
  const day = original.localDay(new Date());
  await original.recordListening([
    { uri: 'a/long.mp3', fileName: 'long.mp3', title: 'Long', artist: 'One', day, listenedMs: 90_000, plays: 1 },
    { uri: 'a/repeated.mp3', fileName: 'repeated.mp3', title: 'Repeated', artist: 'Two', day, listenedMs: 30_000, plays: 3 },
  ]);
  const summary = await original.getWrappedSummary('day', day);
  assert.equal(summary.listenedMs, 120_000);
  assert.equal(summary.totalPlays, 4);
  assert.equal(summary.songCount, 2);
  assert.equal(summary.artistCount, 2);
  assert.equal(summary.topSongByTime.name, 'Long');
  assert.equal(summary.topSongByTime.listenedMs / summary.listenedMs, 0.75);
  assert.equal(summary.songs[0].name, 'Repeated');
  assert.equal(summary.topArtistSongFileName, 'long.mp3');
  const backup = await original.exportWrappedBackup();
  assert.equal(JSON.parse(backup).version, 1);
  const restored = loadStore(new TestDatabase());
  await restored.restoreWrappedBackup(backup);
  assert.deepEqual(await restored.getWrappedSummary('day', day), summary);
});

test('Wrapped groups existing and new featured credits under the lead artist', async () => {
  const database = new TestDatabase();
  const store = loadStore(database);
  await store.getAvailableYears();
  const today = store.localDay(new Date());
  const year = today.slice(0, 4);
  const insertTrack = database.db.prepare('INSERT INTO tracks (song_key, file_name, title, artist, artist_key) VALUES (?, ?, ?, ?, ?)');
  insertTrack.run(hashName('solo.mp3'), 'solo.mp3', 'Solo', 'Playboi Carti', 'playboi carti');
  insertTrack.run(hashName('duet.mp3'), 'duet.mp3', 'Duet', 'Playboi Carti/Red Coldhearted', 'playboi carti/red coldhearted');
  const insertPeriod = database.db.prepare('INSERT INTO period_stats (grain, period, track_id, listened_ms, plays) VALUES (?, ?, ?, ?, ?)');
  for (const track of database.db.prepare('SELECT id FROM tracks').all()) {
    for (const [grain, period] of [['day', today], ['week', store.weekStart(today)], ['month', today.slice(0, 7)], ['year', year], ['all', '*']]) {
      insertPeriod.run(grain, period, track.id, 60_000, 1);
    }
  }
  database.db.exec('PRAGMA user_version = 0');
  const upgraded = loadStore(database);
  for (const [period, key] of [['day', today], ['week', store.weekStart(today)], ['month', today.slice(0, 7)], ['year', year], ['all', '*']]) {
    const summary = await upgraded.getWrappedSummary(period, key);
    assert.deepEqual(summary.artists.map(({ name, listenedMs }) => ({ name, listenedMs })), [{ name: 'Playboi Carti', listenedMs: 120_000 }]);
    assert.equal(summary.songs.find(({ name }) => name === 'Duet').artist, 'Playboi Carti');
  }
  assert.equal(database.db.prepare('PRAGMA user_version').get().user_version, 2);
  assert.equal(database.db.prepare("SELECT artist FROM tracks WHERE title = 'Duet'").get().artist, 'Playboi Carti');

  await upgraded.recordListening([{ uri: 'third.mp3', fileName: 'third.mp3', title: 'Third', artist: 'Playboi Carti feat. Guest', day: today, listenedMs: 30_000, plays: 1 }]);
  await upgraded.recordListening([{ uri: 'fourth.mp3', fileName: 'fourth.mp3', title: 'Fourth', artist: 'Playboi Carti ft Guest', day: today, listenedMs: 30_000, plays: 1 }]);
  assert.deepEqual((await upgraded.getWrappedSummary('all', '*')).artists.map(({ name, listenedMs }) => ({ name, listenedMs })), [{ name: 'Playboi Carti', listenedMs: 180_000 }]);

  const oldBackup = JSON.parse(await upgraded.exportWrappedBackup());
  const duet = oldBackup.tracks.find(({ title }) => title === 'Duet');
  duet.artist = 'Playboi Carti/Red Coldhearted';
  duet.artistKey = duet.artist.toLowerCase();
  const restored = loadStore(new TestDatabase());
  await restored.restoreWrappedBackup(JSON.stringify(oldBackup));
  assert.deepEqual((await restored.getWrappedSummary('all', '*')).artists.map(({ name, listenedMs }) => ({ name, listenedMs })), [{ name: 'Playboi Carti', listenedMs: 180_000 }]);
  assert.equal((await restored.getWrappedSummary('all', '*')).songs.find(({ name }) => name === 'Duet').artist, 'Playboi Carti');
});

test('Wrapped backup restores annual, current, all-time and milestone totals', async () => {
  const original = loadStore(new TestDatabase());
  const today = original.localDay(new Date());
  const oldYear = String(Number(today.slice(0, 4)) - 1);
  await original.recordListening([
    { uri: 'a/one.mp3', fileName: 'one.mp3', title: 'One', artist: 'Artist', day: today, listenedMs: 45_000, plays: 1 },
    { uri: 'b/two.mp3', fileName: 'two.mp3', title: 'Two', artist: 'Other', day: `${oldYear}-05-12`, listenedMs: 65_000, plays: 2 },
  ]);
  const backup = await original.exportWrappedBackup();
  assert.equal(JSON.parse(backup).format, 'mp3fy-wrapped');
  const restored = loadStore(new TestDatabase());
  await restored.restoreWrappedBackup(backup);
  assert.deepEqual(await restored.getWrappedSummary('all', '*'), await original.getWrappedSummary('all', '*'));
  assert.deepEqual(await restored.getWrappedSummary('year', oldYear), await original.getWrappedSummary('year', oldYear));
  assert.deepEqual(await restored.getWrappedSummary('day', today), await original.getWrappedSummary('day', today));
  assert.deepEqual(await restored.getAvailableYears(), await original.getAvailableYears());
  assert.equal(await restored.hasWrappedHistory(), true);
});

test('invalid Wrapped backup cannot replace existing history', async () => {
  const store = loadStore(new TestDatabase());
  const today = store.localDay(new Date());
  await store.recordListening([{ uri: 'song.mp3', fileName: 'song.mp3', title: 'Song', artist: 'Artist', day: today, listenedMs: 30_000, plays: 1 }]);
  const backup = JSON.parse(await store.exportWrappedBackup());
  backup.tracks[0].songKey = 'wrong';
  await assert.rejects(store.restoreWrappedBackup(JSON.stringify(backup)), /Invalid Wrapped track/);
  assert.equal((await store.getWrappedSummary('all', '*')).listenedMs, 30_000);
});

test('cloud merge preserves listening accrued during a request and commits its marker atomically', async () => {
  const database = new TestDatabase();
  const store = loadStore(database);
  const entry = listenedMs => ({ uri: 'song.mp3', fileName: 'song.mp3', title: 'Song', artist: 'Artist', day: '2026-12-04', listenedMs, plays: 1 });
  await store.recordListening([entry(10_000)]);
  const captured = JSON.parse(await store.exportWrappedBackup());
  const state = { version: 1, deviceId: 'android-test-device-001', serverUrl: 'https://sync.invalid', own: {}, materialized: {}, linked: true };
  await store.checkpointCloudSyncState(state);
  // Playback advances while the server request is in flight.
  await store.recordListening([entry(3_000)]);
  await store.commitCloudMerge(async current => {
    const latest = JSON.parse(current);
    assert.equal(latest.periods.find(row => row.grain === 'all').listenedMs, 13_000);
    assert.equal(captured.periods.find(row => row.grain === 'all').listenedMs, 10_000);
    for (const row of latest.periods) { row.listenedMs += 20_000; row.plays += 1; }
    latest.days[0].listenedMs += 20_000;
    latest.months[0].listenedMs += 20_000;
    return { contents: JSON.stringify(latest), state: { ...state, lastSyncedAt: '2026-12-04T08:00:00Z' } };
  });
  assert.equal((await store.getWrappedSummary('all', '*')).listenedMs, 33_000);
  assert.equal((await store.readCloudSyncState()).lastSyncedAt, '2026-12-04T08:00:00Z');
  const exported = await store.exportWrappedBackup();
  assert.ok(!exported.includes(state.deviceId));
  assert.ok(!exported.includes('sync.invalid'));
  // A disk failure after history replacement must roll back history AND marker.
  database.db.exec("CREATE TRIGGER fail_device BEFORE INSERT ON sync_metadata WHEN NEW.key='device' BEGIN SELECT RAISE(ABORT,'simulated disk failure'); END");
  await assert.rejects(store.commitCloudMerge(async current => {
    const next = JSON.parse(current);
    next.periods.forEach(row => { row.listenedMs = 1; });
    return { contents: JSON.stringify(next), state: { ...state, lastSyncedAt: '2026-12-05T08:00:00Z' } };
  }), /simulated disk failure/);
  assert.equal((await store.getWrappedSummary('all', '*')).listenedMs, 33_000);
  assert.equal((await store.readCloudSyncState()).lastSyncedAt, '2026-12-04T08:00:00Z');
});

test('Android album and playback-source time survives restart, portable backup, and new listening', async () => {
  const database = new TestDatabase();
  let store = loadStore(database);
  const entry = { uri: 'song.mp3', fileName: 'song.mp3', title: 'Song', artist: 'Artist', day: '2026-12-04', listenedMs: 45_000, plays: 1, album: 'Album', source: { name: 'My playlist', kind: 'playlist' } };
  await store.recordListening([entry]);
  store = loadStore(database);
  const first = JSON.parse(await store.exportWrappedBackup());
  const totals = Object.values(first.cloudSnapshot).filter(row => row.meta.period === 'all');
  assert.equal(totals.find(row => row.meta.kind === 'album').seconds, 45);
  assert.equal(totals.find(row => row.meta.kind === 'collection').meta.collectionKind, 'playlist');
  const restored = loadStore(new TestDatabase());
  await restored.restoreWrappedBackup(JSON.stringify(first));
  await restored.recordListening([{ ...entry, listenedMs: 5_000, plays: 0 }]);
  const second = JSON.parse(await restored.exportWrappedBackup());
  assert.equal(Object.values(second.cloudSnapshot).find(row => row.meta.kind === 'album' && row.meta.period === 'all').seconds, 50);
  const before = await restored.getWrappedSummary('all', '*');
  await assert.rejects(restored.restoreWrappedBackup(JSON.stringify({ ...second, cloudSnapshot: { bad: { seconds: -10 } } })), /Invalid sync/);
  assert.equal((await restored.getWrappedSummary('all', '*')).listenedMs, before.listenedMs);
});

test('a sync with no remote history change updates only its marker and listening changes bounded group rows', async () => {
  const database=new TestDatabase(),store=loadStore(database);
  await store.recordListening([{uri:'song.mp3',fileName:'song.mp3',title:'Song',artist:'Artist',day:'2026-12-04',listenedMs:30_000,plays:1,album:'Album',source:{kind:'folder',name:'Folder'}}]);
  database.db.exec("CREATE TRIGGER prevent_rewrite BEFORE DELETE ON tracks BEGIN SELECT RAISE(ABORT,'unchanged history must not be rewritten'); END");
  const state={version:1,deviceId:'android-marker-only-0001',own:{},materialized:{},linked:true};
  await store.commitCloudMerge(async()=>({state}));
  assert.equal((await store.getWrappedSummary('all','*')).listenedMs,30_000);
  await store.recordListening([{uri:'song.mp3',fileName:'song.mp3',title:'Song',artist:'Artist',day:'2026-12-04',listenedMs:1_000,plays:0,album:'Album',source:{kind:'folder',name:'Folder'}}]);
  assert.equal(database.db.prepare('SELECT count(*) AS count FROM cloud_groups').get().count,10);
  assert.equal(database.db.prepare("SELECT count(*) AS count FROM sync_metadata WHERE key='snapshot'").get().count,0);
});
