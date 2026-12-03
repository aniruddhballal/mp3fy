import assert from 'node:assert/strict';
import test from 'node:test';
import { canSortByTrackNumber, DEFAULT_LIST_SORT, PLAYLIST_LIST_SORT, nextHeaderSort, sanitizeListSorts, sortTracks } from '../src/library/sort';
import type { DesktopTrack } from '../src/library/types';

const track = (title: string, album: string, trackNumber = ''): DesktopTrack => ({ path: `${title}.mp3`, title, album, artist: 'Artist', trackNumber, artworkUri: null, uri: title });
const titles = (tracks: DesktopTrack[]) => tracks.map(track => track.title);

test('each header cycles ascending, descending, then back to the original folder order', () => {
  for (const field of ['title', 'album', 'trackNumber'] as const) {
    const ascending = nextHeaderSort(DEFAULT_LIST_SORT, field);
    assert.deepEqual(ascending, { field, direction: 'asc' });
    const descending = nextHeaderSort(ascending, field);
    assert.deepEqual(descending, { field, direction: 'desc' });
    assert.deepEqual(nextHeaderSort(descending, field), DEFAULT_LIST_SORT);
  }
  assert.deepEqual(nextHeaderSort({ field: 'title', direction: 'desc' }, 'album'), { field: 'album', direction: 'asc' });
});

test('the third header click restores a custom playlist without rewriting its manual order', () => {
  const original = [track('Zulu', 'Album'), track('Alpha', 'Album')];
  const sort = nextHeaderSort({ field: 'title', direction: 'desc' }, 'title', PLAYLIST_LIST_SORT);
  assert.deepEqual(titles(sortTracks(original, sort)), ['Zulu', 'Alpha']);
  assert.deepEqual(titles(sortTracks(original, DEFAULT_LIST_SORT)), ['Alpha', 'Zulu']);
});

test('sorts titles naturally in both directions without mutating the folder', () => {
  const songs = [track('Song 10', 'Album'), track('Song 2', 'Album'), track('alpha', 'Album')];
  assert.deepEqual(titles(sortTracks(songs, { field: 'title', direction: 'asc' })), ['alpha', 'Song 2', 'Song 10']);
  assert.deepEqual(titles(sortTracks(songs, { field: 'title', direction: 'desc' })), ['Song 10', 'Song 2', 'alpha']);
  assert.equal(songs[0].title, 'Song 10');
});

test('sorts album names both ways, breaks ties by title, and leaves missing tags last', () => {
  const songs = [track('Zulu', 'Album B'), track('Beta', 'Album A'), track('Alpha', 'Album A'), track('Untagged', '')];
  assert.deepEqual(titles(sortTracks(songs, { field: 'album', direction: 'asc' })), ['Alpha', 'Beta', 'Zulu', 'Untagged']);
  assert.deepEqual(titles(sortTracks(songs, { field: 'album', direction: 'desc' })), ['Zulu', 'Alpha', 'Beta', 'Untagged']);
});

test('album track sorting requires every song in the unfiltered folder to share a known album', () => {
  assert.equal(canSortByTrackNumber([]), false);
  assert.equal(canSortByTrackNumber([track('A', '')]), false);
  assert.equal(canSortByTrackNumber([track('A', 'Same'), track('B', '')]), false);
  assert.equal(canSortByTrackNumber([track('A', 'First'), track('B', 'Second')]), false);
  assert.equal(canSortByTrackNumber([track('A', ' Same  Album '), track('B', 'same album')]), true);
});

test('sorts track numbers numerically in both directions and handles missing or invalid tags', () => {
  const songs = [track('Ten', 'Album', '10'), track('Two', 'Album', '2/12'), track('One', 'Album', '01'), track('Unknown', 'Album'), track('Invalid', 'Album', '2oops')];
  assert.deepEqual(titles(sortTracks(songs, { field: 'trackNumber', direction: 'asc' })), ['One', 'Two', 'Ten', 'Invalid', 'Unknown']);
  assert.deepEqual(titles(sortTracks(songs, { field: 'trackNumber', direction: 'desc' })), ['Ten', 'Two', 'One', 'Invalid', 'Unknown']);
});

test('stale track-number preferences fall back to alphabetical title order for mixed albums', () => {
  assert.deepEqual(titles(sortTracks([track('Zulu', 'First', '1'), track('Alpha', 'Second', '2')], { field: 'trackNumber', direction: 'desc' })), ['Alpha', 'Zulu']);
});

test('custom playlist ordering remains available separately from alphabetical sorts', () => {
  const songs = [track('Zulu', 'Album'), track('Alpha', 'Album')];
  assert.deepEqual(titles(sortTracks(songs, { field: 'listed', direction: 'asc' })), ['Zulu', 'Alpha']);
  assert.deepEqual(titles(sortTracks(songs, { field: 'listed', direction: 'desc' })), ['Alpha', 'Zulu']);
});

test('loads sort preferences safely without losing valid folder choices', () => {
  assert.deepEqual(sanitizeListSorts(undefined), {});
  assert.deepEqual(sanitizeListSorts({ 'folder:/Music': { field: 'album', direction: 'desc' }, broken: { field: 'unknown', direction: 'asc' }, invalid: null }), { 'folder:/Music': { field: 'album', direction: 'desc' } });
});
