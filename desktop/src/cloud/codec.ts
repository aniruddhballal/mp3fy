import {
  combine,
  counterKey,
  maximum,
  songId,
  type Counter,
  type Counters,
} from '../../../shared/cloud-sync/protocol';
import type { DesktopAppState, DesktopTrack } from '../library/types';
import type {
  DesktopWrappedState,
  WrappedGroups,
  WrappedTrackTotal,
} from '../wrapped/wrappedState';
import { periodKey, snapshotForPeriod } from '../wrapped/wrappedState';
import { parseWrappedBackup } from '../wrapped/backup';
import { folderDisplayName } from '../library/folderPaths';
const basename = (value: string) => value.replace(/\\/g, '/').split('/').pop()!;
export function desktopCounters(
  state: DesktopWrappedState,
  library: readonly DesktopTrack[],
): Counters {
  const result: Counters = {};
  const names = new Map(library.map((track) => [track.path, basename(track.path)]));
  for (const raw of Object.values(state.sourceBackups ?? {})) {
    try {
      const data = JSON.parse(raw);
      for (const track of data.tracks ?? [])
        if (track.fileName) names.set(`android-wrapped:${track.songKey}`, track.fileName);
    } catch {}
  }
  const add = (counter: Counter) => {
    const key = counterKey(counter.meta),
      old = result[key];
    result[key] = {
      ...counter,
      seconds: counter.seconds + (old?.seconds ?? 0),
      plays: counter.plays + (old?.plays ?? 0),
    };
  };
  const tracks = (period: string, totals: Record<string, WrappedTrackTotal>) => {
    for (const [path, total] of Object.entries(totals)) {
      const fileName = path.startsWith('file:')
        ? path.slice(5)
        : (names.get(path) ??
          (!path.startsWith('android-wrapped:') && !path.startsWith('legacy:')
            ? basename(path)
            : undefined));
      const id =
        path.startsWith('file:') || path.startsWith('legacy:')
          ? path
          : fileName
            ? songId(fileName)
            : `legacy:${path}`;
      add({
        seconds: total.listeningSeconds,
        plays: total.plays,
        meta: {
          kind: 'track',
          period,
          id,
          name: total.title,
          artist: total.artist,
          ...(fileName ? { fileName } : {}),
        },
      });
    }
  };
  const groups = (period: string, kind: 'album' | 'collection', totals: WrappedGroups = {}) => {
    for (const total of Object.values(totals)) {
      const id =
        kind === 'album'
          ? total.name.trim().toLocaleLowerCase()
          : `${total.kind ?? 'folder'}:${total.name.normalize('NFC').toLowerCase()}`;
      add({
        seconds: total.listeningSeconds,
        plays: 0,
        meta: {
          kind,
          period,
          id,
          name: total.name,
          ...(total.kind ? { collectionKind: total.kind } : {}),
        },
      });
    }
  };
  tracks('all', state.trackTotals);
  groups('all', 'album', state.albumTotals);
  groups('all', 'collection', state.collectionTotals);
  for (const [day, seconds] of Object.entries(state.dailySeconds))
    add({ seconds, plays: 0, meta: { kind: 'day', period: `day:${day}`, id: day, name: day } });
  for (const [day, totals] of Object.entries(state.dailyTrackTotals ?? {}))
    tracks(`day:${day}`, totals);
  for (const [day, totals] of Object.entries(state.dailyAlbumTotals ?? {}))
    groups(`day:${day}`, 'album', totals);
  for (const [day, totals] of Object.entries(state.dailyCollectionTotals ?? {}))
    groups(`day:${day}`, 'collection', totals);
  const periods = new Set(Object.keys(state.archivedPeriods ?? {}));
  for (const day of Object.keys(state.dailySeconds))
    for (const grain of ['week', 'month', 'year'] as const)
      periods.add(`${grain}:${periodKey(grain, day)}`);
  for (const key of periods) {
    const snapshot = snapshotForPeriod(state, key);
    tracks(key, snapshot.trackTotals);
    groups(key, 'album', snapshot.albumTotals);
    groups(key, 'collection', snapshot.collectionTotals);
    add({
      seconds: snapshot.listeningSeconds,
      plays: 0,
      meta: { kind: 'day', period: key, id: key, name: key },
    });
  }
  return result;
}
export function androidBaseline(state: DesktopAppState): Counters {
  let result: Counters = {};
  for (const [id, raw] of Object.entries(state.wrapped.sourceBackups ?? {}))
    if (id.startsWith('android-v1:')) {
      // The subtraction anchor describes the phone's native filenames, before
      // desktop metadata matching or ambiguous-folder enrichment changes them.
      result = maximum(result, desktopCounters(parseWrappedBackup(raw), []));
    }
  return result;
}
export function countersToDesktop(
  counters: Counters,
  current: DesktopAppState,
): DesktopWrappedState {
  const state: DesktopWrappedState = {
    trackTotals: {},
    dailySeconds: {},
    dailyTrackTotals: {},
    albumTotals: {},
    collectionTotals: {},
    dailyAlbumTotals: {},
    dailyCollectionTotals: {},
    archivedPeriods: {},
    ...(current.wrapped.sourceBackups ? { sourceBackups: current.wrapped.sourceBackups } : {}),
  };
  const candidates = new Map<string, DesktopTrack[]>();
  for (const track of current.cachedTracks) {
    const key = songId(basename(track.path));
    candidates.set(key, [...(candidates.get(key) ?? []), track]);
  }
  const resolve = (id: string) => {
    const matches = candidates.get(id) ?? [];
    if (matches.length === 1) return matches[0].path;
    const existing = matches.filter((track) => current.wrapped.trackTotals[track.path]);
    return existing.length === 1 ? existing[0].path : id;
  };
  for (const counter of Object.values(counters)) {
    const { meta, seconds, plays } = counter;
    const archive =
      meta.period !== 'all' && !meta.period.startsWith('day:')
        ? (state.archivedPeriods![meta.period] ??= {
            trackTotals: {},
            listeningSeconds: 0,
            albumTotals: {},
            collectionTotals: {},
          })
        : null;
    const day = meta.period.slice(4);
    if (meta.kind === 'day') {
      if (archive) archive.listeningSeconds = seconds;
      else if (meta.period.startsWith('day:')) state.dailySeconds[day] = seconds;
      continue;
    }
    if (meta.kind === 'track') {
      const totals =
        meta.period === 'all'
          ? state.trackTotals
          : archive
            ? archive.trackTotals
            : (state.dailyTrackTotals![day] ??= {});
      totals[resolve(meta.id)] = {
        title: meta.name,
        artist: meta.artist ?? '',
        listeningSeconds: seconds,
        plays,
      };
      continue;
    }
    let id = meta.id;
    if (meta.kind === 'collection') {
      const matches =
        meta.collectionKind === 'playlist'
          ? current.playlists
              .filter(
                (p) =>
                  p.name.normalize('NFC').toLowerCase() ===
                  meta.name.normalize('NFC').toLowerCase(),
              )
              .map((p) => p.id)
          : current.selectedFolderPaths.filter(
              (folder) =>
                folderDisplayName(folder).normalize('NFC').toLowerCase() ===
                meta.name.normalize('NFC').toLowerCase(),
            );
      if (matches.length === 1) id = `${meta.collectionKind ?? 'folder'}:${matches[0]}`;
    }
    const groups =
      meta.kind === 'album'
        ? meta.period === 'all'
          ? state.albumTotals!
          : archive
            ? archive.albumTotals!
            : (state.dailyAlbumTotals![day] ??= {})
        : meta.period === 'all'
          ? state.collectionTotals!
          : archive
            ? archive.collectionTotals!
            : (state.dailyCollectionTotals![day] ??= {});
    groups[id] = {
      name: meta.name,
      listeningSeconds: seconds,
      ...(meta.collectionKind ? { kind: meta.collectionKind } : {}),
    };
  }
  return state;
}
