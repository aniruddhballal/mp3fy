import type { DesktopTrack } from './types';

export type ListSortField = 'title' | 'album' | 'trackNumber' | 'listed' | 'original';
export type ListSort = { field: ListSortField; direction: 'asc' | 'desc' };
export const DEFAULT_LIST_SORT: ListSort = { field: 'original', direction: 'asc' };
export const PLAYLIST_LIST_SORT: ListSort = { field: 'listed', direction: 'asc' };

const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
export const compareTrackText = (a: string, b: string) => collator.compare(a, b);

export function nextHeaderSort(current: ListSort, field: 'title' | 'album' | 'trackNumber', original = DEFAULT_LIST_SORT): ListSort {
  if (current.field !== field) return { field, direction: 'asc' };
  return current.direction === 'asc' ? { field, direction: 'desc' } : original;
}

export function canSortByTrackNumber(tracks: readonly DesktopTrack[]): boolean {
  if (!tracks.length) return false;
  const albums = tracks.map(track => track.album.trim().replace(/\s+/g, ' ').toLocaleLowerCase());
  return Boolean(albums[0]) && albums.every(album => album === albums[0]);
}

export function effectiveListSort(sort: ListSort, tracks: readonly DesktopTrack[]): ListSort {
  return sort.field === 'trackNumber' && !canSortByTrackNumber(tracks) ? DEFAULT_LIST_SORT : sort;
}

export function sortTracks(tracks: readonly DesktopTrack[], requested: ListSort): DesktopTrack[] {
  const sort = effectiveListSort(requested, tracks);
  const field = sort.field === 'original' ? 'title' : sort.field;
  if (field === 'listed') return sort.direction === 'asc' ? [...tracks] : [...tracks].reverse();
  const numberFor = (track: DesktopTrack) => {
    const raw = track.trackNumber.trim();
    if (!/^\d+(?:\s*\/\s*\d+)?$/.test(raw)) return null;
    const number = Number(raw.split('/')[0]);
    return Number.isSafeInteger(number) && number > 0 ? number : null;
  };
  return [...tracks].sort((a, b) => {
    const left = field === 'trackNumber' ? numberFor(a) : a[field].trim();
    const right = field === 'trackNumber' ? numberFor(b) : b[field].trim();
    // Untagged songs stay at the end in either direction.
    const missingLeft = left === null || left === '';
    const missingRight = right === null || right === '';
    if (missingLeft !== missingRight) return missingLeft ? 1 : -1;
    const primary = typeof left === 'number' && typeof right === 'number'
      ? left - right : compareTrackText(String(left ?? ''), String(right ?? ''));
    return primary * (sort.direction === 'asc' ? 1 : -1)
      || compareTrackText(a.title, b.title) || a.path.localeCompare(b.path);
  });
}

export function sanitizeListSorts(value: unknown): Record<string, ListSort> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => {
    if (!entry || typeof entry !== 'object') return false;
    const sort = entry as Partial<ListSort>;
    return ['title', 'album', 'trackNumber', 'listed', 'original'].includes(sort.field ?? '')
      && (sort.direction === 'asc' || sort.direction === 'desc');
  }).map(([key, entry]) => {
    const sort = entry as ListSort;
    return [key, { field: sort.field, direction: sort.direction }];
  }));
}
