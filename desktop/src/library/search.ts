import type { DesktopTrack } from './types';

export function filterTracks(tracks: readonly DesktopTrack[], query: string): DesktopTrack[] {
  const normalized = query.trim().toLocaleLowerCase();
  if (!normalized) return [...tracks];
  return tracks.filter((track) => [track.title, track.artist, track.album, track.path]
    .some((field) => field.toLocaleLowerCase().includes(normalized)));
}
