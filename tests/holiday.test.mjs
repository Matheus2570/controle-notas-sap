import test from 'node:test';
import assert from 'node:assert/strict';
import { holiday } from '../src/holiday.js';

test('cada dia das festas tem um presente, inclusive na virada do ano', () => {
  const days = Array.from({length: 37}, (_, i) => holiday(new Date(2026, 11, i + 1)));
  assert.equal(new Set(days.map(day => day.message)).size, 37);
  assert.equal(new Set(days.map(day => day.key)).size, 37);
  assert.ok(days.every(day => day.year === 2027));
  assert.equal(holiday(new Date(2026, 11, 25, 23, 59)).newYear, false);
  assert.equal(holiday(new Date(2026, 11, 26)).newYear, true);
  assert.equal(holiday(new Date(2027, 0, 1)).newYear, true);
});

test('a decoração fica inativa fora do período de festas', () => {
  assert.equal(holiday(new Date(2026, 10, 30, 23, 59)), null);
  assert.equal(holiday(new Date(2027, 0, 7)), null);
  assert.equal(holiday(new Date(2027, 6, 1)), null);
});
