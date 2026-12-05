import assert from 'node:assert/strict';
import test from 'node:test';
import { EMPTY_WRAPPED_STATE, wrappedSinceDate, type DesktopWrappedState } from '../src/wrapped/wrappedState';

const history: DesktopWrappedState = {
  ...EMPTY_WRAPPED_STATE,
  dailySeconds: { '2026-10-24': 60, '2026-12-03': 30 },
};

test('Since follows the selected calendar period and keeps the actual history start for all time and its first year', () => {
  assert.equal(wrappedSinceDate(history, 'all', '2026-12-05'), '2026-10-24');
  assert.equal(wrappedSinceDate(history, 'year', '2026-12-05'), '2026-10-24');
  assert.equal(wrappedSinceDate(history, 'month', '2026-12-05'), '2026-12-01');
  assert.equal(wrappedSinceDate(history, 'week', '2026-12-05'), '2026-11-30');
  assert.equal(wrappedSinceDate(history, 'day', '2026-12-05'), '2026-12-05');
});

test('a new history never claims coverage before its actual first listening day', () => {
  const state = { ...EMPTY_WRAPPED_STATE, dailySeconds: { '2026-12-03': 30 } };
  for (const period of ['all', 'year', 'month', 'week'] as const) {
    assert.equal(wrappedSinceDate(state, period, '2026-12-05'), '2026-12-03');
  }
  assert.equal(wrappedSinceDate(state, 'day', '2026-12-05'), '2026-12-05');
});

test('calendar starts handle Monday weeks crossing years, leap months, and a later year', () => {
  assert.equal(wrappedSinceDate(history, 'year', '2027-01-03'), '2027-01-01');
  assert.equal(wrappedSinceDate(history, 'week', '2027-01-03'), '2026-12-28');
  assert.equal(wrappedSinceDate(history, 'week', '2027-01-04'), '2027-01-04');
  assert.equal(wrappedSinceDate(history, 'month', '2028-02-29'), '2028-02-01');
});

test('empty or undated history uses the selected calendar boundary without inventing an all-time start', () => {
  assert.equal(wrappedSinceDate(EMPTY_WRAPPED_STATE, 'all', '2026-12-05'), undefined);
  assert.equal(wrappedSinceDate(EMPTY_WRAPPED_STATE, 'day', '2026-12-05'), '2026-12-05');
  assert.equal(wrappedSinceDate(EMPTY_WRAPPED_STATE, 'week', '2026-12-05'), '2026-11-30');
  assert.equal(wrappedSinceDate(EMPTY_WRAPPED_STATE, 'month', '2026-12-05'), '2026-12-01');
  const archiveOnly = { ...EMPTY_WRAPPED_STATE, archivedPeriods: { 'year:2026': { trackTotals: {}, listeningSeconds: 100 } } };
  assert.equal(wrappedSinceDate(archiveOnly, 'year', '2026-12-05'), '2026-01-01');
  assert.equal(wrappedSinceDate(archiveOnly, 'all', '2026-12-05'), undefined);
});

test('zero-listening and malformed dates do not become the history start, and the calculation is read-only', () => {
  const state = { ...history, dailySeconds: { '2026-01-01': 0, bad: 100, ...history.dailySeconds } };
  const original = JSON.stringify(state);
  assert.equal(wrappedSinceDate(state, 'all', '2026-12-05'), '2026-10-24');
  assert.equal(wrappedSinceDate(state, 'month', '2026-10-26'), '2026-10-24');
  assert.equal(JSON.stringify(state), original);
});
