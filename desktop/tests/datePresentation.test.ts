import assert from 'node:assert/strict';
import test from 'node:test';
import { displayDate, displayWrappedDate } from '../src/renderer/datePresentation';

test('calendar dates display as DD MM YYYY without locale or timezone conversion', () => {
  assert.equal(displayDate('2026-12-03'), '03 12 2026');
  assert.equal(displayDate('2027-01-09'), '09 01 2027');
  assert.equal(displayDate('2024-02-29'), '29 02 2024');
});

test('Wrapped uses named months consistently on every desktop platform', () => {
  assert.equal(displayWrappedDate('2026-10-24'), '24 October 2026');
  assert.equal(displayWrappedDate('2027-01-09'), '9 January 2027');
  assert.equal(displayWrappedDate('2026-12-03'), '3 December 2026');
  assert.equal(displayWrappedDate('2024-02-29'), '29 February 2024');
  for (const day of ['2026-10', '2026-00-24', '2026-13-24', '2026-10-00', '2026-10-32', '']) {
    assert.equal(displayWrappedDate(day), day);
  }
});
