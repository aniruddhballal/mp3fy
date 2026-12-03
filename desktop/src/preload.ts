import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('mp3fyDesktop', {
  platform: process.platform,
  version: process.versions.electron,
  chooseFolder: () => ipcRenderer.invoke('library:choose-folder'),
  scanFolder: (folderPath: string) => ipcRenderer.invoke('library:scan-folder', folderPath),
  loadTrackDetails: (filePath: string) => ipcRenderer.invoke('library:load-track-details', filePath),
});
