import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateWeeklyRollover,
  getLocalWeekStartIso,
  getWeekKey,
  isSessionStreakEligible,
} from '../src/engine/streakRules.ts';

test('getLocalWeekStartIso handles Monday 00:00 boundaries, DST, and global timezones', () => {
  // Sunday 2026-11-29 23:30 America/Chicago (CST UTC-6) == 2026-11-30 05:30Z -> still prior week Mon 2026-11-23
  assert.equal(
    getLocalWeekStartIso('2026-11-30T05:30:00Z', 'America/Chicago'),
    '2026-11-23',
  );

  // Monday 2026-11-30 00:05 America/Chicago == 2026-11-30 06:05Z -> new week Mon 2026-11-30
  assert.equal(
    getLocalWeekStartIso('2026-11-30T06:05:00Z', 'America/Chicago'),
    '2026-11-30',
  );

  // DST Spring Forward week in America/Chicago (Sun 2026-03-08 02:00 jumps to 03:00 CDT)
  assert.equal(
    getLocalWeekStartIso('2026-03-09T04:30:00Z', 'America/Chicago'), // Sun 23:30 CDT
    '2026-03-02',
  );
  assert.equal(
    getLocalWeekStartIso('2026-03-09T05:15:00Z', 'America/Chicago'), // Mon 00:15 CDT
    '2026-03-09',
  );

  // Far-east TZ (Pacific/Auckland UTC+13) already Monday morning while UTC is Sunday
  assert.equal(
    getLocalWeekStartIso('2026-11-29T12:00:00Z', 'Pacific/Auckland'),
    '2026-11-30',
  );
});

test('getWeekKey computes accurate ISO-8601 week keys including year boundaries', () => {
  assert.equal(getWeekKey('2026-11-30'), '2026-W49');
  assert.equal(getWeekKey('2026-01-05'), '2026-W02');
  // Monday 2024-12-30 contains Thursday 2025-01-02 -> ISO week 2025-W01
  assert.equal(getWeekKey('2024-12-30'), '2025-W01');
  // Monday 2020-12-28 -> ISO week 2020-W53
  assert.equal(getWeekKey('2020-12-28'), '2020-W53');
});

test('isSessionStreakEligible enforces >= 75% phase completion threshold', () => {
  assert.equal(isSessionStreakEligible(0, 4), false);
  assert.equal(isSessionStreakEligible(2, 4), false); // 50%
  assert.equal(isSessionStreakEligible(5, 7), false); // 71.4%
  assert.equal(isSessionStreakEligible(3, 4), true); // 75.0%
  assert.equal(isSessionStreakEligible(6, 7), true); // 85.7%
  assert.equal(isSessionStreakEligible(7, 7), true); // 100%
  assert.equal(isSessionStreakEligible(3, 0), false);
});

test('evaluateWeeklyRollover handles INCREMENTED, RESET, and PAUSED_FROZEN', () => {
  assert.deepEqual(
    evaluateWeeklyRollover({
      currentStreak: 4,
      weeklyTarget: 3,
      eligibleSessionsCount: 3,
      hadPausedDayInWeek: false,
    }),
    { nextStreak: 5, outcome: 'INCREMENTED' },
  );

  assert.deepEqual(
    evaluateWeeklyRollover({
      currentStreak: 4,
      weeklyTarget: 3,
      eligibleSessionsCount: 2,
      hadPausedDayInWeek: false,
    }),
    { nextStreak: 0, outcome: 'RESET' },
  );

  assert.deepEqual(
    evaluateWeeklyRollover({
      currentStreak: 4,
      weeklyTarget: 3,
      eligibleSessionsCount: 0,
      hadPausedDayInWeek: true,
    }),
    { nextStreak: 4, outcome: 'PAUSED_FROZEN' },
  );
});
