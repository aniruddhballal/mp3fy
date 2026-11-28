export type PlaylistRecord = { id: string; name: string; imageUri: string | null; trackUris: string[] };

export function isCustomPlaylist(value: unknown): value is PlaylistRecord {
  if (!value || typeof value !== 'object') return false;
  const item = value as Partial<PlaylistRecord>;
  return typeof item.id === 'string' && item.id.length > 0
    && typeof item.name === 'string' && item.name.trim().length > 0
    && (item.imageUri === null || typeof item.imageUri === 'string')
    && Array.isArray(item.trackUris) && item.trackUris.every((uri) => typeof uri === 'string');
}

export function playlistTracks<T extends { uri: string }>(uris: readonly string[], tracks: readonly T[]): T[] {
  const byUri = new Map(tracks.map((track) => [track.uri, track]));
  return uris.map((uri) => byUri.get(uri)).filter((track): track is T => Boolean(track));
}

export function movePlaylistSong(uris: readonly string[], from: number, to: number): string[] {
  if (from < 0 || to < 0 || from >= uris.length || to >= uris.length) return [...uris];
  const next = [...uris];
  const [uri] = next.splice(from, 1);
  next.splice(to, 0, uri);
  return next;
}
