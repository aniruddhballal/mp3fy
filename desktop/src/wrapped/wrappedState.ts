import type { DesktopTrack } from '../library/types';

export type WrappedTrackTotal = {
  title: string;
  artist: string;
  listeningSeconds: number;
  plays: number;
};

export type WrappedPeriod = 'all' | 'day' | 'week' | 'month' | 'year';

export type DesktopWrappedState = {
  trackTotals: Record<string, WrappedTrackTotal>;
  dailySeconds: Record<string, number>;
  dailyTrackTotals?: Record<string, Record<string, WrappedTrackTotal>>;
};

export const EMPTY_WRAPPED_STATE: DesktopWrappedState = {
  trackTotals: {},
  dailySeconds: {},
  dailyTrackTotals: {},
};

export function recordListening(state: DesktopWrappedState, track: DesktopTrack, seconds: number, day: string, countedPlay = false): DesktopWrappedState {
  if (!Number.isFinite(seconds) || seconds <= 0) return state;
  const previous = state.trackTotals[track.path] ?? { title: track.title, artist: track.artist, listeningSeconds: 0, plays: 0 };
  const previousDay = state.dailyTrackTotals?.[day]?.[track.path] ?? { title: track.title, artist: track.artist, listeningSeconds: 0, plays: 0 };
  return {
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
  return { trackTotals, dailySeconds, dailyTrackTotals };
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
  return Object.values(state.dailySeconds).reduce((total, seconds) => total + seconds, 0);
}
