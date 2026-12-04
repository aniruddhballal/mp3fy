import {
  aggregate,
  combine,
  difference,
  maximum,
  validateCounters,
  validateServerUrl,
  type Counters,
  type JoinMode,
  type LocalSyncState,
  type RemoteState,
} from './protocol';
export type SyncConnection = { url: string; key: string };
export class SyncClient {
  private url: string;
  private cached?: RemoteState;
  private etag?: string;
  private receivedEtag?: string;
  constructor(
    private connection: SyncConnection,
    private request: typeof fetch = fetch,
  ) {
    this.url = validateServerUrl(connection.url);
  }
  private async call(path: string, body?: unknown): Promise<any> {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 20000);
    try {
      const response = await this.request(this.url + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Authorization: `Bearer ${this.connection.key}`,
          'Content-Type': 'application/json',
          ...(body === undefined && this.cached && this.etag ? { 'If-None-Match': this.etag } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: abort.signal,
      });
      if (response.status === 304 && this.cached) return this.cached;
      if (!response.ok)
        throw new Error(
          response.status === 401
            ? 'Sync key was rejected.'
            : `Sync server returned ${response.status}. Your local history is safe.`,
        );
      if (body === undefined) this.receivedEtag = response.headers.get('ETag') ?? undefined;
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }
  async read(): Promise<RemoteState> {
    const value = await this.call('/v1/state');
    if (
      value.version !== 1 ||
      typeof value.ready !== 'boolean' ||
      !value.devices ||
      typeof value.devices !== 'object'
    )
      throw new Error('Unsupported sync protocol.');
    validateCounters(value.baseline);
    validateCounters(value.androidAnchor);
    for (const doc of Object.values(value.devices)) validateCounters(doc);
    if (value.delta) {
      if (!this.cached || value.seedOwner !== this.cached.seedOwner)
        throw new Error('Invalid incremental sync response.');
      const devices = { ...this.cached.devices };
      for (const [id, counters] of Object.entries(value.devices) as [string, Counters][])
        devices[id] = { ...devices[id], ...counters };
      this.cached = {
        ...value,
        baseline: { ...this.cached.baseline, ...value.baseline },
        androidAnchor: { ...this.cached.androidAnchor, ...value.androidAnchor },
        devices,
      };
    } else this.cached = value;
    delete (this.cached as RemoteState & { delta?: boolean }).delta;
    this.etag = this.receivedEtag;
    return this.cached!;
  }
  async seed(deviceId: string, baseline: Counters, androidAnchor: Counters) {
    const rows = [
      ...Object.entries(baseline).map(([key, value]) => ({ scope: 'baseline', key, value })),
      ...Object.entries(androidAnchor).map(([key, value]) => ({
        scope: 'android-anchor',
        key,
        value,
      })),
    ];
    await this.call('/v1/seed', { deviceId, count: rows.length });
    for (let offset = 0; offset < rows.length; offset += 200)
      await this.call('/v1/seed/chunk', { deviceId, rows: rows.slice(offset, offset + 200) });
    await this.call('/v1/seed/complete', { deviceId });
  }
  async upload(deviceId: string, own: Counters, remote: Counters = {}) {
    const changed = Object.fromEntries(
      Object.entries(own).filter(
        ([key, c]) =>
          c.seconds > (remote[key]?.seconds ?? 0) || c.plays > (remote[key]?.plays ?? 0),
      ),
    );
    const rows = Object.entries(changed).map(([key, value]) => ({ key, value }));
    for (let offset = 0; offset < rows.length; offset += 200)
      await this.call('/v1/counters', { deviceId, rows: rows.slice(offset, offset + 200) });
  }
  async sync(
    local: LocalSyncState,
    current: Counters,
    mode: JoinMode,
    seed: boolean,
    androidAnchor: Counters = {},
  ) {
    let remote = await this.read();
    let own = local.own;
    if (!remote.ready) {
      if (!seed)
        throw new Error(
          'Shared history has not been initialized. Create it from your Ubuntu history first.',
        );
      const baseline = local.pendingSeed?.baseline ?? current;
      await this.seed(local.deviceId, baseline, local.pendingSeed?.androidAnchor ?? androidAnchor);
      remote = await this.read();
      own = difference(current, baseline);
    } else if (remote.seedOwner === local.deviceId && local.pendingSeed)
      own = maximum(own, difference(current, local.pendingSeed.baseline));
    else if (local.linked)
      own = maximum(
        combine(own, difference(current, local.materialized)),
        remote.devices[local.deviceId] ?? {},
      );
    else if (mode === 'independent') own = combine(own, current);
    else if (mode === 'android') {
      if (!Object.keys(remote.androidAnchor).length)
        throw new Error(
          'No previous Android snapshot exists in the shared baseline. Choose how this existing history should be linked.',
        );
      own = combine(own, difference(current, remote.androidAnchor));
    } else if (mode !== 'shared') throw new Error('Choose how to link existing history.');
    await this.upload(local.deviceId, own, remote.devices[local.deviceId]);
    remote = await this.read();
    own = maximum(own, remote.devices[local.deviceId] ?? {});
    return {
      counters: aggregate(remote, local.deviceId, own),
      remote,
      local: {
        ...local,
        version: 1 as const,
        own,
        linked: true,
        pendingSeed: undefined,
        lastSyncedAt: new Date().toISOString(),
      },
    };
  }
}
