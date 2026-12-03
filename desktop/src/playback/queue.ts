import type { DesktopTrack } from '../library/types';

export type PlaybackMode = 'folder' | 'title' | 'shuffle' | 'listed';
export type RepeatMode = 'all' | 'one';

export type BuiltQueue = {
  tracks: DesktopTrack[];
  index: number;
};

export function nextPlaybackMode(mode: PlaybackMode): PlaybackMode {
  return mode === 'folder' ? 'title' : mode === 'title' ? 'shuffle' : mode === 'shuffle' ? 'listed' : 'folder';
}

export function playbackModeLabel(mode: PlaybackMode) {
  return mode === 'folder' ? 'A-Z' : mode === 'title' ? 'a-z' : mode === 'shuffle' ? 'SHUFFLE' : 'LISTED';
}

function compareFolder(a: DesktopTrack, b: DesktopTrack) {
  return a.path.localeCompare(b.path);
}

function compareTitle(a: DesktopTrack, b: DesktopTrack) {
  return a.title.localeCompare(b.title) || a.path.localeCompare(b.path);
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
    : [...scopedTracks].sort(mode === 'folder' ? compareFolder : compareTitle);
  return { tracks: orderedTracks, index: Math.max(0, orderedTracks.findIndex((track) => track.path === selectedTrack.path)) };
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

export function moveQueueItem(paths: readonly string[], currentIndex: number, from: number, to: number): string[] {
  if (from < 0 || to < 0 || from >= paths.length || to >= paths.length || from === currentIndex || to === currentIndex) return [...paths];
  if ((from < currentIndex && to > currentIndex) || (from > currentIndex && to < currentIndex)) return [...paths];
  const next = [...paths];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
