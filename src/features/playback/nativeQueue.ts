/** One native transaction on Android; legacy fallback keeps other platforms usable. */
export type QueuePlayer = {
  currentIndex: number;
  trackCount: number;
  setQueue?: (sources: { uri: string }[], index: number, preserve: boolean) => void;
  clear: () => void;
  add: (source: { uri: string }) => void;
  insert: (source: { uri: string }, index: number) => void;
  remove: (index: number) => void;
  skipTo: (index: number) => void;
};

export function applyPlaybackQueue(player: QueuePlayer, tracks: readonly { uri: string }[], index: number, preserve: boolean) {
  if (index < 0 || index >= tracks.length) return false;
  const sources = tracks.map(({ uri }) => ({ uri }));
  if (player.setQueue) {
    player.setQueue(sources, index, preserve);
  } else if (preserve) {
    const active = player.currentIndex;
    for (let i = player.trackCount - 1; i >= 0; i--) if (i !== active) player.remove(i);
    sources.slice(0, index).forEach((source, i) => player.insert(source, i));
    sources.slice(index + 1).forEach((source, i) => player.insert(source, index + 1 + i));
  } else {
    player.clear();
    sources.forEach(source => player.add(source));
    player.skipTo(index);
  }
  return true;
}
