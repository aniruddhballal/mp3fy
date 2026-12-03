import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_WRAPPED_STATE, recordListening, topWrappedArtists, topWrappedTracks, totalWrappedSeconds, wrappedPeriodDays, wrappedStateForDays } from '../src/wrapped/wrappedState';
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

test('aggregates Wrapped artists across their tracks', () => {
  const ranked = topWrappedArtists({
    trackTotals: {
      one: { title: 'One', artist: 'Artist', listeningSeconds: 20, plays: 1 },
      two: { title: 'Two', artist: 'artist', listeningSeconds: 30, plays: 2 },
      three: { title: 'Three', artist: 'Other', listeningSeconds: 40, plays: 1 },
    },
    dailySeconds: {},
  });
  assert.equal(ranked[0].artist, 'Artist');
  assert.equal(ranked[0].listeningSeconds, 50);
  assert.equal(ranked[1].artist, 'Other');
});

test('keeps daily track totals available for period Wrapped views', () => {
  let state = recordListening(EMPTY_WRAPPED_STATE, track, 30, '2026-12-03', true);
  state = recordListening(state, { ...track, path: 'D:/Music/Other.mp3', title: 'Other' }, 20, '2026-12-02', true);
  const period = wrappedStateForDays(state, wrappedPeriodDays(state, 'week', '2026-12-03'));
  assert.equal(period.trackTotals[track.path].listeningSeconds, 30);
  assert.equal(period.trackTotals[track.path].plays, 1);
});
