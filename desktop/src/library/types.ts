import type { PlaybackMode, RepeatMode } from '../playback/queue';
import type { DesktopWrappedState } from '../wrapped/wrappedState';
import type { ListSort } from './sort';

export type DesktopTrack = {
  path: string;
  title: string;
  artist: string;
  album: string;
  trackNumber: string;
  durationSeconds?: number | null;
  artworkUri: string | null;
  uri: string;
};

export type FolderScanResult = {
  folderPath: string;
  tracks: DesktopTrack[];
};

export type DesktopPlaylist = {
  id: string;
  name: string;
  imageUri: string | null;
  trackPaths: string[];
};

export type DesktopPlaybackState = {
  collection?: import('../wrapped/wrappedState').WrappedCollection | null;
  path: string;
  currentTime: number;
  queuePaths: string[];
  sourcePaths?: string[];
  queueIndex: number;
  mode: PlaybackMode;
  repeatMode: RepeatMode;
};

export type DesktopAppState = {
  cloudSync?: import('../../../shared/cloud-sync/protocol').LocalSyncState;
  selectedFolderPath: string | null;
  selectedFolderPaths: string[];
  cachedTracks: DesktopTrack[];
  playlists: DesktopPlaylist[];
  playback: DesktopPlaybackState | null;
  wrapped: DesktopWrappedState;
  listSorts?: Record<string, ListSort>;
};
