import { readFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { SyncClient, type SyncConnection } from '../../../shared/cloud-sync/client';
import {
  aggregate,
  combine,
  difference,
  validateServerUrl,
  type JoinMode,
  type LocalSyncState,
} from '../../../shared/cloud-sync/protocol';
import { desktopCounters, countersToDesktop, androidBaseline } from './codec';
import type { DesktopAppState } from '../library/types';
import type { DesktopWrappedState } from '../wrapped/wrappedState';
import { atomicWrite } from '../storage/wrappedBackup';
export type CloudStatus = {
  configured: boolean;
  url: string;
  deviceName: string;
  linked: boolean;
  busy: boolean;
  lastSyncedAt: string | null;
  error: string | null;
};
type Vault = {
  available: () => boolean;
  encrypt: (key: string) => string;
  decrypt: (encrypted: string) => string;
};
export class DesktopCloudSync {
  private connection?: SyncConnection;
  private loaded = false;
  private name = '';
  private busy?: Promise<CloudStatus>;
  private error: string | null = null;
  private client?: SyncClient;
  constructor(
    private filename: string,
    private vault: Vault,
    private read: () => Promise<DesktopAppState>,
    private save: (
      update: (current: DesktopAppState) => {
        wrapped: DesktopWrappedState;
        cloudSync: LocalSyncState;
      },
    ) => Promise<void>,
    private checkpoint: (state: LocalSyncState) => Promise<void>,
    private backup: () => Promise<unknown>,
    private announce: (wrapped: DesktopWrappedState) => void,
    private request: typeof fetch = fetch,
  ) {}
  private async load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const c = JSON.parse(await readFile(this.filename, 'utf8'));
      if (!this.vault.available()) throw new Error('Unlock your system keyring to use sync.');
      this.connection = { url: validateServerUrl(c.url), key: this.vault.decrypt(c.encryptedKey) };
      this.name = c.deviceName;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT')
        this.error = error instanceof Error ? error.message : String(error);
    }
  }
  async status(): Promise<CloudStatus> {
    await this.load();
    const state = await this.read();
    return {
      configured: !!this.connection,
      url: this.connection?.url ?? '',
      deviceName: this.name,
      linked: !!this.connection && !!state.cloudSync?.linked,
      busy: !!this.busy,
      lastSyncedAt: state.cloudSync?.lastSyncedAt ?? null,
      error: this.error,
    };
  }
  async configure(url: string, key: string, deviceName: string) {
    await this.load();
    if (this.busy) throw new Error('Wait for the current sync to finish.');
    if (!this.vault.available())
      throw new Error('A working system keyring is required to store your sync key securely.');
    url = validateServerUrl(url);
    if (!/^[\x21-\x7e]{32,256}$/.test(key))
      throw new Error('Use the private sync key generated during server setup.');
    if (!deviceName.trim()) throw new Error('Give this device a name.');
    const current = await this.read();
    if (this.connection && this.connection.url !== url)
      throw new Error('Disconnect before changing sync servers.');
    const sameServer = current.cloudSync?.serverUrl === url || this.connection?.url === url;
    const local: LocalSyncState =
      sameServer && current.cloudSync
        ? { ...current.cloudSync, serverUrl: url }
        : {
            version: 1,
            deviceId: randomUUID(),
            own: {},
            materialized: {},
            linked: false,
            serverUrl: url,
          };
    await this.checkpoint(local);
    await mkdir(path.dirname(this.filename), { recursive: true });
    await atomicWrite(
      this.filename,
      JSON.stringify({
        url,
        deviceName: deviceName.trim().slice(0, 80),
        encryptedKey: this.vault.encrypt(key),
      }),
    );
    this.connection = { url, key };
    this.client = undefined;
    this.name = deviceName.trim();
    this.error = null;
    return this.status();
  }
  async automatic() {
    const status = await this.status();
    if (status.configured && status.linked && !this.busy) return this.sync();
    return status;
  }
  async disconnect() {
    if (this.busy) throw new Error('Wait for sync to finish.');
    const { unlink } = await import('node:fs/promises');
    await unlink(this.filename).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    this.connection = undefined;
    this.client = undefined;
    this.error = null;
    return this.status();
  }
  async sync(mode: JoinMode = 'shared', seed = false) {
    if (this.busy) return this.busy;
    this.busy = this.run(mode, seed);
    try {
      return await this.busy;
    } finally {
      this.busy = undefined;
    }
  }
  private async run(mode: JoinMode, seed: boolean) {
    try {
      await this.load();
      if (!this.connection) throw new Error('Set up cloud sync first.');
      await this.backup();
      const captured = await this.read();
      const current = desktopCounters(captured.wrapped, captured.cachedTracks);
      let local = captured.cloudSync;
      if (!local) throw new Error('Sync device identity is missing.');
      if (seed && !local.linked && !local.pendingSeed) {
        local = {
          ...local,
          pendingSeed: { baseline: current, androidAnchor: androidBaseline(captured) },
        };
        await this.checkpoint(local);
      }
      const result = await (this.client ??= new SyncClient(this.connection, this.request)).sync(
        local,
        current,
        mode,
        seed,
      );
      let announced: DesktopWrappedState | undefined;
      await this.save((latest) => {
        const own = combine(
          result.local.own,
          difference(desktopCounters(latest.wrapped, latest.cachedTracks), current),
        );
        const combined = aggregate(result.remote, local!.deviceId, own);
        const wrapped = countersToDesktop(combined, latest);
        announced = wrapped;
        return {
          wrapped,
          cloudSync: {
            ...result.local,
            own,
            materialized: desktopCounters(wrapped, latest.cachedTracks),
          },
        };
      });
      if (announced) this.announce(announced);
      this.error = null;
      return { ...(await this.status()), busy: false };
    } catch (error) {
      this.error = error instanceof Error ? error.message : String(error);
      throw error;
    }
  }
}
