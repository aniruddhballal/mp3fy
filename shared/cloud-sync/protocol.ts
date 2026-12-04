export const PROTOCOL_VERSION = 1;
export type Counter = {
  seconds: number;
  plays: number;
  meta: {
    kind: 'track' | 'day' | 'album' | 'collection';
    period: string;
    id: string;
    name: string;
    artist?: string;
    fileName?: string;
    collectionKind?: 'folder' | 'playlist';
  };
};
export type Counters = Record<string, Counter>;
export type RemoteState = {
  version: 1;
  ready: boolean;
  seedOwner?: string;
  baseline: Counters;
  androidAnchor: Counters;
  devices: Record<string, Counters>;
};
export type LocalSyncState = {
  version: 1;
  deviceId: string;
  own: Counters;
  materialized: Counters;
  linked: boolean;
  serverUrl?: string;
  pendingSeed?: { baseline: Counters; androidAnchor: Counters };
  lastSyncedAt?: string;
};
export type JoinMode = 'shared' | 'independent' | 'android';
export const counterKey = (meta: Counter['meta']) =>
  JSON.stringify([meta.kind, meta.period, meta.id]);
export const songId = (fileName: string) => `file:${fileName.normalize('NFC').toLowerCase()}`;
export function validateCounters(value: unknown, maximum = 50000): asserts value is Counters {
  if (
    !value ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    Object.keys(value).length > maximum
  )
    throw new Error('Invalid sync counters.');
  for (const [key, raw] of Object.entries(value)) {
    const c = raw as Counter;
    if (
      !c ||
      !Number.isFinite(c.seconds) ||
      c.seconds < 0 ||
      c.seconds > 1e12 ||
      !Number.isSafeInteger(c.plays) ||
      c.plays < 0 ||
      c.plays > 1e12 ||
      !c.meta ||
      !['track', 'day', 'album', 'collection'].includes(c.meta.kind) ||
      typeof c.meta.id !== 'string' ||
      c.meta.id.length > 2048 ||
      typeof c.meta.name !== 'string' ||
      c.meta.name.length > 2048 ||
      !/^(all|day:\d{4}-\d{2}-\d{2}|week:\d{4}-\d{2}-\d{2}|month:\d{4}-\d{2}|year:\d{4})$/.test(
        c.meta.period,
      ) ||
      counterKey(c.meta) !== key
    )
      throw new Error('Invalid sync counter.');
    for (const field of ['artist', 'fileName'] as const)
      if (
        c.meta[field] !== undefined &&
        (typeof c.meta[field] !== 'string' || c.meta[field]!.length > 2048)
      )
        throw new Error('Invalid sync metadata.');
    if (
      c.meta.collectionKind !== undefined &&
      !['folder', 'playlist'].includes(c.meta.collectionKind)
    )
      throw new Error('Invalid collection kind.');
  }
}
export function combine(...documents: Counters[]): Counters {
  const result: Counters = {};
  for (const doc of documents)
    for (const [key, c] of Object.entries(doc)) {
      const previous = result[key];
      result[key] = {
        meta: previous?.meta ?? c.meta,
        seconds: (previous?.seconds ?? 0) + c.seconds,
        plays: (previous?.plays ?? 0) + c.plays,
      };
    }
  return result;
}
export function difference(current: Counters, previous: Counters): Counters {
  const result: Counters = {};
  for (const [key, c] of Object.entries(current)) {
    const seconds = Math.max(0, c.seconds - (previous[key]?.seconds ?? 0)),
      plays = Math.max(0, c.plays - (previous[key]?.plays ?? 0));
    if (seconds > 0.000001 || plays) result[key] = { meta: c.meta, seconds, plays };
  }
  return result;
}
export function maximum(a: Counters, b: Counters): Counters {
  return combine(a, difference(b, a));
}
export function aggregate(remote: RemoteState, ownId?: string, own?: Counters) {
  return combine(
    remote.baseline,
    ...Object.entries(remote.devices)
      .filter(([id]) => id !== ownId)
      .map(([, doc]) => doc),
    own ?? remote.devices[ownId ?? ''] ?? {},
  );
}
export function validateServerUrl(value: string) {
  const url = new URL(value);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    (url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))
  )
    throw new Error('Use an HTTPS sync server URL.');
  return url.origin + url.pathname.replace(/\/$/, '');
}

export function validateLocalSyncState(value: unknown): asserts value is LocalSyncState {
  const state = value as LocalSyncState;
  if (
    !state ||
    state.version !== 1 ||
    !/^[a-zA-Z0-9-]{16,80}$/.test(state.deviceId) ||
    typeof state.linked !== 'boolean'
  )
    throw new Error('Unsupported cloud sync state.');
  validateCounters(state.own);
  validateCounters(state.materialized);
  if (state.pendingSeed) {
    validateCounters(state.pendingSeed.baseline);
    validateCounters(state.pendingSeed.androidAnchor);
  }
  if (state.serverUrl !== undefined) validateServerUrl(state.serverUrl);
}
