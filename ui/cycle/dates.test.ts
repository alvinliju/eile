import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cycleDay, includes, monthDays, periods, today } from './src/index.ts';

test('local today and inclusive day numbers across clock changes', () => {
  assert.equal(today(new Date(2026, 2, 9, 0, 1)), '2026-03-09');
  assert.equal(cycleDay('2026-03-07', '2026-03-09'), 3);
});
test('leap day, year boundary, and month changes from a 31st', () => {
  assert.equal(monthDays('2024-03-31', -1).at(-1), '2024-02-29');
  assert.equal(monthDays('2025-12-31', 1)[0], '2026-01-01');
});
test('newest first, preserving unknown ends', () => {
  const first = { start: '2025-01-01' };
  const last = { start: '2025-02-01', end: '2025-02-04' };
  assert.deepEqual(periods([first, last], '2025-03-01'), [last, first]);
  assert(!includes(first, '2025-01-02'));
  assert(includes(last, last.end));
});
test('reject invalid dates, overlaps, reversed and future ranges', () => {
  const start = '2025-02-15';
  for (const input of [[{start: '2025-02-29'}], [{start}, {start}], [{start, end: '2025-02-14'}],
    [{start: '2025-03-01'}], [{start}, {start: '2025-02-12', end: start}], [null]])
    assert.throws(() => periods(input, '2025-02-28'));
});
