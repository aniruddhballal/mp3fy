import { existsSync } from 'node:fs';
import { useSoftwareRendering } from './graphicsPolicy';
import { thumbnail } from './library/thumbnail';
import { app, BrowserWindow, dialog, globalShortcut, ipcMain, protocol } from 'electron';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadTrackDetails, loadTrackArtwork } from './library/metadata';
import { scanFolder, scanSubfolders } from './library/scanFolder';
import { fetchLyrics } from './lyrics/lyrics';
import { loadFolderArtwork } from './library/folderArtwork';
import { serveMedia } from './library/mediaServer';
import { flushAppState, loadAppState, saveAppState } from './storage/appState';

if (useSoftwareRendering(process.platform, existsSync('/proc/driver/nvidia/version'))) app.disableHardwareAcceleration();
const ownsProfile = app.requestSingleInstanceLock();
if (!ownsProfile) app.quit();

let mainWindow: BrowserWindow | null = null;
app.on('second-instance', () => {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
});
app.on('child-process-gone', (_event, details) => {
  if (details.reason !== 'clean-exit') console.error(`${details.type} process stopped: ${details.reason} (${details.exitCode})`);
});

protocol.registerSchemesAsPrivileged([{
  scheme: 'mp3fy-media',
  privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true },
}]);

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
  mainWindow = window;

  window.once('ready-to-show', () => window.show());

  let allowClose = false;
  let closing = false;
  window.on('close', event => {
    if (allowClose) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    void flushAppState().then(() => {
      allowClose = true;
      window.close();
    }).catch(error => {
      closing = false;
      dialog.showErrorBox('Could not save mp3fy data', String(error));
    });
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    void window.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    void window.loadFile(path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`));
  }

  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null;
  });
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

ipcMain.handle('library:choose-parent-folder', async () => {
  const result = await dialog.showOpenDialog({ properties: ['openDirectory'], title: 'Choose a parent folder to add its music subfolders' });
  if (result.canceled || !result.filePaths[0]) return null;
  return scanSubfolders(result.filePaths[0]);
});

ipcMain.handle('library:scan-folder', async (_event, folderPath: unknown) => {
  if (typeof folderPath !== 'string' || !folderPath.trim()) throw new Error('A folder path is required.');
  return { folderPath, tracks: await scanFolder(folderPath) };
});

ipcMain.handle('library:load-track-details', async (_event, filePath: unknown) => {
  if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('A track path is required.');
  return loadTrackDetails(filePath);
});

ipcMain.handle('library:load-track-artwork', async (_event, filePath: unknown) => {
  if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('A track path is required.');
  return loadTrackArtwork(filePath, thumbnail);
});

ipcMain.handle('library:load-folder-artwork', async (_event, folderPath: unknown) => {
  if (typeof folderPath !== 'string' || !folderPath.trim()) throw new Error('A folder path is required.');
  return loadFolderArtwork(folderPath, thumbnail);
});

ipcMain.handle('library:choose-image', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Choose playlist artwork',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  const filePath = result.filePaths[0];
  const extension = path.extname(filePath).slice(1).toLocaleLowerCase();
  const mime = extension === 'jpg' || extension === 'jpeg' ? 'image/jpeg' : `image/${extension}`;
  return `data:${mime};base64,${(await readFile(filePath)).toString('base64')}`;
});

ipcMain.handle('app:get-state', () => loadAppState());
ipcMain.handle('app:save-state-patch', async (_event, state: unknown) => saveAppState(state));
ipcMain.handle('app:save-state', async (_event, state: unknown) => saveAppState(state));

ipcMain.handle('wrapped:export', async (_event, contents: unknown) => {
  if (typeof contents !== 'string') throw new Error('Wrapped backup contents are invalid.');
  const result = await dialog.showSaveDialog({
    title: 'Export mp3fy Wrapped backup',
    defaultPath: path.join(app.getPath('documents'), 'mp3fy-wrapped.json'),
    filters: [{ name: 'JSON backup', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePath) return null;
  await writeFile(result.filePath, contents, 'utf8');
  return result.filePath;
});

ipcMain.handle('wrapped:import', async () => {
  const result = await dialog.showOpenDialog({
    title: 'Import mp3fy Wrapped backup',
    properties: ['openFile'],
    filters: [{ name: 'JSON backup', extensions: ['json'] }],
  });
  if (result.canceled || !result.filePaths[0]) return null;
  return { filePath: result.filePaths[0], contents: await readFile(result.filePaths[0], 'utf8') };
});

ipcMain.handle('lyrics:fetch', async (_event, query: unknown) => {
  if (!query || typeof query !== 'object') throw new Error('Lyrics query is invalid.');
  const candidate = query as Partial<{ title: string; artist: string; album: string; duration: number }>;
  if (typeof candidate.title !== 'string' || typeof candidate.artist !== 'string') throw new Error('Lyrics query is invalid.');
  return fetchLyrics({ title: candidate.title, artist: candidate.artist, album: candidate.album, duration: candidate.duration });
});

app.whenReady().then(() => {
  if (!ownsProfile) return;
  protocol.handle('mp3fy-media', async (request) => {
    return serveMedia(request);
  });
  createWindow();
  globalShortcut.register('MediaPlayPause', () => mainWindow?.webContents.send('playback:shortcut', 'toggle'));
  globalShortcut.register('MediaNextTrack', () => mainWindow?.webContents.send('playback:shortcut', 'next'));
  globalShortcut.register('MediaPreviousTrack', () => mainWindow?.webContents.send('playback:shortcut', 'previous'));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => globalShortcut.unregisterAll());

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;
