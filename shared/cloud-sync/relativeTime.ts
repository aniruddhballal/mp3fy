/** Presentation only: retain the exact timestamp in persisted sync state. */
export function lastSyncLabel(timestamp: string | null | undefined, now = Date.now()): string {
  if (!timestamp) return 'Not synced yet';
  const syncedAt = Date.parse(timestamp);
  if (!Number.isFinite(syncedAt)) return 'Not synced yet';
  const seconds = Math.max(0, (now - syncedAt) / 1000);
  if (seconds < 60) return 'Last synced just now';
  const units = [
    [365 * 86400, 'year', 'years'],
    [30 * 86400, 'month', 'months'],
    [7 * 86400, 'week', 'weeks'],
    [86400, 'day', 'days'],
    [3600, 'hour', 'hours'],
    [60, 'min', 'mins'],
  ] as const;
  const [size, singular, plural] = units.find(([size]) => seconds >= size)!;
  const amount = Math.floor(seconds / size);
  return `Last synced ${amount} ${amount === 1 ? singular : plural} ago`;
}

/** Read local status while the screen is visible; never performs a cloud request. */
export function watchSyncStatus<T>(read: () => Promise<T>, update: (status: T) => void, tick: (now: number) => void) {
  let active = false;
  let disposed = false;
  let revision = 0;
  let timer: ReturnType<typeof setInterval> | undefined;
  const refresh = () => {
    if (!active || disposed) return;
    const request = ++revision;
    tick(Date.now());
    void read().then(status => {
      if (active && !disposed && request === revision) update(status);
    }).catch(() => undefined);
  };
  return {
    refresh,
    setActive(value: boolean) {
      if (disposed) return;
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
      active = value;
      revision++;
      if (active) {
        refresh();
        timer = setInterval(refresh, 30_000);
      }
    },
    dispose() {
      disposed = true;
      active = false;
      revision++;
      if (timer !== undefined) clearInterval(timer);
    },
  };
}
