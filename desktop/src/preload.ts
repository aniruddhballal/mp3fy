import { contextBridge, ipcRenderer, webUtils } from 'electron';
import type { DesktopAppState } from './library/types';
import type { LyricsQuery, LyricsResult } from './lyrics/lyrics';
import { platformDefaults } from './platformDefaults';

const defaults = platformDefaults(process.platform, process.env.MP3FY_DISABLE_WINDOWS_DEFAULTS === '1');

contextBridge.exposeInMainWorld('mp3fyDesktop', {
  platform: process.platform,
  version: process.versions.electron,
  defaultMusicFolder: defaults?.musicFolder ?? null,
  chooseFolder: () => ipcRenderer.invoke('library:choose-folder'),
  chooseParentFolder: () => ipcRenderer.invoke('library:choose-parent-folder'),
  scanFolder: (folderPath: string) => ipcRenderer.invoke('library:scan-folder', folderPath),
  loadTrackDetails: (filePath: string) => ipcRenderer.invoke('library:load-track-details', filePath),
  loadTrackArtwork: (filePath: string) => ipcRenderer.invoke('library:load-track-artwork', filePath) as Promise<string | null>,
  loadFolderArtwork: (folderPath: string) => ipcRenderer.invoke('library:load-folder-artwork', folderPath) as Promise<string | null>,
  chooseImage: () => ipcRenderer.invoke('library:choose-image') as Promise<string | null>,
  getState: () => ipcRenderer.invoke('app:get-state') as Promise<DesktopAppState>,
  saveState: (state: Partial<DesktopAppState>) => ipcRenderer.invoke('app:save-state', state) as Promise<void>,
  saveStatePatch: (state: Partial<DesktopAppState>) => ipcRenderer.invoke('app:save-state-patch', state) as Promise<void>,
  recordListening: (event: unknown) => ipcRenderer.invoke('wrapped:listen', event),
  applyWrappedImport: (contents: string) => ipcRenderer.invoke('wrapped:apply-import', contents),
  cloudStatus: () => ipcRenderer.invoke('cloud:status'),
  configureCloud: (value: unknown) => ipcRenderer.invoke('cloud:configure', value),
  syncCloud: (value: unknown) => ipcRenderer.invoke('cloud:sync', value),
  disconnectCloud: () => ipcRenderer.invoke('cloud:disconnect'),
  onWrappedChanged: (callback: (state: import('./wrapped/wrappedState').DesktopWrappedState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: import('./wrapped/wrappedState').DesktopWrappedState) => callback(state);
    ipcRenderer.on('wrapped:changed', listener);
    return () => ipcRenderer.removeListener('wrapped:changed', listener);
  },
  getBackupStatus: () => ipcRenderer.invoke('wrapped:backup-status'),
  chooseBackupFolder: () => ipcRenderer.invoke('wrapped:choose-backup-folder'),
  onBackupStatus: (callback: (status: import('./storage/wrappedBackup').BackupStatus) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, status: import('./storage/wrappedBackup').BackupStatus) => callback(status);
    ipcRenderer.on('wrapped:backup-status', listener);
    return () => ipcRenderer.removeListener('wrapped:backup-status', listener);
  },
  exportWrapped: (contents: string) => ipcRenderer.invoke('wrapped:export', contents) as Promise<string | null>,
  importWrapped: () => ipcRenderer.invoke('wrapped:import') as Promise<{ filePath: string; contents: string } | null>,
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  fetchLyrics: (query: LyricsQuery) => ipcRenderer.invoke('lyrics:fetch', query) as Promise<LyricsResult>,
  onGlobalPlaybackShortcut: (callback: (action: string) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, action: string) => callback(action);
    ipcRenderer.on('playback:shortcut', listener);
    return () => ipcRenderer.removeListener('playback:shortcut', listener);
  },
});
