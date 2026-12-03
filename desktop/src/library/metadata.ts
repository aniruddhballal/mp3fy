import { parseFile } from 'music-metadata';
import path from 'node:path';
import type { DesktopTrack } from './types';

const metadataCache = new Map<string, Promise<DesktopTrack>>();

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

function artworkDataUri(picture: { format: string; data: Uint8Array } | undefined) {
  if (!picture?.data?.length) return null;
  return `data:${picture.format};base64,${Buffer.from(picture.data).toString('base64')}`;
}

export function loadTrackDetails(filePath: string): Promise<DesktopTrack> {
  const cached = metadataCache.get(filePath);
  if (cached) return cached;

  const request = (async () => {
    const fallback = trackFromPath(filePath);
    try {
      const parsed = await parseFile(filePath, { skipCovers: false });
      const duration = parsed.format.duration;
      return {
        ...fallback,
        title: parsed.common.title?.trim() || fallback.title,
        artist: parsed.common.artist?.trim() || fallback.artist,
        album: parsed.common.album?.trim() || '',
        trackNumber: parsed.common.trackNumber ? String(parsed.common.trackNumber) : '',
        durationSeconds: typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? duration : null,
        artworkUri: artworkDataUri(parsed.common.picture?.[0]),
      };
    } catch {
      return fallback;
    }
  })();

  metadataCache.set(filePath, request);
  return request;
}
