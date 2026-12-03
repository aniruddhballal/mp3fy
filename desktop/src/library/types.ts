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
