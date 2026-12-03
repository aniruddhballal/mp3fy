import type { DesktopTrack } from '../library/types';
import { folderDisplayName, isTrackInFolder } from '../library/folderPaths';
import type { DesktopWrappedState, WrappedGroups, WrappedTrackTotal, WrappedCollection } from './wrappedState';

// Old snapshots know the song path, but not which playlist launched playback.
// Infer its containing library folder only when that period has no attribution.
// Existing source totals are authoritative and must never be counted twice.
export function backfillWrappedGroups(state: DesktopWrappedState, tracks: readonly DesktopTrack[], folders: readonly string[]): DesktopWrappedState {
  const byPath = new Map(tracks.map(track => [track.path, track]));
  const orderedFolders = [...folders].sort((a, b) => b.length - a.length);
  const infer = (totals: Record<string, WrappedTrackTotal>, category: 'album' | 'folder', existing: WrappedGroups = {}): WrappedGroups => {
    if (Object.keys(existing).length) return existing;
    const result: WrappedGroups = {};
    for (const [path, total] of Object.entries(totals)) {
      if (!(total.listeningSeconds > 0)) continue;
      const album = byPath.get(path)?.album.trim();
      const folder = category === 'folder' ? orderedFolders.find(folder => isTrackInFolder(path, folder)) : undefined;
      const key = category === 'album' ? album?.toLocaleLowerCase() : folder ? `folder:${folder}` : undefined;
      const name = category === 'album' ? album : folder ? folderDisplayName(folder) : undefined;
      if (!key || !name) continue;
      result[key] = { name, listeningSeconds: (result[key]?.listeningSeconds ?? 0) + total.listeningSeconds, ...(category === 'folder' ? { kind: 'folder' as const } : {}) };
    }
    return result;
  };
  const dailyAlbumTotals = { ...state.dailyAlbumTotals };
  const dailyCollectionTotals = { ...state.dailyCollectionTotals };
  for (const [day, totals] of Object.entries(state.dailyTrackTotals ?? {})) {
    dailyAlbumTotals[day] = infer(totals, 'album', dailyAlbumTotals[day]);
    dailyCollectionTotals[day] = infer(totals, 'folder', dailyCollectionTotals[day]);
  }
  const archivedPeriods = state.archivedPeriods ? Object.fromEntries(Object.entries(state.archivedPeriods).map(([key, snapshot]) => [key, { ...snapshot, albumTotals: infer(snapshot.trackTotals, 'album', snapshot.albumTotals), collectionTotals: infer(snapshot.trackTotals, 'folder', snapshot.collectionTotals) }])) : undefined;
  return { ...state, ...(archivedPeriods ? { archivedPeriods } : {}), albumTotals: infer(state.trackTotals, 'album', state.albumTotals), collectionTotals: infer(state.trackTotals, 'folder', state.collectionTotals), dailyAlbumTotals, dailyCollectionTotals };
}

export function inferWrappedFolder(trackPath: string, folders: readonly string[]): WrappedCollection | null {
  const folder = [...folders].sort((a, b) => b.length - a.length).find(folder => isTrackInFolder(trackPath, folder));
  return folder ? { id: folder, name: folderDisplayName(folder), kind: 'folder' } : null;
}
