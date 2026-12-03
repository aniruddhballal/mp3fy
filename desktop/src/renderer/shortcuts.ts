export type PlaybackShortcut = 'toggle' | 'next' | 'previous' | 'focus-search';

export function playbackShortcut(event: Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey'>): PlaybackShortcut | null {
  if (event.altKey) return null;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') return 'focus-search';
  if (event.ctrlKey || event.metaKey) return null;
  if (event.key === ' ' || event.code === 'MediaPlayPause') return 'toggle';
  if (event.key === 'ArrowRight' || event.code === 'MediaTrackNext') return 'next';
  if (event.key === 'ArrowLeft' || event.code === 'MediaTrackPrevious') return 'previous';
  return null;
}

