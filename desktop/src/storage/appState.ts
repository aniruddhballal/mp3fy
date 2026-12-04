import { importWrappedHistory } from '../wrapped/importHistory';
import { songId } from '../../../shared/cloud-sync/protocol';
import { parseWrappedBackup } from '../wrapped/backup';
import { backfillWrappedGroups, inferWrappedFolder } from '../wrapped/backfill';
import { app } from 'electron';
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { constants } from 'node:fs';
import { WrappedDatabase } from './wrappedDatabase';
import type { DesktopAppState, DesktopPlaylist, DesktopTrack } from '../library/types';
import { mediaUriForPath } from '../library/metadata';
import { isPlaybackMode, type PlaybackMode, type RepeatMode } from '../playback/queue';
import { sanitizeListSorts } from '../library/sort';
import { EMPTY_WRAPPED_STATE, recordListening, sanitizeGroups, sanitizeDailyGroups, type DesktopWrappedState } from '../wrapped/wrappedState';
import { createBufferedWriter } from './bufferedWriter';

const STATE_FILENAME = 'mp3fy-desktop-state.json';
const EMPTY_STATE: DesktopAppState = {
  selectedFolderPath: null,
  selectedFolderPaths: [],
  cachedTracks: [],
  playlists: [],
  playback: null,
  wrapped: EMPTY_WRAPPED_STATE,
};

let historyChanged: (() => void) | undefined;
export const onWrappedHistoryChanged = (listener: () => void) => { historyChanged = listener; };
let wrappedDatabase: WrappedDatabase;
let lastJsonState: string | undefined;
let cachedState: DesktopAppState | null = null;
let loading: Promise<DesktopAppState> | null = null;
const writer = createBufferedWriter<DesktopAppState>(async state => {
  const destination = statePath();
  const temporary = `${destination}.tmp`;
  await mkdir(path.dirname(destination), { recursive: true });
  wrappedDatabase.save(state.wrapped, state.cloudSync);
  const { wrapped: _wrapped, cloudSync: _cloudSync, ...settings } = state;
  const serialized = JSON.stringify(settings);
  if (serialized === lastJsonState) return;
  await writeFile(temporary, serialized, 'utf8');
  await rename(temporary, destination);
  lastJsonState = serialized;
});

function statePath() {
  return path.join(app.getPath('userData'), STATE_FILENAME);
}

function validTrack(value: unknown): value is DesktopTrack {
  if (!value || typeof value !== 'object') return false;
  const track = value as Partial<DesktopTrack>;
  return typeof track.path === 'string' && typeof track.title === 'string'
    && typeof track.artist === 'string' && typeof track.album === 'string'
    && typeof track.trackNumber === 'string' && (track.artworkUri === null || typeof track.artworkUri === 'string')
    && typeof track.uri === 'string';
}

function validPlaylist(value: unknown): value is DesktopPlaylist {
  if (!value || typeof value !== 'object') return false;
  const playlist = value as Partial<DesktopPlaylist>;
  return typeof playlist.id === 'string' && playlist.id.length > 0
    && typeof playlist.name === 'string' && playlist.name.trim().length > 0
    && (playlist.imageUri === undefined || playlist.imageUri === null || typeof playlist.imageUri === 'string')
    && Array.isArray(playlist.trackPaths) && playlist.trackPaths.every((trackPath) => typeof trackPath === 'string');
}

function sanitizeWrappedTotals(value: unknown): DesktopWrappedState['trackTotals'] {
  if (!value || typeof value !== 'object') return {};
  return Object.fromEntries(Object.entries(value).filter(([, total]) => total && typeof total === 'object' && typeof (total as DesktopWrappedState['trackTotals'][string]).title === 'string').map(([trackPath, total]) => {
    const item = total as DesktopWrappedState['trackTotals'][string];
    return [trackPath, { title: item.title, artist: typeof item.artist === 'string' ? item.artist : '', listeningSeconds: typeof item.listeningSeconds === 'number' ? Math.max(0, item.listeningSeconds) : 0, plays: typeof item.plays === 'number' ? Math.max(0, item.plays) : 0 }];
  }));
}

function parseState(value: unknown): DesktopAppState {
  if (!value || typeof value !== 'object') return { ...EMPTY_STATE };
  const state = value as Partial<DesktopAppState>;
  const selectedFolderPaths = Array.isArray(state.selectedFolderPaths)
    ? [...new Set(state.selectedFolderPaths.filter((folderPath): folderPath is string => typeof folderPath === 'string' && folderPath.trim().length > 0))]
    : (typeof state.selectedFolderPath === 'string' ? [state.selectedFolderPath] : []);
  const playback = state.playback;
  const playbackRecord = playback && typeof playback === 'object' ? playback as Partial<DesktopAppState['playback']> : null;
  const wrapped = state.wrapped && typeof state.wrapped === 'object' ? state.wrapped as Partial<DesktopWrappedState> : null;
  const trackTotals = wrapped?.trackTotals && typeof wrapped.trackTotals === 'object' ? wrapped.trackTotals : {};
  const dailySeconds = wrapped?.dailySeconds && typeof wrapped.dailySeconds === 'object' ? wrapped.dailySeconds : {};
  const dailyTrackTotals = wrapped?.dailyTrackTotals && typeof wrapped.dailyTrackTotals === 'object' ? wrapped.dailyTrackTotals : {};
  const mode: PlaybackMode = isPlaybackMode(playbackRecord?.mode) ? playbackRecord.mode : 'listed';
  const repeatMode: RepeatMode = playbackRecord?.repeatMode === 'one' ? 'one' : 'all';
  return {
    selectedFolderPath: typeof state.selectedFolderPath === 'string' ? state.selectedFolderPath : null,
    selectedFolderPaths,
    listSorts: sanitizeListSorts(state.listSorts),
    cachedTracks: Array.isArray(state.cachedTracks) ? state.cachedTracks.filter(validTrack).map((track) => ({ ...track, uri: mediaUriForPath(track.path) })) : [],
    playlists: Array.isArray(state.playlists) ? state.playlists.filter((playlist): playlist is DesktopPlaylist => validPlaylist(playlist)).map((playlist) => ({ ...playlist, imageUri: playlist.imageUri ?? null })) : [],
    playback: playbackRecord && typeof playbackRecord.path === 'string' && typeof playbackRecord.currentTime === 'number'
      ? {
        path: playbackRecord.path,
        collection: validCollection(playbackRecord.collection),
        currentTime: Math.max(0, playbackRecord.currentTime),
        queuePaths: Array.isArray(playbackRecord.queuePaths) ? playbackRecord.queuePaths.filter((trackPath): trackPath is string => typeof trackPath === 'string') : [playbackRecord.path],
        sourcePaths: Array.isArray(playbackRecord.sourcePaths) ? playbackRecord.sourcePaths.filter((trackPath): trackPath is string => typeof trackPath === 'string') : undefined,
        queueIndex: typeof playbackRecord.queueIndex === 'number' ? playbackRecord.queueIndex : 0,
        mode,
        repeatMode,
      }
      : null,
    wrapped: {
      ...(wrapped?.archivedPeriods || wrapped?.sourceBackups ? (() => {
        const extended = parseWrappedBackup(JSON.stringify({ format: 'mp3fy-wrapped-desktop', version: 1, createdAt: '', wrapped: { trackTotals: {}, dailySeconds: {}, archivedPeriods: wrapped.archivedPeriods, sourceBackups: wrapped.sourceBackups } }));
        return { archivedPeriods: extended.archivedPeriods, sourceBackups: extended.sourceBackups };
      })() : {}),
      albumTotals: sanitizeGroups(wrapped?.albumTotals), collectionTotals: sanitizeGroups(wrapped?.collectionTotals),
      dailyAlbumTotals: sanitizeDailyGroups(wrapped?.dailyAlbumTotals), dailyCollectionTotals: sanitizeDailyGroups(wrapped?.dailyCollectionTotals),
      trackTotals: sanitizeWrappedTotals(trackTotals),
      dailySeconds: Object.fromEntries(Object.entries(dailySeconds).filter(([, seconds]) => typeof seconds === 'number').map(([day, seconds]) => [day, Math.max(0, seconds as number)])),
      dailyTrackTotals: Object.fromEntries(Object.entries(dailyTrackTotals).filter(([day, totals]) => /^\d{4}-\d{2}-\d{2}$/.test(day)).map(([day, totals]) => [day, sanitizeWrappedTotals(totals)])),
    },
  };
}

export async function loadAppState(): Promise<DesktopAppState> {
  if (cachedState) return cachedState;
  loading ??= (async () => {
    let legacy: DesktopAppState;
    let exists = false;
    try { legacy = parseState(JSON.parse(await readFile(statePath(), 'utf8'))); exists = true; }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      legacy = { ...EMPTY_STATE };
    }
    await mkdir(app.getPath('userData'), { recursive: true });
    wrappedDatabase = new WrappedDatabase(path.join(app.getPath('userData'), 'mp3fy-wrapped.db'));
    if (!wrappedDatabase.migrated) {
      // Preserve an exact pre-migration copy, never overwrite an existing backup.
      if (exists) {
        try { await copyFile(statePath(), `${statePath()}.pre-sqlite.json`, constants.COPYFILE_EXCL); }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
      }
      wrappedDatabase.save(legacy.wrapped);
    }
    const stored = wrappedDatabase.load();
    const enriched = backfillWrappedGroups(stored, legacy.cachedTracks, legacy.selectedFolderPaths);
    if (JSON.stringify(stored) !== JSON.stringify(enriched)) wrappedDatabase.save(enriched);
    const playback = legacy.playback && !legacy.playback.collection
      ? { ...legacy.playback, collection: inferWrappedFolder(legacy.playback.path, legacy.selectedFolderPaths) }
      : legacy.playback;
    cachedState = { ...legacy, playback, wrapped: enriched, cloudSync: wrappedDatabase.cloudSyncState() };
    return cachedState;
  })();
  return loading;
}

export async function saveAppState(value: unknown): Promise<void> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid desktop state update.');
  await loadAppState();
  const normalized = parseState(value);
  const patch = Object.fromEntries(Object.entries(normalized).filter(([key]) => Object.hasOwn(value, key))) as Partial<DesktopAppState>;
  if (patch.cachedTracks) patch.wrapped = backfillWrappedGroups(cachedState!.wrapped, patch.cachedTracks, patch.selectedFolderPaths ?? cachedState!.selectedFolderPaths);
  cachedState = { ...cachedState!, ...patch };
  writer.stage(cachedState);
  if (patch.wrapped) historyChanged?.();
  // Library edits, seeks, pauses and playback changes remain immediately durable.
  // Repeated listening-time updates share the next write instead of rewriting
  // the whole library for every browser timeupdate event.
  if (Object.keys(patch).some(key => key !== 'wrapped')) await writer.flush();
}

export const flushAppState = () => writer.flush();

function validCollection(value: unknown): import('../wrapped/wrappedState').WrappedCollection | null {
  if (!value || typeof value !== 'object') return null;
  const item = value as import('../wrapped/wrappedState').WrappedCollection;
  return typeof item.id === 'string' && typeof item.name === 'string' && (item.kind === 'folder' || item.kind === 'playlist') ? { id: item.id, name: item.name, kind: item.kind } : null;
}

export async function commitCloudSync(update: (current: DesktopAppState) => { wrapped: DesktopWrappedState; cloudSync: import('../../../shared/cloud-sync/protocol').LocalSyncState }) {
  await loadAppState();
  const result = update(cachedState!);
  cachedState = { ...cachedState!, ...result };
  writer.stage(cachedState); historyChanged?.();
  await writer.flush();
}
export async function persistCloudState(cloudSync: import('../../../shared/cloud-sync/protocol').LocalSyncState) {
  await commitCloudSync(current => ({ wrapped: current.wrapped, cloudSync }));
}
export async function recordDesktopListening(event: { track: DesktopTrack; seconds: number; day: string; countedPlay: boolean; source?: import('../wrapped/wrappedState').WrappedCollection | null }) {
  await loadAppState();
  const state = cachedState!;
  if (!validTrack(event.track) || !Number.isFinite(event.seconds) || event.seconds <= 0 || event.seconds > 2 || !/^\d{4}-\d{2}-\d{2}$/.test(event.day)) throw new Error('Invalid listening delta.');
  const canonical = songId(event.track.path.replace(/\\/g, '/').split('/').pop()!);
  const track = !state.wrapped.trackTotals[event.track.path] && state.wrapped.trackTotals[canonical] ? { ...event.track, path: canonical } : event.track;
  cachedState = { ...state, wrapped: recordListening(state.wrapped, track, event.seconds, event.day, !!event.countedPlay, event.source) };
  writer.stage(cachedState); historyChanged?.();
}

export async function applyWrappedImport(contents: string) {
  await loadAppState();
  const current = cachedState!;
  const result = importWrappedHistory(current.wrapped, contents, current.cachedTracks, current.selectedFolderPaths);
  cachedState = { ...current, wrapped: result.state };
  writer.stage(cachedState); historyChanged?.();
  await writer.flush();
  return result;
}
