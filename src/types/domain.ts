import type { PlaybackMode } from '../features/playback/playbackOrder';

export type Folder = { name: string; uri: string; imageUri?: string | null };
export type Track = { folderName: string; folderUri: string; name: string; uri: string };
export type CustomPlaylist = { id: string; name: string; imageUri: string | null; trackUris: string[] };
export type LibrarySnapshot = { folders: Folder[]; tracks: Track[] };
export type TrackMetadata = { title: string; artist: string; album: string; trackNumber: string };
export type RepeatMode = 'all' | 'one';
export type SavedPlayback = {
  track: Track;
  queueUris: string[];
  currentTime: number;
  mode: PlaybackMode | 'sequential';
  modeVersion?: 2;
  repeatMode: RepeatMode;
  standalone: boolean;
  playlistId?: string;
};

export type Screen =
  | { kind: 'folders' }
  | { kind: 'sync' }
  | { kind: 'songs'; folderUri: string }
  | { kind: 'playlist'; playlistId: string }
  | { kind: 'player'; returnTo: 'folders' | 'songs' | 'playlist'; folderUri?: string; playlistId?: string }
  | { kind: 'queue'; returnTo: 'folders' | 'songs' | 'playlist' | 'player'; folderUri?: string; playlistId?: string; playerReturnTo?: 'folders' | 'songs' | 'playlist' }
  | { kind: 'wrapped'; returnTo: 'folders' | 'songs' | 'playlist' | 'player'; folderUri?: string; playlistId?: string; playerReturnTo?: 'folders' | 'songs' | 'playlist' };
