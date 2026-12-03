import type { DesktopAppState, FolderScanResult } from '../library/types';
import type { LyricsQuery, LyricsResult } from '../lyrics/lyrics';

declare global {
  interface Window {
    mp3fyDesktop: {
      platform: string;
      version: string;
      defaultMusicFolder: string | null;
      chooseFolder: () => Promise<FolderScanResult | null>;
      chooseParentFolder: () => Promise<FolderScanResult[] | null>;
      scanFolder: (folderPath: string) => Promise<FolderScanResult>;
      loadTrackDetails: (filePath: string) => Promise<FolderScanResult['tracks'][number]>;
      loadTrackArtwork?: (filePath: string) => Promise<string | null>;
      loadFolderArtwork: (folderPath: string) => Promise<string | null>;
      chooseImage: () => Promise<string | null>;
      getState: () => Promise<DesktopAppState>;
      saveState: (state: Partial<DesktopAppState>) => Promise<void>;
      saveStatePatch?: (state: Partial<DesktopAppState>) => Promise<void>;
      getBackupStatus?: () => Promise<import('../storage/wrappedBackup').BackupStatus>;
      chooseBackupFolder?: () => Promise<import('../storage/wrappedBackup').BackupStatus | null>;
      onBackupStatus?: (callback: (status: import('../storage/wrappedBackup').BackupStatus) => void) => () => void;
      exportWrapped: (contents: string) => Promise<string | null>;
      importWrapped: () => Promise<{ filePath: string; contents: string } | null>;
      getPathForFile: (file: File) => string;
      fetchLyrics: (query: LyricsQuery) => Promise<LyricsResult>;
      onGlobalPlaybackShortcut: (callback: (action: string) => void) => () => void;
    };
  }
}
