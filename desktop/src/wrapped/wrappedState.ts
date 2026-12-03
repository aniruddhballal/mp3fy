import type { DesktopTrack } from '../library/types';

export type WrappedTrackTotal = {
  title: string;
  artist: string;
  listeningSeconds: number;
  plays: number;
};

export type DesktopWrappedState = {
  trackTotals: Record<string, WrappedTrackTotal>;
  dailySeconds: Record<string, number>;
};

export const EMPTY_WRAPPED_STATE: DesktopWrappedState = {
  trackTotals: {},
  dailySeconds: {},
};

export function recordListening(state: DesktopWrappedState, track: DesktopTrack, seconds: number, day: string, countedPlay = false): DesktopWrappedState {
  if (!Number.isFinite(seconds) || seconds <= 0) return state;
  const previous = state.trackTotals[track.path] ?? { title: track.title, artist: track.artist, listeningSeconds: 0, plays: 0 };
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
  };
}

export function topWrappedTracks(state: DesktopWrappedState, limit = 5) {
  return Object.entries(state.trackTotals)
    .map(([path, total]) => ({ path, ...total }))
    .sort((a, b) => b.listeningSeconds - a.listeningSeconds || b.plays - a.plays || a.title.localeCompare(b.title))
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
