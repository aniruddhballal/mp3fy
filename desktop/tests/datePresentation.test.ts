import assert from 'node:assert/strict';
import test from 'node:test';
import { displayDate, displayWrappedDate } from '../src/renderer/datePresentation';

test('calendar dates display as DD MM YYYY without locale or timezone conversion', () => {
  assert.equal(displayDate('2026-12-03'), '03 12 2026');
  assert.equal(displayDate('2027-01-09'), '09 01 2027');
  assert.equal(displayDate('2024-02-29'), '29 02 2024');
});

test('Ubuntu Wrapped uses month names while other platforms retain numeric dates', () => {
  assert.equal(displayWrappedDate('2026-10-24', 'linux'), '24 October 2026');
  assert.equal(displayWrappedDate('2027-01-09', 'linux'), '9 January 2027');
  assert.equal(displayWrappedDate('2026-10-24', 'win32'), '24 10 2026');
  assert.equal(displayWrappedDate('2026-10-24', 'darwin'), '24 10 2026');
  assert.equal(displayWrappedDate('2026-10', 'linux'), '2026-10');
});
