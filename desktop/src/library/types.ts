export type DesktopTrack = {
  path: string;
  title: string;
  uri: string;
};

export type FolderScanResult = {
  folderPath: string;
  tracks: DesktopTrack[];
};
