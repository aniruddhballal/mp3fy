import type { DesktopTrack } from '../library/types';

export type WrappedTrackTotal = {
  title: string;
  artist: string;
  listeningSeconds: number;
  plays: number;
};

export type WrappedCollection = { id: string; name: string; kind: 'folder' | 'playlist' };
export type WrappedGroupTotal = { name: string; kind?: 'folder' | 'playlist'; listeningSeconds: number };
export type WrappedGroups = Record<string, WrappedGroupTotal>;

export type WrappedPeriod = 'all' | 'day' | 'week' | 'month' | 'year';

export type WrappedPeriodSnapshot = {
  trackTotals: Record<string, WrappedTrackTotal>;
  listeningSeconds: number;
  albumTotals?: WrappedGroups;
  collectionTotals?: WrappedGroups;
};

export type DesktopWrappedState = {
  archivedPeriods?: Record<string, WrappedPeriodSnapshot>;
  sourceBackups?: Record<string, string>;
  importId?: string;
  periodListeningSeconds?: number;
  albumTotals?: WrappedGroups;
  collectionTotals?: WrappedGroups;
  dailyAlbumTotals?: Record<string, WrappedGroups>;
  dailyCollectionTotals?: Record<string, WrappedGroups>;
  trackTotals: Record<string, WrappedTrackTotal>;
  dailySeconds: Record<string, number>;
  dailyTrackTotals?: Record<string, Record<string, WrappedTrackTotal>>;
};

export const EMPTY_WRAPPED_STATE: DesktopWrappedState = {
  trackTotals: {},
  dailySeconds: {},
  dailyTrackTotals: {},
};

export function recordListening(state: DesktopWrappedState, track: DesktopTrack, seconds: number, day: string, countedPlay = false, source?: WrappedCollection | null): DesktopWrappedState {
  if (!Number.isFinite(seconds) || seconds <= 0) return state;
  const previous = state.trackTotals[track.path] ?? { title: track.title, artist: track.artist, listeningSeconds: 0, plays: 0 };
  const previousDay = state.dailyTrackTotals?.[day]?.[track.path] ?? { title: track.title, artist: track.artist, listeningSeconds: 0, plays: 0 };
  const album = track.album.trim();
  const albumKey = album.toLocaleLowerCase();
  const collectionKey = source ? `${source.kind}:${source.id}` : '';
  return {
    ...state,
    ...(state.archivedPeriods ? { archivedPeriods: updateArchivedPeriods(state, track, seconds, day, countedPlay, source) } : {}),
    albumTotals: addGroup(state.albumTotals, albumKey, album, seconds),
    collectionTotals: addGroup(state.collectionTotals, collectionKey, source?.name ?? '', seconds, source?.kind),
    dailyAlbumTotals: { ...state.dailyAlbumTotals, [day]: addGroup(state.dailyAlbumTotals?.[day], albumKey, album, seconds) },
    dailyCollectionTotals: { ...state.dailyCollectionTotals, [day]: addGroup(state.dailyCollectionTotals?.[day], collectionKey, source?.name ?? '', seconds, source?.kind) },
    trackTotals: {
      ...state.trackTotals,
      [track.path]: {
        title: track.title,
        artist: track.artist,
        listeningSeconds: previous.listeningSeconds + seconds,
        plays: previous.plays + (countedPlay ? 1 : 0),
      },
    },
    dailySeconds: {
      ...state.dailySeconds,
      [day]: (state.dailySeconds[day] ?? 0) + seconds,
    },
    dailyTrackTotals: {
      ...(state.dailyTrackTotals ?? {}),
      [day]: {
        ...(state.dailyTrackTotals?.[day] ?? {}),
        [track.path]: {
          title: track.title,
          artist: track.artist,
          listeningSeconds: previousDay.listeningSeconds + seconds,
          plays: previousDay.plays + (countedPlay ? 1 : 0),
        },
      },
    },
  };
}

export function topWrappedTracks(state: DesktopWrappedState, limit = 5) {
  return Object.entries(state.trackTotals)
    .map(([path, total]) => ({ path, ...total }))
    .sort((a, b) => b.listeningSeconds - a.listeningSeconds || b.plays - a.plays || a.title.localeCompare(b.title))
    .slice(0, limit);
}

export function wrappedStateForDays(state: DesktopWrappedState, days: readonly string[]): DesktopWrappedState {
  const trackTotals: Record<string, WrappedTrackTotal> = {};
  const dailySeconds: Record<string, number> = {};
  const dailyTrackTotals: NonNullable<DesktopWrappedState['dailyTrackTotals']> = {};
  for (const day of days) {
    const dayTracks = state.dailyTrackTotals?.[day] ?? {};
    dailyTrackTotals[day] = dayTracks;
    dailySeconds[day] = state.dailySeconds[day] ?? 0;
    for (const [path, total] of Object.entries(dayTracks)) {
      const previous = trackTotals[path] ?? { title: total.title, artist: total.artist, listeningSeconds: 0, plays: 0 };
      trackTotals[path] = {
        title: total.title,
        artist: total.artist,
        listeningSeconds: previous.listeningSeconds + total.listeningSeconds,
        plays: previous.plays + total.plays,
      };
    }
  }
  const albumTotals = sumDays(state.dailyAlbumTotals, days);
  const collectionTotals = sumDays(state.dailyCollectionTotals, days);
  return { trackTotals, dailySeconds, dailyTrackTotals, albumTotals, collectionTotals };
}

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

export function wrappedPeriodDays(state: DesktopWrappedState, period: Exclude<WrappedPeriod, 'all'>, referenceDay: string): string[] {
  const [year, month, date] = referenceDay.split('-').map(Number);
  const reference = new Date(year, month - 1, date);
  if (period === 'day') return [referenceDay];
  if (period === 'month') return Object.keys(state.dailySeconds).filter((day) => day.startsWith(`${year}-${String(month).padStart(2, '0')}`));
  if (period === 'year') return Object.keys(state.dailySeconds).filter((day) => day.startsWith(String(year)));
  const start = new Date(reference);
  start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(start);
    day.setDate(start.getDate() + index);
    return dayKey(day);
  });
}

export function topWrappedSongs(state: DesktopWrappedState, limit = 5) {
  return Object.entries(state.trackTotals)
    .map(([path, total]) => ({ path, ...total }))
    .sort((a, b) => b.plays - a.plays || b.listeningSeconds - a.listeningSeconds || a.title.localeCompare(b.title))
    .slice(0, limit);
}

export function topWrappedArtists(state: DesktopWrappedState, limit = 5) {
  const artists = new Map<string, { artist: string; listeningSeconds: number; plays: number }>();
  for (const total of Object.values(state.trackTotals)) {
    const key = total.artist.trim().toLocaleLowerCase() || 'unknown artist';
    const previous = artists.get(key) ?? { artist: total.artist || 'Unknown artist', listeningSeconds: 0, plays: 0 };
    artists.set(key, {
      artist: previous.artist,
      listeningSeconds: previous.listeningSeconds + total.listeningSeconds,
      plays: previous.plays + total.plays,
    });
  }
  return [...artists.values()]
    .sort((a, b) => b.listeningSeconds - a.listeningSeconds || b.plays - a.plays || a.artist.localeCompare(b.artist))
    .slice(0, limit);
}

export function totalWrappedSeconds(state: DesktopWrappedState) {
  return state.periodListeningSeconds ?? Object.values(state.dailySeconds).reduce((total, seconds) => total + seconds, 0);
}

function addGroup(groups: WrappedGroups = {}, key: string, name: string, seconds: number, kind?: 'folder' | 'playlist'): WrappedGroups {
  if (!key) return groups;
  return { ...groups, [key]: { name, ...(kind ? { kind } : {}), listeningSeconds: (groups[key]?.listeningSeconds ?? 0) + seconds } };
}

function sumDays(daily: Record<string, WrappedGroups> = {}, days: readonly string[]): WrappedGroups {
  let result: WrappedGroups = {};
  for (const day of days) for (const [key, total] of Object.entries(daily[day] ?? {})) result = addGroup(result, key, total.name, total.listeningSeconds, total.kind);
  return result;
}

export function topWrappedGroups(groups: WrappedGroups = {}, limit = 5) {
  return Object.entries(groups).map(([id, total]) => ({ id, ...total }))
    .sort((a, b) => b.listeningSeconds - a.listeningSeconds || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)).slice(0, limit);
}

export function sanitizeGroups(value: unknown): WrappedGroups {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, total]) => total && typeof total === 'object' && typeof total.name === 'string' && typeof total.listeningSeconds === 'number' && Number.isFinite(total.listeningSeconds) && total.listeningSeconds >= 0)
    .map(([key, total]) => [key, { name: total.name, listeningSeconds: total.listeningSeconds, ...(total.kind === 'folder' || total.kind === 'playlist' ? { kind: total.kind } : {}) }]));
}

export function sanitizeDailyGroups(value: unknown): Record<string, WrappedGroups> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([day]) => /^\d{4}-\d{2}-\d{2}$/.test(day)).map(([day, totals]) => [day, sanitizeGroups(totals)]));
}

export function mergeGroups(current: WrappedGroups = {}, incoming: WrappedGroups = {}): WrappedGroups {
  let result = { ...current };
  for (const [key, total] of Object.entries(incoming)) result = addGroup(result, key, total.name, total.listeningSeconds, total.kind);
  return result;
}

export function mergeDailyGroups(current: Record<string, WrappedGroups> = {}, incoming: Record<string, WrappedGroups> = {}) {
  const result = { ...current };
  for (const [day, totals] of Object.entries(incoming)) result[day] = mergeGroups(result[day], totals);
  return result;
}

export function periodKey(grain: 'week' | 'month' | 'year', day: string): string {
  if (grain === 'year') return day.slice(0, 4);
  if (grain === 'month') return day.slice(0, 7);
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() - (date.getDay() + 6) % 7);
  return dayKey(date);
}
export function snapshotForPeriod(state: DesktopWrappedState, key: string): WrappedPeriodSnapshot {
  const archived = state.archivedPeriods?.[key];
  if (archived) return archived;
  const [grain, period] = key.split(':') as ['week' | 'month' | 'year', string];
  const days = Object.keys(state.dailySeconds).filter(day => periodKey(grain, day) === period);
  const selected = wrappedStateForDays(state, days);
  return { trackTotals: selected.trackTotals, listeningSeconds: totalWrappedSeconds(selected), albumTotals: selected.albumTotals, collectionTotals: selected.collectionTotals };
}
export function wrappedStateForPeriod(state: DesktopWrappedState, period: WrappedPeriod, referenceDay: string): DesktopWrappedState {
  if (period === 'all') return state;
  const selected = wrappedStateForDays(state, wrappedPeriodDays(state, period, referenceDay));
  if (period === 'day') return selected;
  const archive = state.archivedPeriods?.[`${period}:${periodKey(period, referenceDay)}`];
  return archive ? { ...selected, trackTotals: archive.trackTotals, albumTotals: archive.albumTotals, collectionTotals: archive.collectionTotals, periodListeningSeconds: archive.listeningSeconds } : selected;
}

export function wrappedSinceDate(state: DesktopWrappedState, period: WrappedPeriod, referenceDay: string): string | undefined {
  const firstDay = Object.entries(state.dailySeconds)
    .filter(([day, seconds]) => /^\d{4}-\d{2}-\d{2}$/.test(day) && seconds > 0)
    .map(([day]) => day).sort()[0];
  if (period === 'all') return firstDay;
  const start = period === 'day' ? referenceDay
    : period === 'week' ? periodKey('week', referenceDay)
    : period === 'month' ? `${referenceDay.slice(0, 7)}-01`
    : `${referenceDay.slice(0, 4)}-01-01`;
  // The label describes the calendar window, bounded by actual history onset.
  // A period with no listening still has a boundary; it must not show a future
  // first-listening date or inherit another period's all-time start.
  return firstDay && firstDay > start && firstDay <= referenceDay ? firstDay : start;
}
function updateArchivedPeriods(state: DesktopWrappedState, track: DesktopTrack, seconds: number, day: string, countedPlay: boolean, source?: WrappedCollection | null) {
  const result = { ...state.archivedPeriods };
  for (const grain of ['week', 'month', 'year'] as const) {
    const key = `${grain}:${periodKey(grain, day)}`;
    const previous = result[key];
    if (!previous) continue;
    const updated = recordListening({ trackTotals: previous.trackTotals, dailySeconds: {}, albumTotals: previous.albumTotals, collectionTotals: previous.collectionTotals }, track, seconds, day, countedPlay, source);
    result[key] = { trackTotals: updated.trackTotals, listeningSeconds: previous.listeningSeconds + seconds, albumTotals: updated.albumTotals, collectionTotals: updated.collectionTotals };
  }
  return result;
}
