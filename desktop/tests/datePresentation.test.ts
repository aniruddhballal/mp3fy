import assert from 'node:assert/strict';
import test from 'node:test';
import { displayDate } from '../src/renderer/datePresentation';

test('calendar dates display as DD MM YYYY without locale or timezone conversion', () => {
  assert.equal(displayDate('2026-12-03'), '03 12 2026');
  assert.equal(displayDate('2027-01-09'), '09 01 2027');
  assert.equal(displayDate('2024-02-29'), '29 02 2024');
});
