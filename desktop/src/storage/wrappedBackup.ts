import { mkdir, readFile, rename, open, stat, copyFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { exportWrappedBackup, parseWrappedBackup } from '../wrapped/backup';
import type { DesktopWrappedState } from '../wrapped/wrappedState';

export type BackupStatus = { folder: string | null; lastSavedAt: string | null; error: string | null };
export const BACKUP_FILENAME = 'mp3fy-wrapped.json';

export async function atomicWrite(filename: string, contents: string) {
  const temporary = `${filename}.${randomUUID()}.tmp`;
  try {
    const handle = await open(temporary, 'wx');
    try { await handle.writeFile(contents, 'utf8'); await handle.sync(); } finally { await handle.close(); }
    if (await readFile(temporary, 'utf8') !== contents) throw new Error('Backup verification failed.');
    await rename(temporary, filename);
  } finally { await unlink(temporary).catch(() => undefined); }
}

export class WrappedBackupService {
  private status: BackupStatus = { folder: null, lastSavedAt: null, error: null };
  private initialized?: Promise<void>;
  private timer?: ReturnType<typeof setTimeout>;
  private dirty = false;
  private revision = 0;
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private settingsFile: string, private snapshot: () => Promise<DesktopWrappedState>, private restoreIfEmpty: (contents: string) => Promise<void>, private notify: (status: BackupStatus) => void = () => {}, private intervalMs = 60000) {}

  async getStatus(): Promise<BackupStatus> {
    this.initialized ??= (async () => {
      try {
        const value = JSON.parse(await readFile(this.settingsFile, 'utf8'));
        if (typeof value.folder === 'string' && path.isAbsolute(value.folder)) this.status = { folder: value.folder, lastSavedAt: typeof value.lastSavedAt === 'string' ? value.lastSavedAt : null, error: null };
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') this.status.error = 'Could not read backup settings. Please select your backup folder again.';
      }
    })();
    await this.initialized;
    return { ...this.status };
  }
  private serialize<T>(task: () => Promise<T>): Promise<T> {
    const operation = this.queue.then(task);
    this.queue = operation.catch(() => undefined);
    return operation;
  }
  private async remember() {
    await mkdir(path.dirname(this.settingsFile), { recursive: true });
    await atomicWrite(this.settingsFile, JSON.stringify({ folder: this.status.folder, lastSavedAt: this.status.lastSavedAt }));
  }
  private async write() {
    const folder = this.status.folder;
    if (!folder) throw new Error('Choose a Wrapped backup folder first.');
    const revision = this.revision;
    try {
      if (!(await stat(folder)).isDirectory()) throw new Error('Backup location is not a folder.');
      const snapshot = await this.snapshot();
      const contents = exportWrappedBackup(snapshot);
      parseWrappedBackup(contents);
      const destination = path.join(folder, BACKUP_FILENAME);
      await atomicWrite(destination, contents);
      this.status = { folder, lastSavedAt: new Date().toISOString(), error: null };
      await this.remember();
      if (this.revision === revision) this.dirty = false;
      this.notify({ ...this.status });
      return destination;
    } catch (error) {
      this.status.error = `Backup could not be saved to ${folder}: ${error instanceof Error ? error.message : String(error)}`;
      this.notify({ ...this.status });
      throw error;
    }
  }
  async configure(folder: string) {
    await this.getStatus();
    if (!path.isAbsolute(folder)) throw new Error('Choose an absolute backup folder path.');
    return this.serialize(async () => {
      if (!(await stat(folder)).isDirectory()) throw new Error('Choose a backup folder.');
      if (folder !== this.status.folder) {
        const filename = path.join(folder, BACKUP_FILENAME);
        let previous: string | undefined;
        try { previous = await readFile(filename, 'utf8'); } catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
        if (previous !== undefined) {
          parseWrappedBackup(previous); // Never overwrite an unrecognized file.
          await copyFile(filename, `${filename}.${randomUUID()}.previous.json`);
          await this.restoreIfEmpty(previous);
        }
      }
      const oldStatus = { ...this.status };
      this.status.folder = folder;
      try { await this.write(); } catch (error) { this.status = { ...oldStatus, error: String(error) }; this.notify({ ...this.status }); throw error; }
      return { ...this.status };
    });
  }
  schedule() {
    this.dirty = true;
    this.revision++;
    if (this.timer) return;
    this.timer = setTimeout(() => { this.timer = undefined; void this.flush().catch(() => undefined); }, this.intervalMs);
    this.timer.unref?.();
  }
  async save() {
    await this.getStatus();
    if (this.timer) { clearTimeout(this.timer); this.timer = undefined; }
    return this.serialize(() => this.write());
  }
  async flush() {
    await this.getStatus();
    if (this.timer) { clearTimeout(this.timer); this.timer = undefined; }
    if (!this.status.folder || !this.dirty) return;
    return this.serialize(() => this.dirty ? this.write() : Promise.resolve(undefined));
  }
}
