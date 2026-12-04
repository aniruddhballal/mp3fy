import * as SecureStore from 'expo-secure-store';
import * as Crypto from 'expo-crypto';
import { SyncClient, type SyncConnection } from '../../../shared/cloud-sync/client';
import { androidCounters, countersToAndroid } from '../../../shared/cloud-sync/android';
import {
  aggregate,
  combine,
  difference,
  validateServerUrl,
  type JoinMode,
  type LocalSyncState,
} from '../../../shared/cloud-sync/protocol';
import {
  checkpointCloudSyncState,
  commitCloudMerge,
  exportWrappedBackup,
  readCloudSyncState,
} from '../wrapped/wrappedStore';
import { noteWrappedHistoryChanged, saveAndVerifyWrappedBackup } from '../wrapped/wrappedBackup';

const CONNECTION_KEY = 'mp3fy.cloud.connection.v1';
type Connection = SyncConnection & { deviceName: string };
export type CloudStatus = {
  configured: boolean;
  url: string;
  deviceName: string;
  linked: boolean;
  busy: boolean;
  lastSyncedAt: string | null;
  error: string | null;
};
let connection: Connection | undefined;
let loaded = false;
let client: SyncClient | undefined;
let busy: Promise<CloudStatus> | undefined;
let error: string | null = null;
const listeners = new Set<() => void>();
const filenameHashes = new Map<string, Promise<string>>();
function hashFilename(name: string) {
  if (!filenameHashes.has(name))
    filenameHashes.set(name, Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, name));
  return filenameHashes.get(name)!;
}
export function onCloudHistoryChanged(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function loadConnection() {
  if (loaded) return;
  const stored = await SecureStore.getItemAsync(CONNECTION_KEY);
  if (stored) {
    const value = JSON.parse(stored) as Connection;
    validateServerUrl(value.url);
    if (typeof value.key !== 'string' || typeof value.deviceName !== 'string')
      throw new Error('Invalid saved sync connection.');
    connection = value;
  }
  loaded = true;
}
export async function cloudStatus(): Promise<CloudStatus> {
  await loadConnection();
  const local = await readCloudSyncState();
  return {
    configured: !!connection,
    url: connection?.url ?? '',
    deviceName: connection?.deviceName ?? '',
    linked: !!connection && !!local?.linked,
    busy: !!busy,
    lastSyncedAt: local?.lastSyncedAt ?? null,
    error,
  };
}
export async function configureCloud(url: string, key: string, deviceName: string) {
  await loadConnection();
  if (busy) throw new Error('Wait for sync to finish.');
  url = validateServerUrl(url);
  if (!/^[\x21-\x7e]{32,256}$/.test(key))
    throw new Error('Enter the private sync key generated during server setup.');
  if (!deviceName.trim()) throw new Error('Give this device a name.');
  if (connection && connection.url !== url)
    throw new Error('Disconnect before changing sync servers.');
  const current = await readCloudSyncState();
  const sameServer = current?.serverUrl === url || connection?.url === url;
  const local: LocalSyncState =
    sameServer && current
      ? { ...current, serverUrl: url }
      : {
          version: 1,
          deviceId: Crypto.randomUUID(),
          own: {},
          materialized: {},
          linked: false,
          serverUrl: url,
        };
  const next = { url, key, deviceName: deviceName.trim().slice(0, 80) };
  await checkpointCloudSyncState(local);
  await SecureStore.setItemAsync(CONNECTION_KEY, JSON.stringify(next));
  connection = next;
  client = undefined;
  error = null;
  return cloudStatus();
}
export async function disconnectCloud() {
  await loadConnection();
  if (busy) throw new Error('Wait for sync to finish.');
  await SecureStore.deleteItemAsync(CONNECTION_KEY);
  connection = undefined;
  client = undefined;
  error = null;
  return cloudStatus();
}
export async function syncCloud(
  mode: JoinMode = 'android',
  beforeSync: () => Promise<void> = async () => {},
) {
  if (busy) return busy;
  busy = (async () => {
    try {
      await loadConnection();
      if (!connection) throw new Error('Set up cloud sync first.');
      await beforeSync();
      // Verify an external copy before applying any remote history.
      await saveAndVerifyWrappedBackup();
      let local = await readCloudSyncState();
      if (!local) {
        local = {
          version: 1,
          deviceId: Crypto.randomUUID(),
          own: {},
          materialized: {},
          linked: false,
          serverUrl: connection.url,
        };
        await checkpointCloudSyncState(local);
      }
      const captured = androidCounters(await exportWrappedBackup());
      const result = await (client ??= new SyncClient(connection)).sync(
        local,
        captured,
        mode,
        false,
      );
      let changed = false;
      await commitCloudMerge(async (latest) => {
        const latestCounters = androidCounters(latest);
        const own = combine(result.local.own, difference(latestCounters, captured));
        const combined = aggregate(result.remote, local!.deviceId, own);
        // Android stores integer milliseconds. Compare the representation it
        // can persist, so fractional desktop seconds do not force a rewrite on
        // every sync. The precise source counters remain intact in the cloud.
        const candidate = await countersToAndroid(combined, hashFilename);
        const nativeCandidate = androidCounters(candidate);
        changed =
          Object.keys(difference(nativeCandidate, latestCounters)).length > 0 ||
          Object.keys(difference(latestCounters, nativeCandidate)).length > 0;
        const contents = changed ? candidate : undefined;
        return {
          contents,
          state: {
            ...result.local,
            own,
            materialized: contents === undefined ? latestCounters : androidCounters(contents),
          },
        };
      });
      if (changed) {
        noteWrappedHistoryChanged();
        for (const listener of listeners) listener();
      }
      error = null;
      return { ...(await cloudStatus()), busy: false };
    } catch (cause) {
      error = cause instanceof Error ? cause.message : String(cause);
      throw cause;
    }
  })();
  try {
    return await busy;
  } finally {
    busy = undefined;
  }
}
export async function automaticCloudSync(beforeSync: () => Promise<void>) {
  const status = await cloudStatus();
  if (status.configured && status.linked && !busy) return syncCloud('shared', beforeSync);
  return status;
}
