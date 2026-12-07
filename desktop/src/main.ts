import { createGnomeIdleGuard } from './gnomeIdleGuard';
import { DesktopCloudSync } from './cloud/service';
import { WrappedBackupService } from './storage/wrappedBackup';
import { importWrappedHistory } from './wrapped/importHistory';
import { existsSync } from 'node:fs';
import { useSoftwareRendering } from './graphicsPolicy';
import { thumbnail } from './library/thumbnail';
import { app, safeStorage, BrowserWindow, dialog, globalShortcut, ipcMain, protocol } from 'electron';
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { loadTrackDetails, loadTrackArtwork } from './library/metadata';
import { scanFolder, scanSubfolders } from './library/scanFolder';
import { fetchLyrics } from './lyrics/lyrics';
import { loadFolderArtwork } from './library/folderArtwork';
import { serveMedia } from './library/mediaServer';
import { flushAppState, loadAppState, saveAppState, onWrappedHistoryChanged, commitCloudSync, persistCloudState, recordDesktopListening, applyWrappedImport } from './storage/appState';
import { platformDefaults } from './platformDefaults';
import { handleWindowsInstallerEvent } from './windowsInstaller';

const installerEvent = handleWindowsInstallerEvent(process.platform, process.argv, process.execPath, () => app.quit(), undefined, app.isPackaged ? path.join(process.resourcesPath, 'icon.ico') : undefined);
if (useSoftwareRendering(process.platform, existsSync('/proc/driver/nvidia/version'))) app.disableHardwareAcceleration();
const ownsProfile = !installerEvent && app.requestSingleInstanceLock();
if (!ownsProfile && !installerEvent) app.quit();
const defaults = platformDefaults(process.platform, process.env.MP3FY_DISABLE_WINDOWS_DEFAULTS === '1');

let mainWindow: BrowserWindow | null = null;
let allowQuit = false;
let quitting = false;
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

let backupService: WrappedBackupService;
function backups() {
  return backupService ??= new WrappedBackupService(path.join(app.getPath('userData'), 'mp3fy-backup-settings.json'), async () => (await loadAppState()).wrapped, async contents => {
    const state = await loadAppState();
    if (Object.keys(state.wrapped.trackTotals).length || Object.keys(state.wrapped.dailySeconds).length) return;
    const imported = importWrappedHistory(state.wrapped, contents, state.cachedTracks, state.selectedFolderPaths);
    await saveAppState({ wrapped: imported.state });
  }, status => mainWindow?.webContents.send('wrapped:backup-status', status));
}
async function requireBackupFolder() {
  if (!(await backups().getStatus()).folder) throw new Error('Choose a Wrapped backup folder before using your library.');
}

async function initializePlatformDefaults() {
  if (!defaults) return;
  try { await mkdir(defaults.musicFolder, { recursive: true }); }
  catch (error) { console.error(`Could not create the default Windows music folder ${defaults.musicFolder}:`, error); }
  try {
    await mkdir(defaults.wrappedFolder, { recursive: true });
    if (!(await backups().getStatus()).folder) await backups().configure(defaults.wrappedFolder);
  } catch (error) { console.error(`Could not configure the default Windows Wrapped folder ${defaults.wrappedFolder}:`, error); }
}

let cloudService: DesktopCloudSync;
function cloud() {
  return cloudService ??= new DesktopCloudSync(path.join(app.getPath('userData'), 'mp3fy-cloud-connection.json'), {
    available: () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text'),
    encrypt: key => safeStorage.encryptString(key).toString('base64'),
    decrypt: encrypted => safeStorage.decryptString(Buffer.from(encrypted, 'base64')),
  }, loadAppState, commitCloudSync, persistCloudState, () => backups().save(), wrapped => mainWindow?.webContents.send('wrapped:changed', wrapped));
}

const createWindow = () => {
  const window = new BrowserWindow({
    icon: app.isPackaged ? path.join(process.resourcesPath, 'icon.png') : path.join(app.getAppPath(), 'assets/icon.png'),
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
  // Chromium's Linux audio wake lock also suspends the X11 screensaver.
  // Follow GNOME's existing idle policy without touching playback or settings.
  const idleGuard = createGnomeIdleGuard(process.platform, process.env.XDG_CURRENT_DESKTOP ?? '', app.isPackaged ? path.join(process.resourcesPath, 'gnome-idle-guard.py') : path.join(app.getAppPath(), 'assets/gnome-idle-guard.py'));
  window.webContents.on('audio-state-changed', event => idleGuard.setAudible(event.audible));
  window.once('closed', () => idleGuard.stop());

  window.once('ready-to-show', () => window.show());

  let allowClose = false;
  let closing = false;
  window.on('close', event => {
    if (allowClose || allowQuit) return;
    event.preventDefault();
    if (closing) return;
    closing = true;
    void flushAppState().then(async () => {
      try { await backups().flush(); }
      catch (error) {
        const { response } = await dialog.showMessageBox(window, { type: 'warning', message: 'Your external backup could not be updated.', detail: 'Your listening history is saved on this computer. Keep mp3fy open to choose another backup folder, or close without updating the external file.', buttons: ['Keep open', 'Close anyway'], defaultId: 0, cancelId: 0 });
        if (response === 0) { closing = false; return; }
      }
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
  await requireBackupFolder();
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory'],
    title: 'Choose a music folder',
  });
  if (result.canceled || !result.filePaths[0]) return null;

  const folderPath = result.filePaths[0];
  return { folderPath, tracks: await scanFolder(folderPath) };
});

ipcMain.handle('library:choose-parent-folder', async () => {
  await requireBackupFolder();
  const result = await dialog.showOpenDialog({ properties: ['openDirectory'], title: 'Choose a parent folder to add its music subfolders' });
  if (result.canceled || !result.filePaths[0]) return null;
  return scanSubfolders(result.filePaths[0]);
});

ipcMain.handle('library:scan-folder', async (_event, folderPath: unknown) => {
  await requireBackupFolder();
  if (typeof folderPath !== 'string' || !folderPath.trim()) throw new Error('A folder path is required.');
  return { folderPath, tracks: await scanFolder(folderPath) };
});

ipcMain.handle('library:load-track-details', async (_event, filePath: unknown) => {
  await requireBackupFolder();
  if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('A track path is required.');
  return loadTrackDetails(filePath);
});

ipcMain.handle('library:load-track-artwork', async (_event, filePath: unknown) => {
  await requireBackupFolder();
  if (typeof filePath !== 'string' || !filePath.trim()) throw new Error('A track path is required.');
  return loadTrackArtwork(filePath, thumbnail);
});

ipcMain.handle('library:load-folder-artwork', async (_event, folderPath: unknown) => {
  await requireBackupFolder();
  if (typeof folderPath !== 'string' || !folderPath.trim()) throw new Error('A folder path is required.');
  return loadFolderArtwork(folderPath, thumbnail);
});

ipcMain.handle('library:choose-image', async () => {
  await requireBackupFolder();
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

ipcMain.handle('app:get-state', async () => { const { cloudSync: _private, ...state } = await loadAppState(); return state; });
ipcMain.handle('wrapped:listen', async (_event, value) => { await requireBackupFolder(); return recordDesktopListening(value); });
ipcMain.handle('wrapped:apply-import', async (_event, contents) => { await requireBackupFolder(); if (typeof contents !== 'string') throw new Error('Invalid Wrapped import.'); return applyWrappedImport(contents); });
ipcMain.handle('cloud:status', () => cloud().status());
ipcMain.handle('cloud:configure', async (_event, value) => { await requireBackupFolder(); return cloud().configure(value.url, value.key, value.deviceName); });
ipcMain.handle('cloud:sync', async (_event, value) => { await requireBackupFolder(); if (!['shared','independent','android'].includes(value.mode)) throw new Error('Invalid linking mode'); return cloud().sync(value.mode, !!value.seed); });
ipcMain.handle('cloud:disconnect', () => cloud().disconnect());
ipcMain.handle('app:save-state-patch', async (_event, state: unknown) => { await requireBackupFolder(); await saveAppState(state); });
ipcMain.handle('app:save-state', async (_event, state: unknown) => { await requireBackupFolder(); await saveAppState(state); });

ipcMain.handle('wrapped:backup-status', () => backups().getStatus());
ipcMain.handle('wrapped:choose-backup-folder', async () => {
  const result = await dialog.showOpenDialog({ title: 'Choose your permanent Wrapped backup folder', properties: ['openDirectory', 'createDirectory'] });
  if (result.canceled || !result.filePaths[0]) return null;
  await flushAppState();
  return backups().configure(result.filePaths[0]);
});
ipcMain.handle('wrapped:export', async () => {
  await requireBackupFolder();
  await flushAppState();
  return backups().save();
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

app.whenReady().then(async () => {
  if (!ownsProfile) return;
  await initializePlatformDefaults();
  onWrappedHistoryChanged(() => backups().schedule());
  protocol.handle('mp3fy-media', async (request) => {
    return serveMedia(request);
  });
  createWindow();
  const cloudTimer = setInterval(() => { void cloud().automatic().catch(() => undefined); }, 60000);
  cloudTimer.unref();
  void cloud().automatic().catch(() => undefined);
  globalShortcut.register('MediaPlayPause', () => mainWindow?.webContents.send('playback:shortcut', 'toggle'));
  globalShortcut.register('MediaNextTrack', () => mainWindow?.webContents.send('playback:shortcut', 'next'));
  globalShortcut.register('MediaPreviousTrack', () => mainWindow?.webContents.send('playback:shortcut', 'previous'));

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', event => {
  if (!ownsProfile || allowQuit) return;
  event.preventDefault();
  if (quitting) return;
  quitting = true;
  void flushAppState().then(() => backups().flush()).then(() => {
    allowQuit = true;
    app.quit();
  }).catch(async error => {
    quitting = false;
    const { response } = await dialog.showMessageBox({ type: 'warning', message: 'The final backup could not be saved.', detail: String(error), buttons: ['Keep open', 'Quit anyway'], defaultId: 0, cancelId: 0 });
    if (response === 1) { allowQuit = true; app.quit(); }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('will-quit', () => globalShortcut.unregisterAll());

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;
