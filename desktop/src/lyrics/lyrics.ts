export type LyricsQuery = { title: string; artist: string; album?: string; duration?: number };
export type LyricsLine = { timestampMs: number; text: string };
export type LyricsResult =
  | { kind: 'synced'; title: string; artist: string; album: string; lines: LyricsLine[] }
  | { kind: 'plain'; title: string; artist: string; album: string; plainLyrics: string }
  | { kind: 'instrumental'; title: string; artist: string; album: string }
  | { kind: 'not-found' }
  | { kind: 'error'; message: string; reason?: 'network' };

const API_URL = 'https://lrclib.net/api/get';
const NETWORK_ERROR = 'No internet connection. Check your connection and try again.';
const UNAVAILABLE_ERROR = "We couldn't load the lyrics right now. Please try again.";

function parseSynced(value: string): LyricsLine[] {
  const lines: LyricsLine[] = [];
  const tag = /\[(\d+):(\d{1,2})(?:\.(\d{1,3}))?\]/g;
  for (const raw of value.replace(/\r\n?/g, '\n').split('\n')) {
    const matches = [...raw.matchAll(tag)];
    if (!matches.length) continue;
    const text = raw.replace(/^\s*(?:\[\d+:\d{1,2}(?:\.\d{1,3})?\])+/, '').trim();
    for (const match of matches) {
      const minutes = Number(match[1]);
      const seconds = Number(match[2]);
      const milliseconds = Number((match[3] ?? '').padEnd(3, '0').slice(0, 3) || 0);
      if (Number.isInteger(minutes) && Number.isInteger(seconds) && seconds < 60) lines.push({ timestampMs: (minutes * 60 + seconds) * 1000 + milliseconds, text });
    }
  }
  return lines.sort((a, b) => a.timestampMs - b.timestampMs);
}

export async function fetchLyrics(query: LyricsQuery, fetchImpl: typeof fetch = globalThis.fetch): Promise<LyricsResult> {
  if (!query.title.trim() || !query.artist.trim()) return { kind: 'error', message: UNAVAILABLE_ERROR };
  const params = new URLSearchParams({ track_name: query.title, artist_name: query.artist });
  if (query.album?.trim()) params.set('album_name', query.album);
  if (query.duration !== undefined && Number.isFinite(query.duration)) params.set('duration', String(query.duration));
  try {
    const response = await fetchImpl(`${API_URL}?${params.toString()}`, { headers: { Accept: 'application/json', 'User-Agent': 'mp3fy-desktop/0.1.0' } });
    if (response.status === 404) return { kind: 'not-found' };
    if (!response.ok) return { kind: 'error', message: UNAVAILABLE_ERROR };
    const payload = await response.json() as Record<string, unknown>;
    const title = typeof payload.trackName === 'string' ? payload.trackName : query.title;
    const artist = typeof payload.artistName === 'string' ? payload.artistName : query.artist;
    const album = typeof payload.albumName === 'string' ? payload.albumName : query.album ?? '';
    if (payload.instrumental === true) return { kind: 'instrumental', title, artist, album };
    if (typeof payload.syncedLyrics === 'string' && payload.syncedLyrics.trim()) {
      const lines = parseSynced(payload.syncedLyrics);
      if (lines.length) return { kind: 'synced', title, artist, album, lines };
    }
    if (typeof payload.plainLyrics === 'string' && payload.plainLyrics.trim()) return { kind: 'plain', title, artist, album, plainLyrics: payload.plainLyrics };
    return { kind: 'not-found' };
  } catch {
    return { kind: 'error', message: NETWORK_ERROR, reason: 'network' };
  }
}
