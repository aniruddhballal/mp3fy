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
  tracks: Array<{ songKey: string; title: string; artist: string }>;
  periods: Array<{ grain: string; period: string; songKey: string; listenedMs: number; plays: number }>;
  days: Array<{ period: string; listenedMs: number }>;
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
  return { trackTotals, dailySeconds };
}

function importAndroidBackup(value: AndroidWrappedBackup): DesktopWrappedState {
  const tracks = new Map(value.tracks.map((track) => [track.songKey, track]));
  if (tracks.size !== value.tracks.length || value.tracks.some((track) => !track.songKey || typeof track.title !== 'string' || typeof track.artist !== 'string')) {
    throw new Error('Invalid Android Wrapped track.');
  }
  const trackTotals: DesktopWrappedState['trackTotals'] = {};
  const tracksWithAllTime = new Set(value.periods.filter((row) => row.grain === 'all').map((row) => row.songKey));
  for (const row of value.periods) {
    if (!tracks.has(row.songKey) || !validNumber(row.listenedMs) || !validNumber(row.plays)) throw new Error('Invalid Android Wrapped ranking.');
    if (row.grain !== 'all' && (row.grain !== 'day' || tracksWithAllTime.has(row.songKey))) continue;
    const track = tracks.get(row.songKey) as AndroidWrappedBackup['tracks'][number];
    const path = `android-wrapped:${row.songKey}`;
    const previous = trackTotals[path] ?? { title: track.title, artist: track.artist, listeningSeconds: 0, plays: 0 };
    trackTotals[path] = {
      title: track.title,
      artist: track.artist,
      listeningSeconds: previous.listeningSeconds + row.listenedMs / 1000,
      plays: previous.plays + (row.grain === 'all' ? row.plays : 0),
    };
  }
  const dailySeconds: Record<string, number> = {};
  for (const row of value.days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(row.period) || !validNumber(row.listenedMs)) throw new Error('Invalid Android Wrapped day total.');
    dailySeconds[row.period] = row.listenedMs / 1000;
  }
  return { trackTotals, dailySeconds };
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
  return { trackTotals, dailySeconds };
}
