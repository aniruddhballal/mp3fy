import { parseFile } from 'music-metadata';
import path from 'node:path';
import type { DesktopTrack } from './types';

import { PromiseCache, createTaskPool } from './taskPool';

const metadataCache = new PromiseCache<DesktopTrack>(2048);
const artworkCache = new PromiseCache<string | null>(96);
const run = createTaskPool(4);

function fallbackMetadata(filename: string) {
  const baseName = filename.replace(/\.mp3$/i, '').trim();
  const separator = baseName.indexOf(' - ');
  if (separator > 0) {
    return {
      title: baseName.slice(separator + 3).trim() || baseName,
      artist: baseName.slice(0, separator).trim(),
    };
  }
  return { title: baseName, artist: '' };
}

export function trackFromPath(filePath: string): DesktopTrack {
  const filename = path.basename(filePath);
  const fallback = fallbackMetadata(filename);
  return {
    path: filePath,
    title: fallback.title,
    artist: fallback.artist,
    album: '',
    trackNumber: '',
    durationSeconds: null,
    artworkUri: null,
    uri: mediaUriForPath(filePath),
  };
}

export function mediaUriForPath(filePath: string): string {
  return `mp3fy-media://track?path=${encodeURIComponent(filePath)}`;
}

export function loadTrackDetails(filePath: string): Promise<DesktopTrack> {
  return metadataCache.get(filePath, () => run(async () => {
    const fallback = trackFromPath(filePath);
    try {
      const parsed = await parseFile(filePath, { skipCovers: true });
      const duration = parsed.format.duration;
      return {
        ...fallback,
        title: parsed.common.title?.trim() || fallback.title,
        artist: parsed.common.artist?.trim() || fallback.artist,
        album: parsed.common.album?.trim() || '',
        trackNumber: parsed.common.trackNumber ? String(parsed.common.trackNumber) : '',
        durationSeconds: typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? duration : null,
        artworkUri: null,
      };
    } catch {
      return fallback;
    }
  }));
}

export function loadTrackArtwork(filePath: string, resize: (bytes: Uint8Array, format: string) => string | null): Promise<string | null> {
  return artworkCache.get(filePath, () => run(async () => {
    try {
      const parsed = await parseFile(filePath, { skipCovers: false });
      const picture = parsed.common.picture?.[0];
      return picture ? resize(picture.data, picture.format) : null;
    } catch { return null; }
  }));
}
