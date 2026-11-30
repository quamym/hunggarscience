const WEEKDAY_TO_OFFSET: Record<string, number> = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatUtcDateIso(utcMs: number): string {
  const d = new Date(utcMs);
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

/**
 * Computes the local Monday date (YYYY-MM-DD) for the week containing `nowUtc`
 * inside `timezoneIana`, using pure calendar extraction to avoid DST hour drift.
 */
export function getLocalWeekStartIso(nowUtc: string, timezoneIana: string): string {
  const instant = new Date(nowUtc);
  if (Number.isNaN(instant.getTime())) {
    throw new Error(`Invalid UTC timestamp: ${nowUtc}`);
  }

  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone: timezoneIana,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
  });

  const parts = formatter.formatToParts(instant);
  const partMap: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      partMap[part.type] = part.value;
    }
  }

  const year = Number(partMap.year);
  const month = Number(partMap.month);
  const day = Number(partMap.day);
  const weekday = partMap.weekday ?? 'Mon';
  const offsetDays = WEEKDAY_TO_OFFSET[weekday];

  if (offsetDays === undefined || Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) {
    throw new Error(`Failed to resolve local week start for TZ=${timezoneIana}`);
  }

  const localDayUtcMs = Date.UTC(year, month - 1, day);
  const mondayUtcMs = localDayUtcMs - offsetDays * 86_400_000;
  return formatUtcDateIso(mondayUtcMs);
}

/**
 * Converts a local Monday ISO date (`YYYY-MM-DD`) to its ISO-8601 week key (`YYYY-Www`).
 */
export function getWeekKey(localWeekStartIso: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(localWeekStartIso);
  if (!match) {
    throw new Error(`Invalid localWeekStartIso format: ${localWeekStartIso}`);
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  // Thursday of the target ISO week determines the ISO week-year.
  const mondayMs = Date.UTC(year, month - 1, day);
  const thursday = new Date(mondayMs + 3 * 86_400_000);
  const isoYear = thursday.getUTCFullYear();

  const jan4 = new Date(Date.UTC(isoYear, 0, 4));
  const jan4IsoDow = ((jan4.getUTCDay() + 6) % 7) + 1; // Mon=1..Sun=7
  const week1MondayMs = jan4.getTime() - (jan4IsoDow - 1) * 86_400_000;

  const weekNum = Math.floor((mondayMs - week1MondayMs) / (7 * 86_400_000)) + 1;
  return `${isoYear}-W${pad2(weekNum)}`;
}

/**
 * A workout grants weekly streak + Merzenich spiral credit when >= 75% of
 * scheduled phases are completed.
 */
export function isSessionStreakEligible(
  completedPhases: number,
  totalPhases: number,
): boolean {
  if (totalPhases <= 0 || completedPhases < 0) {
    return false;
  }
  return completedPhases / totalPhases >= 0.75;
}

export function evaluateWeeklyRollover(params: {
  currentStreak: number;
  weeklyTarget: number;
  eligibleSessionsCount: number;
  hadPausedDayInWeek: boolean;
}): { nextStreak: number; outcome: 'INCREMENTED' | 'RESET' | 'PAUSED_FROZEN' } {
  if (params.hadPausedDayInWeek) {
    return {
      nextStreak: params.currentStreak,
      outcome: 'PAUSED_FROZEN',
    };
  }

  if (params.eligibleSessionsCount >= params.weeklyTarget) {
    return {
      nextStreak: params.currentStreak + 1,
      outcome: 'INCREMENTED',
    };
  }

  return {
    nextStreak: 0,
    outcome: 'RESET',
  };
}
