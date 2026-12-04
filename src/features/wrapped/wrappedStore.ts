import { validateCounters, validateLocalSyncState, counterKey, type Counters, type LocalSyncState } from '../../../shared/cloud-sync/protocol';
import { openDatabaseAsync, type SQLiteDatabase } from 'expo-sqlite';
import * as Crypto from 'expo-crypto';

export type ListeningEntry = {
  uri: string;
  fileName: string;
  title: string;
  artist: string;
  day: string;
  listenedMs: number;
  plays: number;
  album?: string;
  source?: { name: string; kind: 'folder' | 'playlist' };
};

export type WrappedPeriod = 'day' | 'week' | 'month' | 'year' | 'all';
export type WrappedRank = { name: string; artist: string; listenedMs: number; plays: number };
export type WrappedSummary = {
  listenedMs: number;
  totalPlays: number;
  songCount: number;
  artistCount: number;
  artists: WrappedRank[];
  songs: WrappedRank[];
  topSongByTime: (WrappedRank & { fileName: string }) | null;
  topArtistSongFileName: string | null;
  longestDay: { period: string; listenedMs: number } | null;
  longestMonth: { period: string; listenedMs: number } | null;
};
let databasePromise: Promise<SQLiteDatabase> | null = null;
let writeQueue = Promise.resolve();
let prunedForDay: string | null = null;

export function localDay(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function weekStart(day: string): string {
  const [year, month, date] = day.split('-').map(Number);
  const start = new Date(year, month - 1, date);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return localDay(start);
}

function monthlyKey(day: string): string { return day.slice(0, 7); }
function yearlyKey(day: string): string { return day.slice(0, 4); }

function normalizeArtist(artist: string): string {
  return artist.trim() || 'Unknown Artist';
}

function primaryArtist(artist: string): string {
  const displayArtist = normalizeArtist(artist);
  // ID3 artist fields often list the lead artist before collaborators.
  return displayArtist.split(/\s*(?:\/|;)\s*|\s+\(?(?:feat(?:uring)?|ft)\.?(?=\s|$)\s+/i)[0].trim() || displayArtist;
}

function primaryArtistKey(artist: string): string {
  return primaryArtist(artist).toLocaleLowerCase();
}

function normalizeFileName(fileName: string): string {
  return fileName.normalize('NFC').toLowerCase();
}

async function songKey(fileName: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, normalizeFileName(fileName));
}

function fileNameFromUri(uri: string): string {
  // Old installations stored only a URI. SAF document IDs can contain encoded slashes.
  const rawPath = uri.split(/[?#]/)[0];
  let path = rawPath;
  try { path = decodeURIComponent(rawPath); } catch { /* Keep a malformed legacy URI as-is. */ }
  path = path.replace(/\\/g, '/');
  return path.split('/').pop() || uri;
}

async function migrateUriTracks(db: SQLiteDatabase): Promise<void> {
  const columns = await db.getAllAsync<{ name: string }>('PRAGMA table_info(tracks)');
  if (columns.some((column) => column.name === 'song_key')) return;
  await db.withExclusiveTransactionAsync(async (txn) => {
    await txn.execAsync(`
      CREATE TABLE tracks_by_name (
        id INTEGER PRIMARY KEY,
        song_key TEXT NOT NULL UNIQUE,
        file_name TEXT NOT NULL,
        title TEXT NOT NULL,
        artist TEXT NOT NULL,
        artist_key TEXT NOT NULL
      );
      CREATE TABLE period_stats_by_name (
        grain TEXT NOT NULL,
        period TEXT NOT NULL,
        track_id INTEGER NOT NULL REFERENCES tracks_by_name(id),
        listened_ms INTEGER NOT NULL DEFAULT 0,
        plays INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (grain, period, track_id)
      ) WITHOUT ROWID;
    `);
    const oldTracks = await txn.getAllAsync<{ id: number; uri: string; title: string; artist: string; artist_key: string }>(
      'SELECT id, uri, title, artist, artist_key FROM tracks ORDER BY id'
    );
    for (const oldTrack of oldTracks) {
      const fileName = fileNameFromUri(oldTrack.uri);
      const key = await songKey(fileName);
      await txn.runAsync(`
        INSERT INTO tracks_by_name (song_key, file_name, title, artist, artist_key)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(song_key) DO UPDATE SET
          title = excluded.title, artist = excluded.artist, artist_key = excluded.artist_key
      `, key, fileName, oldTrack.title, oldTrack.artist, oldTrack.artist_key);
      const newTrack = await txn.getFirstAsync<{ id: number }>('SELECT id FROM tracks_by_name WHERE song_key = ?', key);
      if (!newTrack) throw new Error('Migrated track was not stored');
      await txn.runAsync(`
        INSERT INTO period_stats_by_name (grain, period, track_id, listened_ms, plays)
        SELECT grain, period, ?, listened_ms, plays FROM period_stats WHERE track_id = ?
        ON CONFLICT(grain, period, track_id) DO UPDATE SET
          listened_ms = listened_ms + excluded.listened_ms,
          plays = plays + excluded.plays
      `, newTrack.id, oldTrack.id);
    }
    await txn.execAsync(`
      DROP TABLE period_stats;
      DROP TABLE tracks;
      ALTER TABLE tracks_by_name RENAME TO tracks;
      ALTER TABLE period_stats_by_name RENAME TO period_stats;
    `);
  });
}

function enqueueWrite(task: () => Promise<void>): Promise<void> {
  const write = writeQueue.then(task);
  writeQueue = write.catch(() => undefined);
  return write;
}

type BackupTrack = { songKey: string; fileName: string; title: string; artist: string; artistKey: string };
type BackupPeriod = { grain: string; period: string; songKey: string; listenedMs: number; plays: number };
type BackupTotal = { period: string; listenedMs: number };
type WrappedBackup = {
  format: 'mp3fy-wrapped';
  version: 1;
  createdAt: string;
  tracks: BackupTrack[];
  periods: BackupPeriod[];
  days: BackupTotal[];
  months: BackupTotal[];
  cloudSnapshot?: Counters;
};

function nonnegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

async function parseWrappedBackup(contents: string): Promise<WrappedBackup> {
  const backup: unknown = JSON.parse(contents);
  if (!backup || typeof backup !== 'object') throw new Error('Invalid Wrapped backup');
  const data = backup as Partial<WrappedBackup>;
  if (data.format !== 'mp3fy-wrapped' || data.version !== 1 || typeof data.createdAt !== 'string'
    || !Array.isArray(data.tracks) || !Array.isArray(data.periods)
    || !Array.isArray(data.days) || !Array.isArray(data.months)) throw new Error('Unsupported Wrapped backup');
  const keys = new Set<string>();
  for (const track of data.tracks) {
    if (!track || typeof track.songKey !== 'string' || typeof track.fileName !== 'string'
      || !track.fileName.trim() || typeof track.title !== 'string'
      || typeof track.artist !== 'string' || typeof track.artistKey !== 'string'
      || track.songKey !== await songKey(track.fileName) || keys.has(track.songKey)) throw new Error('Invalid Wrapped track');
    keys.add(track.songKey);
  }
  const periodKeys = new Set<string>();
  for (const row of data.periods) {
    if (!row || !['day', 'week', 'month', 'year', 'all'].includes(row.grain)
      || typeof row.period !== 'string' || typeof row.songKey !== 'string' || !keys.has(row.songKey)
      || !nonnegativeInteger(row.listenedMs) || !nonnegativeInteger(row.plays)
      || (row.grain === 'all' && row.period !== '*')
      || (row.grain === 'year' && !/^\d{4}$/.test(row.period))
      || (row.grain === 'month' && !/^\d{4}-\d{2}$/.test(row.period))
      || ((row.grain === 'day' || row.grain === 'week') && !/^\d{4}-\d{2}-\d{2}$/.test(row.period))) throw new Error('Invalid Wrapped ranking');
    const compound = `${row.grain}\0${row.period}\0${row.songKey}`;
    if (periodKeys.has(compound)) throw new Error('Duplicate Wrapped ranking');
    periodKeys.add(compound);
  }
  for (const [rows, pattern] of [[data.days, /^\d{4}-\d{2}-\d{2}$/], [data.months, /^\d{4}-\d{2}$/]] as const) {
    const seen = new Set<string>();
    for (const row of rows) {
      if (!row || typeof row.period !== 'string' || !pattern.test(row.period)
        || !nonnegativeInteger(row.listenedMs) || seen.has(row.period)) throw new Error('Invalid Wrapped totals');
      seen.add(row.period);
    }
  }
  if (data.cloudSnapshot !== undefined) validateCounters(data.cloudSnapshot);
  return data as WrappedBackup;
}

export async function inspectWrappedBackup(contents: string): Promise<{ createdAt: string; songCount: number }> {
  const backup = await parseWrappedBackup(contents);
  return { createdAt: backup.createdAt, songCount: backup.tracks.length };
}

async function openStore(): Promise<SQLiteDatabase> {
  if (!databasePromise) {
    databasePromise = (async () => {
      const db = await openDatabaseAsync('mp3fy-wrapped.db');
      await db.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS sync_metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS cloud_groups (counter_key TEXT PRIMARY KEY, seconds REAL NOT NULL, metadata TEXT NOT NULL);
        CREATE TABLE IF NOT EXISTS tracks (
          id INTEGER PRIMARY KEY,
          song_key TEXT NOT NULL UNIQUE,
          file_name TEXT NOT NULL,
          title TEXT NOT NULL,
          artist TEXT NOT NULL,
          artist_key TEXT NOT NULL
        );
        CREATE TABLE IF NOT EXISTS period_stats (
          grain TEXT NOT NULL,
          period TEXT NOT NULL,
          track_id INTEGER NOT NULL REFERENCES tracks(id),
          listened_ms INTEGER NOT NULL DEFAULT 0,
          plays INTEGER NOT NULL DEFAULT 0,
          PRIMARY KEY (grain, period, track_id)
        ) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS day_totals (
          day TEXT PRIMARY KEY,
          listened_ms INTEGER NOT NULL DEFAULT 0
        ) WITHOUT ROWID;
        CREATE TABLE IF NOT EXISTS month_totals (
          month TEXT PRIMARY KEY,
          listened_ms INTEGER NOT NULL DEFAULT 0
        ) WITHOUT ROWID;
      `);
      await migrateUriTracks(db);
      const schemaVersion = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
      if ((schemaVersion?.user_version ?? 0) < 2) {
        await db.withExclusiveTransactionAsync(async (txn) => {
          const tracks = await txn.getAllAsync<{ id: number; artist: string }>('SELECT id, artist FROM tracks');
          for (const track of tracks) {
            const artist = primaryArtist(track.artist);
            await txn.runAsync('UPDATE tracks SET artist = ?, artist_key = ? WHERE id = ?', artist, primaryArtistKey(artist), track.id);
          }
          await txn.execAsync('PRAGMA user_version = 2');
        });
      }
      return db;
    })().catch((error) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

async function pruneExpiredRankings(db: SQLiteDatabase): Promise<void> {
  const today = localDay(new Date());
  if (prunedForDay === today) return;
  await db.withExclusiveTransactionAsync(async (txn) => {
    // Existing installations may have older monthly rankings. Preserve their
    // duration totals before removing the per-track rows.
    await txn.runAsync(`
      INSERT OR IGNORE INTO month_totals (month, listened_ms)
      SELECT period, SUM(listened_ms) FROM period_stats WHERE grain = 'month' GROUP BY period
    `);
    // The previous release calculated weeks from daily rows. Carry the
    // current week into its own aggregate before expiring older days.
    await txn.runAsync(`
      INSERT OR IGNORE INTO period_stats (grain, period, track_id, listened_ms, plays)
      SELECT 'week', ?, track_id, SUM(listened_ms), SUM(plays)
      FROM period_stats WHERE grain = 'day' AND period BETWEEN ? AND ? GROUP BY track_id
    `, weekStart(today), weekStart(today), today);
    // Retain detailed periods for historical browsing and future backups.
  });
  prunedForDay = today;
}

export async function initializeWrappedStore(): Promise<void> {
  await enqueueWrite(async () => pruneExpiredRankings(await openStore()));
}

export async function updateTrackDetails(fileName: string, title: string, artist: string): Promise<void> {
  await enqueueWrite(async () => {
    const db = await openStore();
    const displayArtist = primaryArtist(artist);
    const key = await songKey(fileName);
    await db.runAsync(`
      INSERT INTO tracks (song_key, file_name, title, artist, artist_key) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(song_key) DO UPDATE SET title = excluded.title, artist = excluded.artist, artist_key = excluded.artist_key
    `, key, fileName, title.trim() || fileName, displayArtist, primaryArtistKey(displayArtist));
  });
}

export async function recordListening(entries: ListeningEntry[]): Promise<void> {
  const valid = entries.filter((entry) => entry.uri && entry.fileName?.trim() && /^\d{4}-\d{2}-\d{2}$/.test(entry.day)
    && Number.isFinite(entry.listenedMs) && entry.listenedMs >= 0
    && Number.isInteger(entry.plays) && entry.plays >= 0
    && (entry.listenedMs > 0 || entry.plays > 0));
  if (!valid.length) return;
  await enqueueWrite(async () => {
    const db = await openStore();
    await pruneExpiredRankings(db);
    await db.withExclusiveTransactionAsync(async (txn) => {
      for (const entry of valid) {
        if (entry.listenedMs > 0) {
          const periods = ['all', `day:${entry.day}`, `week:${weekStart(entry.day)}`, `month:${monthlyKey(entry.day)}`, `year:${yearlyKey(entry.day)}`];
          for (const period of periods) {
            const add = async (kind: 'album' | 'collection', name: string, collectionKind?: 'folder' | 'playlist') => {
              const meta = { kind, period, id: kind === 'album' ? name.trim().toLowerCase() : `${collectionKind}:${name.normalize('NFC').toLowerCase()}`, name, ...(collectionKind ? { collectionKind } : {}) };
              const key = counterKey(meta);
              await txn.runAsync('INSERT INTO cloud_groups(counter_key,seconds,metadata) VALUES (?,?,?) ON CONFLICT(counter_key) DO UPDATE SET seconds=seconds+excluded.seconds,metadata=excluded.metadata', key, Math.round(entry.listenedMs) / 1000, JSON.stringify(meta));
            };
            if (entry.album?.trim()) await add('album', entry.album);
            if (entry.source?.name.trim()) await add('collection', entry.source.name, entry.source.kind);
          }
        }
        const displayArtist = primaryArtist(entry.artist);
        const key = await songKey(entry.fileName);
        await txn.runAsync(`
          INSERT INTO tracks (song_key, file_name, title, artist, artist_key) VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(song_key) DO UPDATE SET title = excluded.title, artist = excluded.artist, artist_key = excluded.artist_key
        `, key, entry.fileName, entry.title.trim() || entry.fileName, displayArtist, primaryArtistKey(displayArtist));
        const track = await txn.getFirstAsync<{ id: number }>('SELECT id FROM tracks WHERE song_key = ?', key);
        if (!track) throw new Error('Track was not stored');
        const periods: [string, string][] = [['year', yearlyKey(entry.day)], ['all', '*']];
        periods.push(['day', entry.day], ['week', weekStart(entry.day)], ['month', monthlyKey(entry.day)]);
        for (const [grain, period] of periods) {
          await txn.runAsync(`
            INSERT INTO period_stats (grain, period, track_id, listened_ms, plays) VALUES (?, ?, ?, ?, ?)
            ON CONFLICT(grain, period, track_id) DO UPDATE SET
              listened_ms = listened_ms + excluded.listened_ms,
              plays = plays + excluded.plays
          `, grain, period, track.id, Math.round(entry.listenedMs), entry.plays);
        }
        if (entry.listenedMs > 0) {
          await txn.runAsync(`
            INSERT INTO day_totals (day, listened_ms) VALUES (?, ?)
            ON CONFLICT(day) DO UPDATE SET listened_ms = listened_ms + excluded.listened_ms
          `, entry.day, Math.round(entry.listenedMs));
          await txn.runAsync(`
            INSERT INTO month_totals (month, listened_ms) VALUES (?, ?)
            ON CONFLICT(month) DO UPDATE SET listened_ms = listened_ms + excluded.listened_ms
          `, monthlyKey(entry.day), Math.round(entry.listenedMs));
        }
      }
    });
  });
}

function periodFilter(period: WrappedPeriod, key: string): { grain: string; start: string; end: string } {
  if (period === 'all') return { grain: 'all', start: '*', end: '*' };
  return { grain: period, start: key, end: key };
}

export async function getWrappedSummary(period: WrappedPeriod, key: string): Promise<WrappedSummary> {
  if (prunedForDay !== localDay(new Date())) await initializeWrappedStore();
  await writeQueue;
  const db = await openStore();
  const filter = periodFilter(period, key);
  const params: [string, string, string] = [filter.grain, filter.start, filter.end];
  const [total, artists, topSongByTime, topArtistSong, songs, longestDay, longestMonth] = await Promise.all([
    db.getFirstAsync<{ listenedMs: number; totalPlays: number; songCount: number; artistCount: number }>(`
      SELECT COALESCE(SUM(p.listened_ms), 0) AS listenedMs,
        COALESCE(SUM(p.plays), 0) AS totalPlays,
        COUNT(DISTINCT CASE WHEN p.listened_ms > 0 OR p.plays > 0 THEN p.track_id END) AS songCount,
        COUNT(DISTINCT CASE WHEN p.listened_ms > 0 OR p.plays > 0 THEN t.artist_key END) AS artistCount
      FROM period_stats p JOIN tracks t ON t.id = p.track_id
      WHERE p.grain = ? AND p.period BETWEEN ? AND ?
    `, params),
    db.getAllAsync<WrappedRank>(`
      SELECT MIN(t.artist) AS name, '' AS artist, SUM(p.listened_ms) AS listenedMs, SUM(p.plays) AS plays
      FROM period_stats p JOIN tracks t ON t.id = p.track_id
      WHERE p.grain = ? AND p.period BETWEEN ? AND ?
      GROUP BY t.artist_key HAVING SUM(p.listened_ms) > 0
      ORDER BY listenedMs DESC, plays DESC, name COLLATE NOCASE LIMIT 5
    `, params),
    db.getFirstAsync<WrappedRank & { fileName: string }>(`
      SELECT t.title AS name, t.artist, t.file_name AS fileName, p.listened_ms AS listenedMs, p.plays
      FROM period_stats p JOIN tracks t ON t.id = p.track_id
      WHERE p.grain = ? AND p.period BETWEEN ? AND ? AND p.listened_ms > 0
      ORDER BY p.listened_ms DESC, p.plays DESC, t.title COLLATE NOCASE LIMIT 1
    `, params),
    db.getFirstAsync<{ fileName: string }>(`
      SELECT t.file_name AS fileName FROM period_stats p JOIN tracks t ON t.id = p.track_id
      WHERE p.grain = ? AND p.period BETWEEN ? AND ? AND p.listened_ms > 0
        AND t.artist_key = (
          SELECT t2.artist_key FROM period_stats p2 JOIN tracks t2 ON t2.id = p2.track_id
          WHERE p2.grain = ? AND p2.period BETWEEN ? AND ?
          GROUP BY t2.artist_key HAVING SUM(p2.listened_ms) > 0
          ORDER BY SUM(p2.listened_ms) DESC, SUM(p2.plays) DESC, MIN(t2.artist) COLLATE NOCASE LIMIT 1
        )
      ORDER BY p.listened_ms DESC, p.plays DESC LIMIT 1
    `, [...params, ...params]),
    db.getAllAsync<WrappedRank>(`
      SELECT t.title AS name, t.artist AS artist, SUM(p.listened_ms) AS listenedMs, SUM(p.plays) AS plays
      FROM period_stats p JOIN tracks t ON t.id = p.track_id
      WHERE p.grain = ? AND p.period BETWEEN ? AND ?
      GROUP BY t.id HAVING SUM(p.plays) > 0
      ORDER BY plays DESC, listenedMs DESC, name COLLATE NOCASE LIMIT 5
    `, params),
    period === 'year' ? db.getFirstAsync<{ period: string; listenedMs: number }>(`
      SELECT day AS period, listened_ms AS listenedMs FROM day_totals
      WHERE day BETWEEN ? AND ? ORDER BY listened_ms DESC, day ASC LIMIT 1
    `, `${key}-01-01`, `${key}-12-31`) : Promise.resolve(null),
    period === 'year' ? db.getFirstAsync<{ period: string; listenedMs: number }>(`
      SELECT month AS period, listened_ms AS listenedMs FROM month_totals
      WHERE month BETWEEN ? AND ? ORDER BY listened_ms DESC, month ASC LIMIT 1
    `, `${key}-01`, `${key}-12`) : Promise.resolve(null),
  ]);
  return {
    listenedMs: total?.listenedMs ?? 0,
    totalPlays: total?.totalPlays ?? 0,
    songCount: total?.songCount ?? 0,
    artistCount: total?.artistCount ?? 0,
    artists: artists.map((artist) => ({ ...artist, name: primaryArtist(artist.name) })),
    songs,
    topSongByTime: topSongByTime ?? null,
    topArtistSongFileName: topArtistSong?.fileName ?? null,
    longestDay: longestDay ?? null,
    longestMonth: longestMonth ?? null,
  };
}

export async function getAvailablePeriods(period: Exclude<WrappedPeriod, 'all'>, now = new Date()): Promise<string[]> {
  if (prunedForDay !== localDay(now)) await initializeWrappedStore();
  await writeQueue;
  const db = await openStore();
  const current = localDay(now);
  const key = period === 'day' ? current : period === 'week' ? weekStart(current)
    : period === 'month' ? current.slice(0, 7) : current.slice(0, 4);
  const rows = await db.getAllAsync<{ period: string }>(
    'SELECT DISTINCT period FROM period_stats WHERE grain = ? ORDER BY period DESC', period);
  return Array.from(new Set([key, ...rows.map((row) => row.period)])).sort().reverse();
}

export async function getAvailableYears(now = new Date()): Promise<string[]> {
  await writeQueue;
  const db = await openStore();
  const rows = await db.getAllAsync<{ period: string }>("SELECT DISTINCT period FROM period_stats WHERE grain = 'year' ORDER BY period DESC");
  return Array.from(new Set([String(now.getFullYear()), ...rows.map((row) => row.period)])).sort().reverse();
}

export async function hasWrappedHistory(): Promise<boolean> {
  await writeQueue;
  const db = await openStore();
  return Boolean(await db.getFirstAsync("SELECT 1 FROM period_stats LIMIT 1"));
}

export async function getWrappedStartPeriod(): Promise<string | null> {
  await writeQueue;
  const db = await openStore();
  const [firstDay, firstMonth] = await Promise.all([
    db.getFirstAsync<{ period: string | null }>(
      "SELECT MIN(period) AS period FROM period_stats WHERE grain = 'day' AND (listened_ms > 0 OR plays > 0)"
    ),
    db.getFirstAsync<{ period: string | null }>(`
      SELECT MIN(period) AS period FROM (
        SELECT period FROM period_stats WHERE grain = 'month' AND (listened_ms > 0 OR plays > 0)
        UNION ALL SELECT month AS period FROM month_totals WHERE listened_ms > 0
      )
    `),
  ]);
  const day = firstDay?.period ?? null;
  const month = firstMonth?.period ?? null;
  // Wrapped first shipped on 24 October 2026. Older releases could discard
  // daily detail while retaining that first month's aggregate.
  if (month === '2026-10' && (!day || day >= '2026-11-01')) return '2026-10-24';
  return month && (!day || month < day.slice(0, 7)) ? month : day ?? month;
}

async function readBackup(txn: SQLiteDatabase): Promise<WrappedBackup> {
  const extra = await txn.getFirstAsync<{ value: string }>("SELECT value FROM sync_metadata WHERE key='snapshot'");
  const snapshot: Counters = extra ? JSON.parse(extra.value) : {};
  for (const row of await txn.getAllAsync<{ counter_key: string; seconds: number; metadata: string }>('SELECT counter_key,seconds,metadata FROM cloud_groups ORDER BY counter_key')) snapshot[row.counter_key] = { seconds: row.seconds, plays: 0, meta: JSON.parse(row.metadata) };
  return {
    format: 'mp3fy-wrapped', version: 1, createdAt: new Date().toISOString(),
    tracks: await txn.getAllAsync<BackupTrack>('SELECT song_key AS songKey, file_name AS fileName, title, artist, artist_key AS artistKey FROM tracks ORDER BY song_key'),
    periods: await txn.getAllAsync<BackupPeriod>('SELECT p.grain, p.period, t.song_key AS songKey, p.listened_ms AS listenedMs, p.plays FROM period_stats p JOIN tracks t ON t.id=p.track_id ORDER BY p.grain,p.period,t.song_key'),
    days: await txn.getAllAsync<BackupTotal>('SELECT day AS period, listened_ms AS listenedMs FROM day_totals ORDER BY day'),
    months: await txn.getAllAsync<BackupTotal>('SELECT month AS period, listened_ms AS listenedMs FROM month_totals ORDER BY month'),
    ...(Object.keys(snapshot).length ? { cloudSnapshot: snapshot } : {}),
  };
}

async function writeBackup(txn: SQLiteDatabase, backup: WrappedBackup): Promise<void> {
  await txn.execAsync('DELETE FROM period_stats; DELETE FROM tracks; DELETE FROM day_totals; DELETE FROM month_totals; DELETE FROM cloud_groups;');
  for (const track of backup.tracks) {
    await txn.runAsync('INSERT INTO tracks (song_key,file_name,title,artist,artist_key) VALUES (?,?,?,?,?)',track.songKey,track.fileName,track.title,primaryArtist(track.artist),primaryArtistKey(track.artist));
  }
  const rows = await txn.getAllAsync<{ id: number; song_key: string }>('SELECT id,song_key FROM tracks');
  const ids = new Map(rows.map(row => [row.song_key,row.id]));
  for (const row of backup.periods) await txn.runAsync('INSERT INTO period_stats (grain,period,track_id,listened_ms,plays) VALUES (?,?,?,?,?)',row.grain,row.period,ids.get(row.songKey)!,row.listenedMs,row.plays);
  for (const row of backup.days) await txn.runAsync('INSERT INTO day_totals (day,listened_ms) VALUES (?,?)',row.period,row.listenedMs);
  for (const row of backup.months) await txn.runAsync('INSERT INTO month_totals (month,listened_ms) VALUES (?,?)',row.period,row.listenedMs);
  const legacy: Counters = {};
  for (const [key,counter] of Object.entries(backup.cloudSnapshot ?? {})) {
    if (counter.meta.kind === 'album' || counter.meta.kind === 'collection') await txn.runAsync('INSERT INTO cloud_groups(counter_key,seconds,metadata) VALUES (?,?,?)',key,counter.seconds,JSON.stringify(counter.meta));
    else if (counter.meta.kind === 'track' && counter.meta.id.startsWith('legacy:')) legacy[key] = counter;
  }
  if (Object.keys(legacy).length) await txn.runAsync("INSERT OR REPLACE INTO sync_metadata VALUES ('snapshot',?)",JSON.stringify(legacy));
  else await txn.runAsync("DELETE FROM sync_metadata WHERE key='snapshot'");
}

export async function exportWrappedBackup(): Promise<string> {
  let contents = '';
  await enqueueWrite(async () => {
    const db = await openStore();
    await pruneExpiredRankings(db);
    await db.withExclusiveTransactionAsync(async txn => { contents = JSON.stringify(await readBackup(txn)); });
  });
  return contents;
}

export async function restoreWrappedBackup(contents: string): Promise<void> {
  const backup = await parseWrappedBackup(contents);
  await enqueueWrite(async () => {
    const db = await openStore();
    await db.withExclusiveTransactionAsync(async txn => {
      await writeBackup(txn,backup);
      // A portable backup never transfers another installation's identity.
      await txn.runAsync("DELETE FROM sync_metadata WHERE key='device'");
    });
    prunedForDay = null;
    await pruneExpiredRankings(db);
  });
}

export async function readCloudSyncState(): Promise<LocalSyncState | undefined> {
  let state: LocalSyncState | undefined;
  await enqueueWrite(async () => {
    const row = await (await openStore()).getFirstAsync<{ value: string }>("SELECT value FROM sync_metadata WHERE key='device'");
    if (row) { const parsed: unknown = JSON.parse(row.value); validateLocalSyncState(parsed); state = parsed; }
  });
  return state;
}

export async function checkpointCloudSyncState(state: LocalSyncState): Promise<void> {
  validateLocalSyncState(state);
  await enqueueWrite(async () => { await (await openStore()).runAsync("INSERT OR REPLACE INTO sync_metadata VALUES ('device',?)",JSON.stringify(state)); });
}

/** Listening writes and the merged history/marker share this queue and transaction. */
export async function commitCloudMerge(update: (current: string) => Promise<{ contents?: string; state: LocalSyncState }>): Promise<void> {
  await enqueueWrite(async () => {
    const db = await openStore();
    await db.withExclusiveTransactionAsync(async txn => {
      const result = await update(JSON.stringify(await readBackup(txn)));
      const backup = result.contents === undefined ? undefined : await parseWrappedBackup(result.contents);
      validateLocalSyncState(result.state);
      if (backup) await writeBackup(txn,backup);
      await txn.runAsync("INSERT OR REPLACE INTO sync_metadata VALUES ('device',?)",JSON.stringify(result.state));
    });
    prunedForDay = null;
  });
}
