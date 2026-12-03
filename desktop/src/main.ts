import { app, BrowserWindow, dialog, globalShortcut, ipcMain, protocol } from 'electron';
import { createReadStream } from 'node:fs';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import path from 'node:path';
import { loadTrackDetails } from './library/metadata';
import { scanFolder } from './library/scanFolder';
import { fetchLyrics } from './lyrics/lyrics';
import { parseByteRange } from './library/mediaRange';
import { loadFolderArtwork } from './library/folderArtwork';
import { loadAppState, saveAppState } from './storage/appState';

let mainWindow: BrowserWindow | null = null;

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

ipcMain.handle('library:scan-folder', async (_event, folderPath: unknown) => {
  if (typeof folderPath !== 'string' || !folderPath.trim()) throw new Error('A folder path is required.');
  return { folderPath, tracks: await scanFolder(folderPath) };
});

ipcMain.handle('library:load-track-details', async (_event, filePath: unknown) => {
  if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('A track path is required.');
  return loadTrackDetails(filePath);
});

ipcMain.handle('library:load-folder-artwork', async (_event, folderPath: unknown) => {
  if (typeof folderPath !== 'string' || !folderPath.trim()) throw new Error('A folder path is required.');
  return loadFolderArtwork(folderPath);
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
  protocol.handle('mp3fy-media', async (request) => {
    const filePath = new URL(request.url).searchParams.get('path');
    if (!filePath) return new Response('Missing media path.', { status: 400 });
    try {
      const size = (await stat(filePath)).size;
      const requestedRange = parseByteRange(request.headers.get('range'), size);
      if (requestedRange === 'invalid') return new Response('Requested range is not satisfiable.', { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
      const range = requestedRange ?? { start: 0, end: size - 1 };
      const stream = createReadStream(filePath, { start: range.start, end: range.end });
      return new Response(Readable.toWeb(stream) as unknown as BodyInit, {
        status: requestedRange ? 206 : 200,
        headers: {
          'Accept-Ranges': 'bytes',
          'Content-Length': String(range.end - range.start + 1),
          'Content-Range': requestedRange ? `bytes ${range.start}-${range.end}/${size}` : '',
          'Content-Type': 'audio/mpeg',
        },
      });
    } catch {
      return new Response('Media file could not be opened.', { status: 404 });
    }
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
