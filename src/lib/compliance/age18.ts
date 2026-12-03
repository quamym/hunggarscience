export const ADULT_AGE_THRESHOLD = 18;

export interface Age18StudentState {
  date_of_birth: string | null;
  is_minor: boolean;
  age_18_student_confirmed_at: string | null;
}

export type StudentAge18ConfirmResult =
  | {
      ok: true;
      alreadyConfirmed: boolean;
      effectiveConfirmedAt: string;
      age: number;
    }
  | {
      ok: false;
      status: 400 | 409;
      code: 'ALREADY_ADULT' | 'DOB_MISSING' | 'DOB_INVALID' | 'UNDER_18_INELIGIBLE';
      error: string;
    };

export type ShifuAge18UnlockResult =
  | {
      ok: true;
      age: number;
      studentConfirmedAt: string;
    }
  | {
      ok: false;
      status: 400 | 409;
      code:
        | 'DOB_MISSING'
        | 'DOB_INVALID'
        | 'UNDER_18_INELIGIBLE'
        | 'ALREADY_ADULT'
        | 'AGE_18_STUDENT_CONFIRM_REQUIRED';
      error: string;
    };

/**
 * Deterministic UTC calendar-date age calculation (handles leap years cleanly).
 */
export function calculateAgeFromDob(dobIso: string, referenceDate: Date = new Date()): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dobIso);
  if (!match) {
    throw new Error('Invalid date_of_birth format; expected YYYY-MM-DD');
  }

  const birthYear = Number(match[1]);
  const birthMonth = Number(match[2]);
  const birthDay = Number(match[3]);

  const refYear = referenceDate.getUTCFullYear();
  const refMonth = referenceDate.getUTCMonth() + 1;
  const refDay = referenceDate.getUTCDate();

  let age = refYear - birthYear;
  if (refMonth < birthMonth || (refMonth === birthMonth && refDay < birthDay)) {
    age -= 1;
  }
  return age;
}

function parseAgeOrError(
  dobIso: string | null,
  referenceDate: Date
):
  | { ok: true; age: number }
  | { ok: false; code: 'DOB_MISSING' | 'DOB_INVALID'; error: string } {
  if (!dobIso) {
    return {
      ok: false,
      code: 'DOB_MISSING',
      error: 'Date of birth is not recorded on this account.',
    };
  }
  try {
    return { ok: true, age: calculateAgeFromDob(dobIso, referenceDate) };
  } catch {
    return {
      ok: false,
      code: 'DOB_INVALID',
      error: 'Date of birth format is invalid; expected YYYY-MM-DD.',
    };
  }
}

/**
 * Validates step 1 of dual confirmation: student self-confirmation after reaching age 18.
 * Idempotent when `age_18_student_confirmed_at` is already populated.
 */
export function validateStudentAge18Confirmation(
  state: Age18StudentState,
  referenceDate: Date = new Date()
): StudentAge18ConfirmResult {
  if (!state.is_minor) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_ADULT',
      error: 'Account is already unlocked as an adult.',
    };
  }

  const parsedAge = parseAgeOrError(state.date_of_birth, referenceDate);
  if (!parsedAge.ok) {
    return {
      ok: false,
      status: 400,
      code: parsedAge.code,
      error: parsedAge.error,
    };
  }

  if (parsedAge.age < ADULT_AGE_THRESHOLD) {
    return {
      ok: false,
      status: 400,
      code: 'UNDER_18_INELIGIBLE',
      error: 'Student DOB has not yet reached age 18.',
    };
  }

  const existingConfirmedAt = state.age_18_student_confirmed_at?.trim() || null;
  if (existingConfirmedAt) {
    return {
      ok: true,
      alreadyConfirmed: true,
      effectiveConfirmedAt: existingConfirmedAt,
      age: parsedAge.age,
    };
  }

  return {
    ok: true,
    alreadyConfirmed: false,
    effectiveConfirmedAt: referenceDate.toISOString(),
    age: parsedAge.age,
  };
}

/**
 * Validates step 2 of dual confirmation: Shifu unlock requires DOB >= 18 AND
 * prior student self-confirmation (`age_18_student_confirmed_at`).
 */
export function validateShifuAge18Unlock(
  state: Age18StudentState,
  referenceDate: Date = new Date()
): ShifuAge18UnlockResult {
  const parsedAge = parseAgeOrError(state.date_of_birth, referenceDate);
  if (!parsedAge.ok) {
    return {
      ok: false,
      status: 400,
      code: parsedAge.code,
      error: parsedAge.error,
    };
  }

  if (parsedAge.age < ADULT_AGE_THRESHOLD) {
    return {
      ok: false,
      status: 400,
      code: 'UNDER_18_INELIGIBLE',
      error: 'Student DOB has not yet reached age 18.',
    };
  }

  if (!state.is_minor) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_ADULT',
      error: 'Student account is already unlocked as an adult.',
    };
  }

  const studentConfirmedAt = state.age_18_student_confirmed_at?.trim() || null;
  if (!studentConfirmedAt) {
    return {
      ok: false,
      status: 409,
      code: 'AGE_18_STUDENT_CONFIRM_REQUIRED',
      error:
        'Student must submit age-18 confirmation before Shifu can unlock adult account protections.',
    };
  }

  return {
    ok: true,
    age: parsedAge.age,
    studentConfirmedAt,
  };
}
