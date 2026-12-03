export type DesktopTrack = {
  path: string;
  title: string;
  artist: string;
  album: string;
  trackNumber: string;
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
  trackPaths: string[];
};

export type DesktopPlaybackState = {
  path: string;
  currentTime: number;
};

export type DesktopAppState = {
  selectedFolderPath: string | null;
  cachedTracks: DesktopTrack[];
  playlists: DesktopPlaylist[];
  playback: DesktopPlaybackState | null;
};
