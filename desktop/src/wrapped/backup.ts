import { validateCounters, type Counters } from '../../../shared/cloud-sync/protocol';
import { sanitizeGroups, sanitizeDailyGroups, mergeGroups, mergeDailyGroups, snapshotForPeriod } from './wrappedState';
import type { DesktopWrappedState, WrappedTrackTotal } from './wrappedState';

export type DesktopWrappedBackup = {
  format: 'mp3fy-wrapped-desktop';
  version: 1;
  createdAt: string;
  wrapped: DesktopWrappedState;
};

type AndroidWrappedBackup = {
  format: 'mp3fy-wrapped';
  version: 1;
  createdAt: string;
  tracks: Array<{ songKey: string; title: string; artist: string; fileName?: string }>;
  periods: Array<{ grain: string; period: string; songKey: string; listenedMs: number; plays: number }>;
  days: Array<{ period: string; listenedMs: number }>;
  months?: Array<{ period: string; listenedMs: number }>;
  cloudSnapshot?: Counters;
};

function validNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function parseDesktopState(value: unknown): DesktopWrappedState {
  if (!value || typeof value !== 'object') throw new Error('Invalid desktop Wrapped backup.');
  const candidate = value as Partial<DesktopWrappedState>;
  if (!candidate.trackTotals || typeof candidate.trackTotals !== 'object'
    || !candidate.dailySeconds || typeof candidate.dailySeconds !== 'object') {
    throw new Error('Invalid desktop Wrapped backup.');
  }

  const trackTotals: DesktopWrappedState['trackTotals'] = {};
  for (const [path, total] of Object.entries(candidate.trackTotals)) {
    if (!total || typeof total !== 'object') throw new Error('Invalid Wrapped track total.');
    const item = total as Partial<WrappedTrackTotal>;
    if (!path || typeof item.title !== 'string' || typeof item.artist !== 'string'
      || !validNumber(item.listeningSeconds) || !validNumber(item.plays)) {
      throw new Error('Invalid Wrapped track total.');
    }
    trackTotals[path] = {
      title: item.title,
      artist: item.artist,
      listeningSeconds: item.listeningSeconds,
      plays: Math.floor(item.plays),
    };
  }

  const dailySeconds: Record<string, number> = {};
  for (const [day, seconds] of Object.entries(candidate.dailySeconds)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !validNumber(seconds)) throw new Error('Invalid Wrapped day total.');
    dailySeconds[day] = seconds;
  }
  const dailyTrackTotals: NonNullable<DesktopWrappedState['dailyTrackTotals']> = {};
  if (candidate.dailyTrackTotals !== undefined) {
    if (!candidate.dailyTrackTotals || typeof candidate.dailyTrackTotals !== 'object') throw new Error('Invalid Wrapped daily track totals.');
    for (const [day, totals] of Object.entries(candidate.dailyTrackTotals)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error('Invalid Wrapped daily track date.');
      dailyTrackTotals[day] = parseDesktopState({ trackTotals: totals, dailySeconds: {} }).trackTotals;
    }
  }
  const archivedPeriods: NonNullable<DesktopWrappedState['archivedPeriods']> = {};
  for (const [key, snapshot] of Object.entries(candidate.archivedPeriods ?? {})) {
    if (!/^(week:\d{4}-\d{2}-\d{2}|month:\d{4}-\d{2}|year:\d{4})$/.test(key) || !validNumber(snapshot.listeningSeconds)) throw new Error('Invalid archived Wrapped period.');
    const parsed = parseDesktopState({ trackTotals: snapshot.trackTotals, dailySeconds: {}, albumTotals: snapshot.albumTotals, collectionTotals: snapshot.collectionTotals });
    archivedPeriods[key] = { trackTotals: parsed.trackTotals, listeningSeconds: snapshot.listeningSeconds, albumTotals: parsed.albumTotals, collectionTotals: parsed.collectionTotals };
  }
  const sourceBackups = Object.fromEntries(Object.entries(candidate.sourceBackups ?? {}).filter(([, raw]) => typeof raw === 'string'));
  return { trackTotals, dailySeconds, dailyTrackTotals,
    ...(Object.keys(archivedPeriods).length ? { archivedPeriods } : {}),
    ...(Object.keys(sourceBackups).length ? { sourceBackups } : {}),
    albumTotals: sanitizeGroups(candidate.albumTotals), collectionTotals: sanitizeGroups(candidate.collectionTotals),
    dailyAlbumTotals: sanitizeDailyGroups(candidate.dailyAlbumTotals), dailyCollectionTotals: sanitizeDailyGroups(candidate.dailyCollectionTotals) };
}

function importAndroidBackup(value: AndroidWrappedBackup): DesktopWrappedState {
  if (!Number.isFinite(Date.parse(value.createdAt))) throw new Error('Invalid Android backup timestamp.');
  const seenRows = new Set<string>();
  const tracks = new Map(value.tracks.map((track) => [track.songKey, track]));
  if (tracks.size !== value.tracks.length || value.tracks.some((track) => !track.songKey || typeof track.title !== 'string' || typeof track.artist !== 'string')) {
    throw new Error('Invalid Android Wrapped track.');
  }
  const trackTotals: DesktopWrappedState['trackTotals'] = {};
  const dailyTrackTotals: NonNullable<DesktopWrappedState['dailyTrackTotals']> = {};
  const tracksWithAllTime = new Set(value.periods.filter((row) => row.grain === 'all').map((row) => row.songKey));
  for (const row of value.periods) {
    const rowKey = JSON.stringify([row.grain, row.period, row.songKey]);
    if (seenRows.has(rowKey)) throw new Error('Duplicate Android ranking.');
    seenRows.add(rowKey);
    if (row.grain === 'day' && !/^\d{4}-\d{2}-\d{2}$/.test(row.period)) throw new Error('Invalid Android ranking date.');
    if (!tracks.has(row.songKey) || !validNumber(row.listenedMs) || !validNumber(row.plays)) throw new Error('Invalid Android Wrapped ranking.');
    const track = tracks.get(row.songKey) as AndroidWrappedBackup['tracks'][number];
    const path = `android-wrapped:${row.songKey}`;
    if (row.grain === 'day') {
      const dayTotals = dailyTrackTotals[row.period] ?? {};
      const previousDay = dayTotals[path] ?? { title: track.title, artist: track.artist, listeningSeconds: 0, plays: 0 };
      dailyTrackTotals[row.period] = {
        ...dayTotals,
        [path]: { title: track.title, artist: track.artist, listeningSeconds: previousDay.listeningSeconds + row.listenedMs / 1000, plays: previousDay.plays + row.plays },
      };
    }
    if (row.grain !== 'all' && (row.grain !== 'day' || tracksWithAllTime.has(row.songKey))) continue;
    const previous = trackTotals[path] ?? { title: track.title, artist: track.artist, listeningSeconds: 0, plays: 0 };
    trackTotals[path] = {
      title: track.title,
      artist: track.artist,
      listeningSeconds: previous.listeningSeconds + row.listenedMs / 1000,
      plays: previous.plays + row.plays,
    };
  }
  const dailySeconds: Record<string, number> = {};
  for (const row of value.days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.period) || !validNumber(row.listenedMs)) throw new Error('Invalid Android Wrapped day total.');
    dailySeconds[row.period] = row.listenedMs / 1000;
  }
  const archivedPeriods: NonNullable<DesktopWrappedState['archivedPeriods']> = {};
  for (const row of value.periods) {
    if (!['week', 'month', 'year'].includes(row.grain)) continue;
    const key = `${row.grain}:${row.period}`;
    if (!/^(week:\d{4}-\d{2}-\d{2}|month:\d{4}-\d{2}|year:\d{4})$/.test(key)) throw new Error('Invalid Android period date.');
    const snapshot = archivedPeriods[key] ??= { trackTotals: {}, listeningSeconds: 0 };
    const track = tracks.get(row.songKey)!;
    snapshot.trackTotals[`android-wrapped:${row.songKey}`] = { title: track.title, artist: track.artist, listeningSeconds: row.listenedMs / 1000, plays: row.plays };
    snapshot.listeningSeconds += row.listenedMs / 1000;
  }
  for (const month of value.months ?? []) {
    if (!/^\d{4}-\d{2}$/.test(month.period) || !validNumber(month.listenedMs)) throw new Error('Invalid Android month.');
    const key = `month:${month.period}`;
    (archivedPeriods[key] ??= { trackTotals: {}, listeningSeconds: 0 }).listeningSeconds = month.listenedMs / 1000;
  }
  // Older Android builds removed October's per-track month rows but retained
  // its total and the year's complete ranking. Recover that single missing
  // month only when the subtraction reconciles exactly with the saved total.
  for (const [yearKey, year] of Object.entries(archivedPeriods).filter(([key]) => key.startsWith('year:'))) {
    const months = Object.entries(archivedPeriods).filter(([key]) => key.startsWith(`month:${yearKey.slice(5)}-`));
    const missing = months.filter(([, snapshot]) => !Object.keys(snapshot.trackTotals).length);
    if (missing.length !== 1) continue;
    const recovered: typeof trackTotals = {};
    for (const [path, total] of Object.entries(year.trackTotals)) {
      const known = months.filter(([, month]) => Object.keys(month.trackTotals).length).map(([, month]) => month.trackTotals[path]);
      const seconds = total.listeningSeconds - known.reduce((sum, item) => sum + (item?.listeningSeconds ?? 0), 0);
      const plays = total.plays - known.reduce((sum, item) => sum + (item?.plays ?? 0), 0);
      if (seconds < -0.001 || plays < 0) throw new Error('Android monthly totals do not reconcile.');
      if (seconds > 0.000001 || plays > 0) recovered[path] = { ...total, listeningSeconds: Math.max(0, seconds), plays };
    }
    if (Math.abs(Object.values(recovered).reduce((sum, item) => sum + item.listeningSeconds, 0) - missing[0][1].listeningSeconds) < 0.01) missing[0][1].trackTotals = recovered;
  }
  const importId = `android-v1:${value.createdAt}`;
  const result: DesktopWrappedState = { trackTotals, dailySeconds, dailyTrackTotals, archivedPeriods, importId, sourceBackups: { [importId]: JSON.stringify(value) } };
  // New Android backups carry the additional desktop rankings. Old v1 files
  // remain valid and follow the existing metadata backfill path.
  if (value.cloudSnapshot !== undefined) {
    validateCounters(value.cloudSnapshot);
    result.albumTotals = {}; result.collectionTotals = {};
    result.dailyAlbumTotals = {}; result.dailyCollectionTotals = {};
    for (const { meta, seconds } of Object.values(value.cloudSnapshot)) {
      if (meta.kind !== 'album' && meta.kind !== 'collection') continue;
      const day = meta.period.startsWith('day:') ? meta.period.slice(4) : null;
      const archive = meta.period !== 'all' && !day ? (archivedPeriods[meta.period] ??= { trackTotals: {}, listeningSeconds: 0 }) : null;
      const groups = meta.kind === 'album'
        ? day ? (result.dailyAlbumTotals[day] ??= {}) : archive ? (archive.albumTotals ??= {}) : result.albumTotals
        : day ? (result.dailyCollectionTotals[day] ??= {}) : archive ? (archive.collectionTotals ??= {}) : result.collectionTotals;
      groups[meta.id] = { name: meta.name, listeningSeconds: seconds, ...(meta.collectionKind ? { kind: meta.collectionKind } : {}) };
    }
  }
  return result;
}

export function exportWrappedBackup(state: DesktopWrappedState, createdAt = new Date().toISOString()): string {
  const backup: DesktopWrappedBackup = { format: 'mp3fy-wrapped-desktop', version: 1, createdAt, wrapped: state };
  return JSON.stringify(backup, null, 2);
}

export function parseWrappedBackup(contents: string): DesktopWrappedState {
  let value: unknown;
  try {
    value = JSON.parse(contents.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }
  if (!value || typeof value !== 'object') throw new Error('Unsupported Wrapped backup.');
  const candidate = value as Partial<DesktopWrappedBackup> & Partial<AndroidWrappedBackup>;
  if (candidate.format === 'mp3fy-wrapped-desktop' && candidate.version === 1) return parseDesktopState(candidate.wrapped);
  if (candidate.format === 'mp3fy-wrapped' && candidate.version === 1
    && Array.isArray(candidate.tracks) && Array.isArray(candidate.periods) && Array.isArray(candidate.days)) {
    return importAndroidBackup(candidate as AndroidWrappedBackup);
  }
  throw new Error('Unsupported Wrapped backup.');
}

export function mergeWrappedState(current: DesktopWrappedState, imported: DesktopWrappedState): DesktopWrappedState {
  if (imported.importId && current.sourceBackups?.[imported.importId]) return current;
  const trackTotals = { ...current.trackTotals };
  for (const [path, incoming] of Object.entries(imported.trackTotals)) {
    const previous = trackTotals[path];
    trackTotals[path] = previous ? {
      title: incoming.title || previous.title,
      artist: incoming.artist || previous.artist,
      listeningSeconds: previous.listeningSeconds + incoming.listeningSeconds,
      plays: previous.plays + incoming.plays,
    } : { ...incoming };
  }
  const dailySeconds = { ...current.dailySeconds };
  for (const [day, seconds] of Object.entries(imported.dailySeconds)) dailySeconds[day] = (dailySeconds[day] ?? 0) + seconds;
  const dailyTrackTotals: NonNullable<DesktopWrappedState['dailyTrackTotals']> = { ...(current.dailyTrackTotals ?? {}) };
  for (const [day, totals] of Object.entries(imported.dailyTrackTotals ?? {})) {
    const merged = { ...(dailyTrackTotals[day] ?? {}) };
    for (const [path, incoming] of Object.entries(totals)) {
      const previous = merged[path];
      merged[path] = previous ? {
        title: incoming.title || previous.title,
        artist: incoming.artist || previous.artist,
        listeningSeconds: previous.listeningSeconds + incoming.listeningSeconds,
        plays: previous.plays + incoming.plays,
      } : { ...incoming };
    }
    dailyTrackTotals[day] = merged;
  }
  const archivedPeriods: NonNullable<DesktopWrappedState['archivedPeriods']> = {};
  for (const key of new Set([...Object.keys(current.archivedPeriods ?? {}), ...Object.keys(imported.archivedPeriods ?? {})])) {
    const a = snapshotForPeriod(current, key), b = snapshotForPeriod(imported, key);
    const merged = mergeWrappedState({ trackTotals: a.trackTotals, dailySeconds: {}, albumTotals: a.albumTotals, collectionTotals: a.collectionTotals }, { trackTotals: b.trackTotals, dailySeconds: {}, albumTotals: b.albumTotals, collectionTotals: b.collectionTotals });
    archivedPeriods[key] = { trackTotals: merged.trackTotals, listeningSeconds: a.listeningSeconds + b.listeningSeconds, albumTotals: merged.albumTotals, collectionTotals: merged.collectionTotals };
  }
  return { trackTotals, dailySeconds, dailyTrackTotals,
    ...(Object.keys(archivedPeriods).length ? { archivedPeriods } : {}),
    ...((current.sourceBackups || imported.sourceBackups) ? { sourceBackups: { ...current.sourceBackups, ...imported.sourceBackups } } : {}),
    albumTotals: mergeGroups(current.albumTotals, imported.albumTotals), collectionTotals: mergeGroups(current.collectionTotals, imported.collectionTotals),
    dailyAlbumTotals: mergeDailyGroups(current.dailyAlbumTotals, imported.dailyAlbumTotals), dailyCollectionTotals: mergeDailyGroups(current.dailyCollectionTotals, imported.dailyCollectionTotals) };
}
