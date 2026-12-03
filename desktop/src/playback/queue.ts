import type { DesktopTrack } from '../library/types';
import { compareTrackText } from '../library/sort';

export const PLAYBACK_MODES = ['listed', 'folder', 'title', 'artist', 'shuffle'] as const;
export type PlaybackMode = typeof PLAYBACK_MODES[number];
export type RepeatMode = 'all' | 'one';

export type BuiltQueue = {
  tracks: DesktopTrack[];
  index: number;
};

export function nextPlaybackMode(mode: PlaybackMode): PlaybackMode {
  return PLAYBACK_MODES[(PLAYBACK_MODES.indexOf(mode) + 1) % PLAYBACK_MODES.length];
}

export function playbackModeLabel(mode: PlaybackMode) {
  return { folder: 'Filename A–Z', title: 'Song title A–Z', artist: 'Artist A–Z', shuffle: 'Shuffle', listed: 'As listed' }[mode];
}

export function isPlaybackMode(value: unknown): value is PlaybackMode {
  return PLAYBACK_MODES.some(mode => mode === value);
}

function compareFolder(a: DesktopTrack, b: DesktopTrack) {
  return a.path.localeCompare(b.path);
}

function compareTitle(a: DesktopTrack, b: DesktopTrack) {
  return compareTrackText(a.title, b.title) || a.path.localeCompare(b.path);
}

function compareArtist(a: DesktopTrack, b: DesktopTrack) {
  const left = a.artist.trim();
  const right = b.artist.trim();
  if (Boolean(left) !== Boolean(right)) return left ? -1 : 1;
  return compareTrackText(left, right) || compareTitle(a, b);
}

export function buildQueue(tracks: readonly DesktopTrack[], selectedTrack: DesktopTrack, mode: PlaybackMode, previousShufflePaths: readonly string[] = [], random = Math.random): BuiltQueue {
  const scopedTracks = [...tracks];
  if (!scopedTracks.some((track) => track.path === selectedTrack.path)) scopedTracks.push(selectedTrack);

  if (mode === 'shuffle') {
    const remaining = scopedTracks.filter((track) => track.path !== selectedTrack.path);
    for (let index = remaining.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      [remaining[index], remaining[swapIndex]] = [remaining[swapIndex], remaining[index]];
    }
    const previousIndex = previousShufflePaths.indexOf(selectedTrack.path);
    const previousUpcoming = previousIndex < 0
      ? []
      : [...previousShufflePaths.slice(previousIndex + 1), ...previousShufflePaths.slice(0, previousIndex)];
    if (remaining.length > 1 && remaining.every((track, index) => track.path === previousUpcoming[index])) {
      [remaining[0], remaining[1]] = [remaining[1], remaining[0]];
    }
    return { tracks: [selectedTrack, ...remaining], index: 0 };
  }

  const orderedTracks = mode === 'listed'
    ? scopedTracks
    : [...scopedTracks].sort(mode === 'folder' ? compareFolder : mode === 'artist' ? compareArtist : compareTitle);
  const selectedIndex = Math.max(0, orderedTracks.findIndex((track) => track.path === selectedTrack.path));
  return { tracks: [...orderedTracks.slice(selectedIndex), ...orderedTracks.slice(0, selectedIndex)], index: 0 };
}

export function nextQueueIndex(currentIndex: number, queueLength: number, repeatMode: RepeatMode): number {
  if (!queueLength) return -1;
  if (repeatMode === 'one') return Math.max(0, currentIndex);
  return (currentIndex + 1 + queueLength) % queueLength;
}

export function previousQueueIndex(currentIndex: number, queueLength: number): number {
  if (!queueLength) return -1;
  return (currentIndex - 1 + queueLength) % queueLength;
}

export function canMoveQueueItem(length: number, currentIndex: number, from: number, to: number): boolean {
  return from >= 0 && to >= 0 && from < length && to < length && from !== to
    && from !== currentIndex && to !== currentIndex
    && (from < currentIndex) === (to < currentIndex);
}

export function moveQueueItem(paths: readonly string[], currentIndex: number, from: number, to: number): string[] {
  if (!canMoveQueueItem(paths.length, currentIndex, from, to)) return [...paths];
  const next = [...paths];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
