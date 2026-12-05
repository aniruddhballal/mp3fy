import path from 'node:path';
import { spawn } from 'node:child_process';
import { copyFileSync } from 'node:fs';

// Squirrel invokes the executable during installation, updates and removal.
// Handle these before taking the profile lock or starting storage/UI services.
export function handleWindowsInstallerEvent(
  platform: string,
  args: string[],
  executable: string,
  quit: () => void,
  spawnUpdate: typeof spawn = spawn,
  iconPath?: string,
): boolean {
  if (platform !== 'win32') return false;
  const event = args[1];
  if (event === '--squirrel-obsolete') { quit(); return true; }
  const action = event === '--squirrel-install' || event === '--squirrel-updated'
    ? '--createShortcut'
    : event === '--squirrel-uninstall' ? '--removeShortcut' : null;
  if (!action) return false;

  const update = path.win32.resolve(path.win32.dirname(executable), '..', 'Update.exe');
  if (action === '--createShortcut' && iconPath) {
    try { copyFileSync(iconPath, path.win32.join(path.win32.dirname(update), 'app.ico')); }
    catch (error) { console.error('Windows installation icon update failed:', error); }
  }
  const child = spawnUpdate(update, [action, path.win32.basename(executable)], { windowsHide: true });
  child.once('error', error => console.error('Windows shortcut update failed:', error));
  // Wait for the shortcut command rather than an arbitrary timer. close follows
  // both successful exit and a spawn error, allowing Squirrel to continue.
  child.once('close', () => quit());
  return true;
}
