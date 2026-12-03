import assert from 'node:assert/strict';
import test from 'node:test';
import { filterTracks } from '../src/library/search';
import type { DesktopTrack } from '../src/library/types';

const tracks: DesktopTrack[] = [
  { path: 'D:/Music/Artist - Blue Sky.mp3', title: 'Blue Sky', artist: 'Artist', album: 'Summer', trackNumber: '', artworkUri: null, uri: 'file:///D:/Music/Artist%20-%20Blue%20Sky.mp3' },
  { path: 'D:/Music/Other - Night Drive.mp3', title: 'Night Drive', artist: 'Other', album: 'Roads', trackNumber: '', artworkUri: null, uri: 'file:///D:/Music/Other%20-%20Night%20Drive.mp3' },
];

test('search matches title, artist, album, and path case-insensitively', () => {
  assert.equal(filterTracks(tracks, 'BLUE')[0].title, 'Blue Sky');
  assert.equal(filterTracks(tracks, 'roads')[0].title, 'Night Drive');
  assert.equal(filterTracks(tracks, 'other - night')[0].title, 'Night Drive');
  assert.equal(filterTracks(tracks, 'missing').length, 0);
});

test('blank search preserves the original track order', () => {
  assert.deepEqual(filterTracks(tracks, '  ').map((track) => track.path), tracks.map((track) => track.path));
});
