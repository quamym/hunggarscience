import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  calculateAgeFromDob,
  validateShifuAge18Unlock,
  validateStudentAge18Confirmation,
} from '../src/lib/compliance/age18.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

test('calculateAgeFromDob handles exact 18th birthday and leap-year DOB boundaries', () => {
  // Day before 18th birthday
  assert.equal(calculateAgeFromDob('2008-12-02', new Date('2026-12-01T23:59:59Z')), 17);
  // Exact 18th birthday
  assert.equal(calculateAgeFromDob('2008-12-02', new Date('2026-12-02T00:00:00Z')), 18);
  // Leap-year DOB (2008-02-29) on non-leap year 2026
  assert.equal(calculateAgeFromDob('2008-02-29', new Date('2026-02-28T12:00:00Z')), 17);
  assert.equal(calculateAgeFromDob('2008-02-29', new Date('2026-03-01T00:00:00Z')), 18);
  assert.throws(() => calculateAgeFromDob('12/02/2008'), /Invalid date_of_birth format/);
});

test('validateStudentAge18Confirmation rejects under-18, missing DOB, and already-adult accounts', () => {
  const ref = new Date('2026-12-02T12:00:00.000Z');

  const under18 = validateStudentAge18Confirmation(
    {
      date_of_birth: '2009-05-10',
      is_minor: true,
      age_18_student_confirmed_at: null,
    },
    ref
  );
  assert.equal(under18.ok, false);
  if (!under18.ok) {
    assert.equal(under18.status, 400);
    assert.equal(under18.code, 'UNDER_18_INELIGIBLE');
  }

  const missingDob = validateStudentAge18Confirmation(
    {
      date_of_birth: null,
      is_minor: true,
      age_18_student_confirmed_at: null,
    },
    ref
  );
  assert.equal(missingDob.ok, false);
  if (!missingDob.ok) {
    assert.equal(missingDob.status, 400);
    assert.equal(missingDob.code, 'DOB_MISSING');
  }

  const alreadyAdult = validateStudentAge18Confirmation(
    {
      date_of_birth: '2000-01-15',
      is_minor: false,
      age_18_student_confirmed_at: null,
    },
    ref
  );
  assert.equal(alreadyAdult.ok, false);
  if (!alreadyAdult.ok) {
    assert.equal(alreadyAdult.status, 409);
    assert.equal(alreadyAdult.code, 'ALREADY_ADULT');
  }
});

test('validateStudentAge18Confirmation succeeds for 18+ minor and is idempotent on repeat calls', () => {
  const ref = new Date('2026-12-02T12:00:00.000Z');

  const first = validateStudentAge18Confirmation(
    {
      date_of_birth: '2008-12-02',
      is_minor: true,
      age_18_student_confirmed_at: null,
    },
    ref
  );
  assert.deepEqual(first, {
    ok: true,
    alreadyConfirmed: false,
    effectiveConfirmedAt: '2026-12-02T12:00:00.000Z',
    age: 18,
  });

  const existingTimestamp = '2026-12-02T09:30:00.000Z';
  const second = validateStudentAge18Confirmation(
    {
      date_of_birth: '2008-12-02',
      is_minor: true,
      age_18_student_confirmed_at: existingTimestamp,
    },
    ref
  );
  assert.deepEqual(second, {
    ok: true,
    alreadyConfirmed: true,
    effectiveConfirmedAt: existingTimestamp,
    age: 18,
  });
});

test('validateShifuAge18Unlock enforces under-18 block, student confirmation gate (409), and dual-confirmed unlock', () => {
  const ref = new Date('2026-12-02T12:00:00.000Z');

  // 1. Under-18 rejected even if somehow flagged
  const under18 = validateShifuAge18Unlock(
    {
      date_of_birth: '2009-01-01',
      is_minor: true,
      age_18_student_confirmed_at: '2026-12-01T10:00:00.000Z',
    },
    ref
  );
  assert.equal(under18.ok, false);
  if (!under18.ok) {
    assert.equal(under18.status, 400);
    assert.equal(under18.code, 'UNDER_18_INELIGIBLE');
  }

  // 2. 18+ WITHOUT student confirmation blocked with 409 AGE_18_STUDENT_CONFIRM_REQUIRED
  const unconfirmed = validateShifuAge18Unlock(
    {
      date_of_birth: '2008-06-15',
      is_minor: true,
      age_18_student_confirmed_at: null,
    },
    ref
  );
  assert.equal(unconfirmed.ok, false);
  if (!unconfirmed.ok) {
    assert.equal(unconfirmed.status, 409);
    assert.equal(unconfirmed.code, 'AGE_18_STUDENT_CONFIRM_REQUIRED');
  }

  // 3. 18+ WITH student confirmation allowed to unlock
  const ready = validateShifuAge18Unlock(
    {
      date_of_birth: '2008-06-15',
      is_minor: true,
      age_18_student_confirmed_at: '2026-12-01T18:00:00.000Z',
    },
    ref
  );
  assert.deepEqual(ready, {
    ok: true,
    age: 18,
    studentConfirmedAt: '2026-12-01T18:00:00.000Z',
  });

  // 4. Already unlocked adult rejected cleanly
  const alreadyAdult = validateShifuAge18Unlock(
    {
      date_of_birth: '2005-06-15',
      is_minor: false,
      age_18_student_confirmed_at: '2026-06-15T18:00:00.000Z',
    },
    ref
  );
  assert.equal(alreadyAdult.ok, false);
  if (!alreadyAdult.ok) {
    assert.equal(alreadyAdult.status, 409);
    assert.equal(alreadyAdult.code, 'ALREADY_ADULT');
  }
});

test('age-18 endpoints and README migrations/audio paths stay aligned', () => {
  const confirmRoute = readFileSync(
    resolve(repoRoot, 'src/app/api/settings/age-18-confirm/route.ts'),
    'utf8'
  );
  assert.ok(confirmRoute.includes('requireActiveStudent'));
  assert.ok(confirmRoute.includes('validateStudentAge18Confirmation'));
  assert.ok(confirmRoute.includes('AGE_18_STUDENT_CONFIRMED'));

  const guardianVerifyRoute = readFileSync(
    resolve(repoRoot, 'src/app/api/admin/users/[id]/guardian-verify/route.ts'),
    'utf8'
  );
  assert.ok(guardianVerifyRoute.includes('validateShifuAge18Unlock'));
  assert.ok(guardianVerifyRoute.includes('age_18_student_confirmed_at'));

  const readme = readFileSync(resolve(repoRoot, 'README.md'), 'utf8');
  assert.ok(readme.includes('3. `supabase/migrations/003_ask_tabletop.sql`'));
  assert.ok(readme.includes('`audio/vol-1/`'));
  assert.equal(readme.includes('audio/no-sash/'), false);
});
