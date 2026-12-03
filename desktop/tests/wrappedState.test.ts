import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_WRAPPED_STATE, recordListening, topWrappedTracks, totalWrappedSeconds } from '../src/wrapped/wrappedState';
import type { DesktopTrack } from '../src/library/types';

const track: DesktopTrack = {
  path: 'D:/Music/Artist - Song.mp3',
  title: 'Song',
  artist: 'Artist',
  album: '',
  trackNumber: '',
  artworkUri: null,
  uri: 'file:///D:/Music/Artist%20-%20Song.mp3',
};

test('records listening time by track and local day and counts qualified plays', () => {
  const next = recordListening(EMPTY_WRAPPED_STATE, track, 30, '2026-12-03', true);
  const again = recordListening(next, track, 5, '2026-12-03');
  assert.equal(again.trackTotals[track.path].listeningSeconds, 35);
  assert.equal(again.trackTotals[track.path].plays, 1);
  assert.equal(again.dailySeconds['2026-12-03'], 35);
  assert.equal(totalWrappedSeconds(again), 35);
});

test('ranks Wrapped tracks by listening time', () => {
  const second = { ...track, path: 'D:/Music/Other.mp3', title: 'Other' };
  let state = recordListening(EMPTY_WRAPPED_STATE, track, 10, '2026-12-03');
  state = recordListening(state, second, 20, '2026-12-03');
  assert.equal(topWrappedTracks(state)[0].title, 'Other');
});
