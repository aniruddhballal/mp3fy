import { validateCounters,type LocalSyncState } from '../../../shared/cloud-sync/protocol';
import { DatabaseSync } from 'node:sqlite';
import type { DesktopWrappedState, WrappedTrackTotal, WrappedGroups } from '../wrapped/wrappedState';

// SQLite is supplied by Electron's Node runtime; no native addon is packaged.
export class WrappedDatabase {
  private db: DatabaseSync;
  private previous = new Map<string, string>();

  constructor(filename: string, readOnly = false) {
    this.db = new DatabaseSync(filename, { readOnly });
    if (readOnly) return;
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL;
      CREATE TABLE IF NOT EXISTS archive_track_totals (period TEXT NOT NULL, path TEXT NOT NULL, seconds REAL NOT NULL, plays INTEGER NOT NULL, PRIMARY KEY(period,path));
      CREATE TABLE IF NOT EXISTS archive_group_totals (category TEXT NOT NULL, period TEXT NOT NULL, id TEXT NOT NULL, seconds REAL NOT NULL, PRIMARY KEY(category,period,id));
      CREATE TABLE IF NOT EXISTS period_totals (period TEXT PRIMARY KEY, seconds REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS source_backups (id TEXT PRIMARY KEY, contents TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tracks (path TEXT PRIMARY KEY, title TEXT NOT NULL, artist TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS track_totals (period TEXT NOT NULL, path TEXT NOT NULL, seconds REAL NOT NULL, plays INTEGER NOT NULL, PRIMARY KEY(period,path));
      CREATE TABLE IF NOT EXISTS day_totals (day TEXT PRIMARY KEY, seconds REAL NOT NULL);
      CREATE TABLE IF NOT EXISTS groups (category TEXT NOT NULL, id TEXT NOT NULL, name TEXT NOT NULL, kind TEXT, PRIMARY KEY(category,id));
      CREATE TABLE IF NOT EXISTS group_totals (category TEXT NOT NULL, period TEXT NOT NULL, id TEXT NOT NULL, seconds REAL NOT NULL, PRIMARY KEY(category,period,id));`);
  }

  get migrated() { return Boolean(this.db.prepare("SELECT value FROM metadata WHERE key='initialized'").get()); }

  load(): DesktopWrappedState {
    const state: DesktopWrappedState = { trackTotals: {}, dailySeconds: {}, dailyTrackTotals: {}, albumTotals: {}, collectionTotals: {}, dailyAlbumTotals: {}, dailyCollectionTotals: {} };
    const archivedPeriods: NonNullable<DesktopWrappedState['archivedPeriods']> = {};
    for (const row of this.db.prepare('SELECT * FROM period_totals').all()) archivedPeriods[String(row.period)] = { trackTotals: {}, listeningSeconds: Number(row.seconds), albumTotals: {}, collectionTotals: {} };
    if (Object.keys(archivedPeriods).length) state.archivedPeriods = archivedPeriods;
    const sourceBackups = Object.fromEntries(this.db.prepare('SELECT * FROM source_backups').all().map(row => [String(row.id), String(row.contents)]));
    if (Object.keys(sourceBackups).length) state.sourceBackups = sourceBackups;
    const rows = this.db.prepare('SELECT s.*, t.title, t.artist FROM track_totals s JOIN tracks t ON t.path=s.path UNION ALL SELECT s.*, t.title, t.artist FROM archive_track_totals s JOIN tracks t ON t.path=s.path').all();
    for (const row of rows) {
      const total: WrappedTrackTotal = { title: String(row.title), artist: String(row.artist), listeningSeconds: Number(row.seconds), plays: Number(row.plays) };
      if (row.period === 'all') state.trackTotals[String(row.path)] = total;
      else if (archivedPeriods[String(row.period)]) archivedPeriods[String(row.period)].trackTotals[String(row.path)] = total;
      else (state.dailyTrackTotals![String(row.period)] ??= {})[String(row.path)] = total;
    }
    for (const row of this.db.prepare('SELECT * FROM day_totals').all()) state.dailySeconds[String(row.day)] = Number(row.seconds);
    for (const row of this.db.prepare('SELECT s.*, g.name, g.kind FROM group_totals s JOIN groups g ON g.category=s.category AND g.id=s.id UNION ALL SELECT s.*, g.name, g.kind FROM archive_group_totals s JOIN groups g ON g.category=s.category AND g.id=s.id').all()) {
      const total: WrappedGroups[string] = { name: String(row.name), listeningSeconds: Number(row.seconds), ...(row.kind === 'folder' || row.kind === 'playlist' ? { kind: row.kind } : {}) };
      const archive = archivedPeriods[String(row.period)];
      const groups = archive ? (row.category === 'album' ? archive.albumTotals! : archive.collectionTotals!) : row.category === 'album' ? (row.period === 'all' ? state.albumTotals! : (state.dailyAlbumTotals![String(row.period)] ??= {})) : (row.period === 'all' ? state.collectionTotals! : (state.dailyCollectionTotals![String(row.period)] ??= {}));
      groups[String(row.id)] = total;
    }
    this.previous = this.flatten(state);
    return state;
  }

  private flatten(state: DesktopWrappedState) {
    const rows = new Map<string, string>();
    const put = (table: string, key: unknown[], values: unknown[]) => rows.set(JSON.stringify([table, ...key]), JSON.stringify(values));
    const tracks = (period: string, totals: Record<string, WrappedTrackTotal>) => {
      for (const [path, total] of Object.entries(totals)) {
        put('tracks', [path], [path, total.title, total.artist]);
        put(period.includes(':') ? 'archive_track_totals' : 'track_totals', [period, path], [period, path, total.listeningSeconds, total.plays]);
      }
    };
    for (const [day, totals] of Object.entries(state.dailyTrackTotals ?? {})) tracks(day, totals);
    tracks('all', state.trackTotals);
    for (const [day, seconds] of Object.entries(state.dailySeconds)) put('day_totals', [day], [day, seconds]);
    const groups = (category: string, period: string, totals: WrappedGroups) => {
      for (const [id, total] of Object.entries(totals)) {
        put('groups', [category, id], [category, id, total.name, total.kind ?? null]);
        put(period.includes(':') ? 'archive_group_totals' : 'group_totals', [category, period, id], [category, period, id, total.listeningSeconds]);
      }
    };
    for (const [day, totals] of Object.entries(state.dailyAlbumTotals ?? {})) groups('album', day, totals);
    for (const [day, totals] of Object.entries(state.dailyCollectionTotals ?? {})) groups('collection', day, totals);
    for (const [key, snapshot] of Object.entries(state.archivedPeriods ?? {})) {
      put('period_totals', [key], [key, snapshot.listeningSeconds]);
      tracks(key, snapshot.trackTotals);
      groups('album', key, snapshot.albumTotals ?? {});
      groups('collection', key, snapshot.collectionTotals ?? {});
    }
    for (const [id, contents] of Object.entries(state.sourceBackups ?? {})) put('source_backups', [id], [id, contents]);
    groups('album', 'all', state.albumTotals ?? {});
    groups('collection', 'all', state.collectionTotals ?? {});
    return rows;
  }

  cloudSyncState(): LocalSyncState | undefined {
    const value = this.db.prepare("SELECT value FROM metadata WHERE key='cloud-sync-state'").get();
    if (!value) return undefined;
    const state = JSON.parse(String(value.value)) as LocalSyncState;
    if (state.version !== 1 || typeof state.deviceId !== 'string') throw new Error('Unsupported cloud sync state.');
    validateCounters(state.own); validateCounters(state.materialized);
    return state;
  }

  save(state: DesktopWrappedState, cloudSync?: LocalSyncState) {
    const next = this.flatten(state);
    const keys: Record<string, string[]> = { archive_track_totals: ['period', 'path'], archive_group_totals: ['category', 'period', 'id'], period_totals: ['period'], source_backups: ['id'], tracks: ['path'], track_totals: ['period', 'path'], day_totals: ['day'], groups: ['category', 'id'], group_totals: ['category', 'period', 'id'] };
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const [key, serialized] of next) {
        if (this.previous.get(key) === serialized) continue;
        const [table] = JSON.parse(key) as string[];
        const values = JSON.parse(serialized);
        this.db.prepare(`INSERT OR REPLACE INTO ${table} VALUES (${values.map(() => '?').join(',')})`).run(...values);
      }
      for (const key of this.previous.keys()) {
        if (next.has(key)) continue;
        const [table, ...values] = JSON.parse(key) as string[];
        this.db.prepare(`DELETE FROM ${table} WHERE ${keys[table].map(column => `${column}=?`).join(' AND ')}`).run(...values);
      }
      if (cloudSync) {
        const serialized = JSON.stringify(cloudSync);
        const previous = this.db.prepare("SELECT value FROM metadata WHERE key='cloud-sync-state'").get();
        if (previous?.value !== serialized) this.db.prepare("INSERT OR REPLACE INTO metadata VALUES ('cloud-sync-state',?)").run(serialized);
      }
      this.db.exec("INSERT OR REPLACE INTO metadata VALUES ('initialized','1'); COMMIT");
      this.previous = next;
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  close() { this.db.close(); }
}
