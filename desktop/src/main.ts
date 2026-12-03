import { app, BrowserWindow, dialog, ipcMain } from 'electron';
import path from 'node:path';
import { loadTrackDetails } from './library/metadata';
import { scanFolder } from './library/scanFolder';
import { loadAppState, saveAppState } from './storage/appState';

const createWindow = () => {
  const window = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  window.once('ready-to-show', () => window.show());

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    void window.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    void window.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`));
  }
};

ipcMain.handle('library:choose-folder', async () => {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory'],
    title: 'Choose a music folder',
  });
  if (result.canceled || !result.filePaths[0]) return null;

  const folderPath = result.filePaths[0];
  return { folderPath, tracks: await scanFolder(folderPath) };
});

ipcMain.handle('library:scan-folder', async (_event, folderPath: unknown) => {
  if (typeof folderPath !== 'string' || !folderPath.trim()) throw new Error('A folder path is required.');
  return { folderPath, tracks: await scanFolder(folderPath) };
});

ipcMain.handle('library:load-track-details', async (_event, filePath: unknown) => {
  if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('A track path is required.');
  return loadTrackDetails(filePath);
});

ipcMain.handle('app:get-state', () => loadAppState());
ipcMain.handle('app:save-state', async (_event, state: unknown) => saveAppState(state));

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;
