import { desktopCounters } from '../../desktop/src/cloud/codec';
import { parseWrappedBackup } from '../../desktop/src/wrapped/backup';
import { counterKey, songId, validateCounters, type Counters } from './protocol';
export function androidCounters(contents: string): Counters {
  const backup = JSON.parse(contents);
  if (backup.cloudSnapshot !== undefined) validateCounters(backup.cloudSnapshot);
  const native = desktopCounters(parseWrappedBackup(contents), []);
  // Extra album/source counters are carried by new backups without making old
  // Android versions depend on them. Native time counters remain authoritative.
  const extra: Counters = {};
  for (const [key, c] of Object.entries((backup.cloudSnapshot ?? {}) as Counters))
    if (c.meta.kind === 'album' || c.meta.kind === 'collection') extra[key] = c;
  // Keep opaque legacy song identities stable even on Android, which needs a
  // filename for its native song key. The generated filename is only a carrier.
  const identities = new Map<string, Counters[string]['meta']>();
  for (const c of Object.values((backup.cloudSnapshot ?? {}) as Counters))
    if (c.meta.kind === 'track' && c.meta.id.startsWith('legacy:')) {
      const carrier = c.meta.fileName ?? `mp3fy-${c.meta.id}.mp3`;
      identities.set(JSON.stringify([c.meta.period, songId(carrier)]), c.meta);
    }
  const tracks: Counters = {};
  for (const c of Object.values(native)) {
    const original = identities.get(JSON.stringify([c.meta.period, c.meta.id]));
    const mapped = original ? { ...c, meta: original } : c;
    tracks[counterKey(mapped.meta)] = mapped;
  }
  return { ...extra, ...tracks };
}
export async function countersToAndroid(
  counters: Counters,
  hash: (filename: string) => Promise<string>,
): Promise<string> {
  const origins = new Map<string, string>();
  const hashes = new Map<string, Promise<string>>();
  const tracks = new Map<
    string,
    { songKey: string; fileName: string; title: string; artist: string; artistKey: string }
  >();
  const periods: Array<{
    grain: string;
    period: string;
    songKey: string;
    listenedMs: number;
    plays: number;
  }> = [];
  const days: Array<{ period: string; listenedMs: number }> = [],
    months: Array<{ period: string; listenedMs: number }> = [];
  for (const c of Object.values(counters)) {
    const { meta, seconds, plays } = c;
    if (meta.kind === 'day') {
      const row = {
        period: meta.period.slice(meta.period.indexOf(':') + 1),
        listenedMs: Math.round(seconds * 1000),
      };
      if (meta.period.startsWith('day:')) days.push(row);
      if (meta.period.startsWith('month:')) months.push(row);
      continue;
    }
    if (meta.kind !== 'track') continue;
    const fileName =
      meta.fileName ?? (meta.id.startsWith('file:') ? meta.id.slice(5) : `mp3fy-${meta.id}.mp3`);
    const normalized = fileName.normalize('NFC').toLowerCase();
    if (!hashes.has(normalized)) hashes.set(normalized, hash(normalized));
    const key = await hashes.get(normalized)!;
    if (origins.has(key) && origins.get(key) !== meta.id)
      throw new Error('Two song identities map to the same filename. History was not changed.');
    origins.set(key, meta.id);
    tracks.set(key, {
      songKey: key,
      fileName,
      title: meta.name,
      artist: meta.artist ?? 'Unknown Artist',
      artistKey: (meta.artist ?? 'Unknown Artist').toLocaleLowerCase(),
    });
    const [grain, period] = meta.period === 'all' ? ['all', '*'] : meta.period.split(':');
    periods.push({ grain, period, songKey: key, listenedMs: Math.round(seconds * 1000), plays });
  }
  return JSON.stringify({
    format: 'mp3fy-wrapped',
    version: 1,
    createdAt: new Date().toISOString(),
    tracks: [...tracks.values()],
    periods,
    days,
    months,
    cloudSnapshot: counters,
  });
}
