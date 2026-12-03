export function movePlaylistTrack(trackPaths: readonly string[], trackPath: string, offset: -1 | 1): string[] {
  const from = trackPaths.indexOf(trackPath);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= trackPaths.length) return [...trackPaths];
  const next = [...trackPaths];
  [next[from], next[to]] = [next[to], next[from]];
  return next;
}
