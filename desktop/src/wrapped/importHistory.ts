import type { DesktopTrack } from '../library/types';
import { parseWrappedBackup, mergeWrappedState } from './backup';
import { backfillWrappedGroups } from './backfill';
import { snapshotForPeriod, type DesktopWrappedState, type WrappedGroups, type WrappedTrackTotal } from './wrappedState';

const normalize = (value: string) => value.normalize('NFKC').trim().toLocaleLowerCase();
const basename = (value: string) => value.replace(/\\/g, '/').split('/').pop()!;
type Totals = Record<string, WrappedTrackTotal>;

function mapAndroid(contents: string, library: readonly DesktopTrack[], folders: readonly string[], current: DesktopWrappedState) {
  const imported = parseWrappedBackup(contents);
  const report = { matched: 0, ambiguous: 0, unmatched: 0 };
  if (!imported.importId) return { imported: backfillWrappedGroups(imported, library, folders), report };
  const raw = JSON.parse(contents) as { tracks: Array<{ songKey: string; fileName?: string; title: string; artist: string }> };
  const mapping = new Map<string, DesktopTrack>();
  const enrichment = [...library];
  for (const source of raw.tracks) {
    const key = `android-wrapped:${source.songKey}`;
    let candidates = source.fileName ? library.filter(track => normalize(basename(track.path)) === normalize(source.fileName!)) : [];
    if (!candidates.length) candidates = library.filter(track => normalize(track.title) === normalize(source.title) && normalize(track.artist) === normalize(source.artist));
    if (candidates.length > 1) {
      const alreadyPlayed = candidates.filter(track => current.trackTotals[track.path]);
      if (alreadyPlayed.length === 1) candidates = alreadyPlayed;
    }
    if (candidates.length === 1) {
      mapping.set(key, candidates[0]);
      if (imported.trackTotals[key]) report.matched++;
    } else {
      if (imported.trackTotals[key]) candidates.length ? report.ambiguous++ : report.unmatched++;
      // A duplicated file may still have an unambiguous album, but its original
      // folder/playlist cannot be determined from this Android backup.
      const albums = new Set(candidates.map(track => normalize(track.album)));
      if (candidates.length && albums.size === 1 && candidates[0].album.trim()) enrichment.push({ ...candidates[0], path: key });
    }
  }
  const remap = (totals: Totals): Totals => {
    const result: Totals = {};
    for (const [key, total] of Object.entries(totals)) {
      const match = mapping.get(key), path = match?.path ?? key;
      const previous = result[path];
      result[path] = { title: match?.title || total.title, artist: match?.artist || total.artist, listeningSeconds: (previous?.listeningSeconds ?? 0) + total.listeningSeconds, plays: (previous?.plays ?? 0) + total.plays };
    }
    return result;
  };
  imported.trackTotals = remap(imported.trackTotals);
  imported.dailyTrackTotals = Object.fromEntries(Object.entries(imported.dailyTrackTotals ?? {}).map(([day, totals]) => [day, remap(totals)]));
  for (const snapshot of Object.values(imported.archivedPeriods ?? {})) snapshot.trackTotals = remap(snapshot.trackTotals);
  return { imported: backfillWrappedGroups(imported, enrichment, folders), report };
}

// Compare cumulative Android snapshots, keeping only previously unimported
// counters. Pruned rows remain in desktop history and are never subtracted.
function difference(next: DesktopWrappedState, previous: DesktopWrappedState): DesktopWrappedState {
  const tracks = (next: Totals = {}, before: Totals = {}): Totals => Object.fromEntries(Object.entries(next).map(([key, total]) => [key, { ...total, listeningSeconds: Math.max(0, total.listeningSeconds - (before[key]?.listeningSeconds ?? 0)), plays: Math.max(0, total.plays - (before[key]?.plays ?? 0)) }]).filter(([, total]) => (total as WrappedTrackTotal).listeningSeconds > 0.0000001 || (total as WrappedTrackTotal).plays > 0));
  const groups = (next: WrappedGroups = {}, before: WrappedGroups = {}): WrappedGroups => Object.fromEntries(Object.entries(next).map(([key, total]) => [key, { ...total, listeningSeconds: Math.max(0, total.listeningSeconds - (before[key]?.listeningSeconds ?? 0)) }]).filter(([, total]) => (total as WrappedGroups[string]).listeningSeconds > 0.0000001));
  const dailyGroups = (next: Record<string, WrappedGroups> = {}, before: Record<string, WrappedGroups> = {}) => Object.fromEntries(Object.entries(next).map(([day, total]) => [day, groups(total, before[day])]));
  return { ...next, trackTotals: tracks(next.trackTotals, previous.trackTotals), dailySeconds: Object.fromEntries(Object.entries(next.dailySeconds).map(([day, seconds]) => [day, Math.max(0, seconds - (previous.dailySeconds[day] ?? 0))])), dailyTrackTotals: Object.fromEntries(Object.entries(next.dailyTrackTotals ?? {}).map(([day, total]) => [day, tracks(total, previous.dailyTrackTotals?.[day])])), albumTotals: groups(next.albumTotals, previous.albumTotals), collectionTotals: groups(next.collectionTotals, previous.collectionTotals), dailyAlbumTotals: dailyGroups(next.dailyAlbumTotals, previous.dailyAlbumTotals), dailyCollectionTotals: dailyGroups(next.dailyCollectionTotals, previous.dailyCollectionTotals), archivedPeriods: Object.fromEntries(Object.entries(next.archivedPeriods ?? {}).map(([key, snapshot]) => { const before = snapshotForPeriod(previous, key); return [key, { trackTotals: tracks(snapshot.trackTotals, before.trackTotals), listeningSeconds: Math.max(0, snapshot.listeningSeconds - before.listeningSeconds), albumTotals: groups(snapshot.albumTotals, before.albumTotals), collectionTotals: groups(snapshot.collectionTotals, before.collectionTotals) }]; })) };
}

function maximum(a: DesktopWrappedState, b: DesktopWrappedState): DesktopWrappedState {
  // max(a,b) = a + positive(b-a), for every independent counter.
  return mergeWrappedState(a, { ...difference(b, a), importId: undefined, sourceBackups: undefined });
}

export function importWrappedHistory(current: DesktopWrappedState, contents: string, library: readonly DesktopTrack[], folders: readonly string[]) {
  const { imported, report } = mapAndroid(contents, library, folders, current);
  if (imported.importId && current.sourceBackups?.[imported.importId]) return { state: current, report: { ...report, alreadyImported: true } };
  let baseline: DesktopWrappedState = { trackTotals: {}, dailySeconds: {} };
  if (imported.importId) {
    for (const [id, raw] of Object.entries(current.sourceBackups ?? {})) {
      if (id.startsWith('android-v1:')) baseline = maximum(baseline, mapAndroid(raw, library, folders, current).imported);
    }
  }
  const addition = imported.importId ? difference(imported, baseline) : imported;
  return { state: mergeWrappedState(current, addition), report: { ...report, alreadyImported: false } };
}
