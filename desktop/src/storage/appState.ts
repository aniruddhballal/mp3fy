import { app } from 'electron';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { DesktopAppState, DesktopPlaylist, DesktopTrack } from '../library/types';
import type { PlaybackMode, RepeatMode } from '../playback/queue';

const STATE_FILENAME = 'mp3fy-desktop-state.json';
const EMPTY_STATE: DesktopAppState = {
  selectedFolderPath: null,
  cachedTracks: [],
  playlists: [],
  playback: null,
};

let writeQueue = Promise.resolve();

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
    && Array.isArray(playlist.trackPaths) && playlist.trackPaths.every((trackPath) => typeof trackPath === 'string');
}

function parseState(value: unknown): DesktopAppState {
  if (!value || typeof value !== 'object') return { ...EMPTY_STATE };
  const state = value as Partial<DesktopAppState>;
  const playback = state.playback;
  const playbackRecord = playback && typeof playback === 'object' ? playback as Partial<DesktopAppState['playback']> : null;
  const mode: PlaybackMode = playbackRecord?.mode === 'title' || playbackRecord?.mode === 'shuffle' || playbackRecord?.mode === 'listed' ? playbackRecord.mode : 'folder';
  const repeatMode: RepeatMode = playbackRecord?.repeatMode === 'one' ? 'one' : 'all';
  return {
    selectedFolderPath: typeof state.selectedFolderPath === 'string' ? state.selectedFolderPath : null,
    cachedTracks: Array.isArray(state.cachedTracks) ? state.cachedTracks.filter(validTrack) : [],
    playlists: Array.isArray(state.playlists) ? state.playlists.filter(validPlaylist) : [],
    playback: playbackRecord && typeof playbackRecord.path === 'string' && typeof playbackRecord.currentTime === 'number'
      ? {
        path: playbackRecord.path,
        currentTime: Math.max(0, playbackRecord.currentTime),
        queuePaths: Array.isArray(playbackRecord.queuePaths) ? playbackRecord.queuePaths.filter((trackPath): trackPath is string => typeof trackPath === 'string') : [playbackRecord.path],
        queueIndex: typeof playbackRecord.queueIndex === 'number' ? playbackRecord.queueIndex : 0,
        mode,
        repeatMode,
      }
      : null,
  };
}

export async function loadAppState(): Promise<DesktopAppState> {
  try {
    const serialized = await readFile(statePath(), 'utf8');
    return parseState(JSON.parse(serialized));
  } catch {
    return { ...EMPTY_STATE };
  }
}

export function saveAppState(value: unknown): Promise<void> {
  const state = parseState(value);
  writeQueue = writeQueue.catch(() => undefined).then(async () => {
    const destination = statePath();
    const temporary = `${destination}.tmp`;
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(temporary, JSON.stringify(state), 'utf8');
    await rename(temporary, destination);
  });
  return writeQueue;
}
