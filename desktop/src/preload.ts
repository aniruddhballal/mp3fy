import { contextBridge } from 'electron';

contextBridge.exposeInMainWorld('mp3fyDesktop', {
  platform: process.platform,
  version: process.versions.electron,
});
