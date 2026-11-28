import type { Track } from '../types/domain';
import { fallbackMetadata, getCachedArtwork, loadEmbeddedTrackDetails, materializeArtwork, rememberCacheValue } from './trackMetadata';

const MAX_MEMORY_ARTWORK_ENTRIES = 32;
const MAX_CONCURRENT_READS = 2;
const pending = new Map<string, Promise<string | null>>();
const jobs: Array<() => void> = [];
let activeReads = 0;

function pump() {
  while (activeReads < MAX_CONCURRENT_READS && jobs.length) {
    const job = jobs.shift();
    if (!job) return;
    activeReads += 1;
    setTimeout(job, 0);
  }
}

export function loadSongThumbnail(track: Track, cache: Map<string, string | null>): Promise<string | null> {
  if (cache.has(track.uri)) return Promise.resolve(cache.get(track.uri) ?? null);
  const existing = pending.get(track.uri);
  if (existing) return existing;
  const cachedArtwork = getCachedArtwork(track.uri);
  if (cachedArtwork) {
    rememberCacheValue(cache, track.uri, cachedArtwork, MAX_MEMORY_ARTWORK_ENTRIES);
    return Promise.resolve(cachedArtwork);
  }

  const request = new Promise<string | null>((resolve) => {
    jobs.push(() => {
      void (async () => {
        try {
          if (cache.has(track.uri)) {
            resolve(cache.get(track.uri) ?? null);
            return;
          }
          let uri = getCachedArtwork(track.uri);
          if (!uri) {
            const details = await loadEmbeddedTrackDetails(track.uri, fallbackMetadata(track));
            uri = details.artwork ? await materializeArtwork(details.artwork, track.uri) : null;
          }
          rememberCacheValue(cache, track.uri, uri, MAX_MEMORY_ARTWORK_ENTRIES);
          resolve(uri);
        } catch {
          resolve(null);
        } finally {
          pending.delete(track.uri);
          activeReads -= 1;
          pump();
        }
      })();
    });
    pump();
  });
  pending.set(track.uri, request);
  return request;
}
