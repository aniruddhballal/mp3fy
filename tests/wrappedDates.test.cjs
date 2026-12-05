const assert = require('node:assert/strict');
const test = require('node:test');
const { wrappedSincePeriod, wrappedStartDateLabel } = require('../src/features/wrapped/wrappedDates.ts');

test('Android Since follows the selected period and retains the true history start for its first year and all time', () => {
  const start = '2026-10-24';
  assert.equal(wrappedSincePeriod('all', '*', start), start);
  assert.equal(wrappedSincePeriod('year', '2026', start), start);
  assert.equal(wrappedSincePeriod('month', '2026-12', start), '2026-12-01');
  assert.equal(wrappedSincePeriod('week', '2026-11-30', start), '2026-11-30');
  assert.equal(wrappedSincePeriod('day', '2026-12-05', start), '2026-12-05');
});

test('historical navigation uses its selected key, including the first partial month and week', () => {
  const start = '2026-10-24';
  assert.equal(wrappedSincePeriod('month', '2026-10', start), start);
  assert.equal(wrappedSincePeriod('week', '2026-10-19', start), start);
  assert.equal(wrappedSincePeriod('month', '2026-11', start), '2026-11-01');
  assert.equal(wrappedSincePeriod('day', '2026-11-13', start), '2026-11-13');
  assert.equal(wrappedSincePeriod('year', '2027', start), '2027-01-01');
  assert.equal(wrappedSincePeriod('week', '2026-12-28', start), '2026-12-28');
});

test('new histories clamp calendar coverage to their first day; empty earlier periods keep their own boundary', () => {
  const start = '2026-12-03';
  assert.equal(wrappedSincePeriod('year', '2026', start), start);
  assert.equal(wrappedSincePeriod('month', '2026-12', start), start);
  assert.equal(wrappedSincePeriod('week', '2026-11-30', start), start);
  assert.equal(wrappedSincePeriod('day', '2026-12-05', start), '2026-12-05');
  assert.equal(wrappedSincePeriod('month', '2026-11', start), '2026-11-01');
  assert.equal(wrappedSincePeriod('year', '2025', start), '2025-01-01');
});

test('legacy retained months preserve unknown daily precision', () => {
  assert.equal(wrappedSincePeriod('all', '*', '2026-08'), '2026-08');
  assert.equal(wrappedSincePeriod('year', '2026', '2026-08'), '2026-08');
  assert.equal(wrappedSincePeriod('month', '2026-08', '2026-08'), '2026-08');
  assert.equal(wrappedSincePeriod('week', '2026-08-03', '2026-08'), '2026-08-03');
  assert.equal(wrappedStartDateLabel('2026-08'), 'August 2026');
});

test('undated history has no invented all-time start; dated views retain calendar bounds', () => {
  assert.equal(wrappedSincePeriod('all', '*', null), null);
  assert.equal(wrappedSincePeriod('year', '2026', null), '2026-01-01');
  assert.equal(wrappedSincePeriod('month', '2028-02', null), '2028-02-01');
  assert.equal(wrappedSincePeriod('week', '2026-12-28', null), '2026-12-28');
  assert.equal(wrappedSincePeriod('day', '2026-12-05', null), '2026-12-05');
});

test('Android Since uses the same named months and unpadded days as desktop', () => {
  assert.equal(wrappedStartDateLabel('2026-10-24'), '24 October 2026');
  assert.equal(wrappedStartDateLabel('2026-12-05'), '5 December 2026');
  assert.equal(wrappedStartDateLabel('2024-02-29'), '29 February 2024');
  for (const invalid of ['', '2026', '2026-00-24', '2026-13-24', '2026-12-00']) {
    assert.equal(wrappedStartDateLabel(invalid), invalid);
  }
});
