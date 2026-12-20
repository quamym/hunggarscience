import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildGuardianConsentPublicPayload,
  buildGuardianConsentUserUpdate,
  evaluateGuardianTokenAccess,
  resolveAuthCallbackDecision,
  resolveStudentPageRedirect,
  validateOnboardingSubmitAccountStatus,
} from '../src/lib/studentAccessCore.ts';
import { isAtGateBoundaryForWeeklyTarget } from '../src/lib/weeklyTargetCore.ts';
import { CURRENT_WAIVER_VERSION } from '../src/lib/waivers.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const AIRGAP_FORBIDDEN_PATTERNS = [
  /@google\.com/i,
  /\bgo\/[a-z0-9_-]+/i,
  /\bb\/\d{5,}/i,
  /\bmoma\b/i,
  /\bgoogle3\b/i,
  /\bcorpagent\b/i,
  /\bdragonlance\b/i,
  /\bliam\b/i,
  /\bzela\b/i,
  /\bzella\b/i,
  /\btimothy\b/i,
  /\boppert\b/i,
  /\blaird\b/i,
  /\bpersson\b/i,
  /\bcornwell\b/i,
  /\bjablonsky\b/i,
  /\bgonyier\b/i,
];

test('validateOnboardingSubmitAccountStatus rejects SUSPENDED, PAUSED, and ACTIVE with 403', () => {
  for (const blocked of ['SUSPENDED', 'PAUSED', 'ACTIVE']) {
    const res = validateOnboardingSubmitAccountStatus(blocked);
    assert.equal(res.ok, false, `Expected ${blocked} to be rejected`);
    if (!res.ok) {
      assert.equal(res.status, 403);
      assert.equal(res.code, blocked);
    }
  }

  for (const allowed of ['INVITED', 'ONBOARDING_PENDING', 'GUARDIAN_PENDING']) {
    const res = validateOnboardingSubmitAccountStatus(allowed);
    assert.equal(res.ok, true, `Expected ${allowed} to be allowed`);
  }
});

test('evaluateGuardianTokenAccess enforces token_expires_at unconditionally and blocks signed/override POST replay', () => {
  const nowMs = Date.parse('2026-12-18T12:00:00.000Z');
  const futureIso = '2026-12-25T12:00:00.000Z';
  const pastIso = '2026-12-10T12:00:00.000Z';

  // Expired token MUST fail on GET & POST even if signed_at is already populated
  for (const signedAt of [null, '2026-12-09T12:00:00.000Z']) {
    for (const mode of ['GET', 'POST'] as const) {
      const expired = evaluateGuardianTokenAccess(
        { token_expires_at: pastIso, signed_at: signedAt, shifu_override_verified: false },
        mode,
        nowMs
      );
      assert.equal(expired.ok, false);
      if (!expired.ok) {
        assert.equal(expired.status, 403);
        assert.equal(expired.code, 'GUARDIAN_TOKEN_EXPIRED');
      }
    }
  }

  // Unexpired signed token allows GET (confirmation view) but rejects POST replay with 409
  assert.equal(
    evaluateGuardianTokenAccess(
      { token_expires_at: futureIso, signed_at: '2026-12-17T10:00:00.000Z', shifu_override_verified: false },
      'GET',
      nowMs
    ).ok,
    true
  );
  const signedPost = evaluateGuardianTokenAccess(
    { token_expires_at: futureIso, signed_at: '2026-12-17T10:00:00.000Z', shifu_override_verified: false },
    'POST',
    nowMs
  );
  assert.equal(signedPost.ok, false);
  if (!signedPost.ok) assert.equal(signedPost.status, 409);

  // Shifu override verified also blocks POST replay with 409
  const overridePost = evaluateGuardianTokenAccess(
    { token_expires_at: futureIso, signed_at: null, shifu_override_verified: true },
    'POST',
    nowMs
  );
  assert.equal(overridePost.ok, false);
  if (!overridePost.ok) assert.equal(overridePost.status, 409);

  // Fresh unexpired unsigned token succeeds on GET & POST
  assert.equal(
    evaluateGuardianTokenAccess(
      { token_expires_at: futureIso, signed_at: null, shifu_override_verified: false },
      'POST',
      nowMs
    ).ok,
    true
  );
});

test('buildGuardianConsentPublicPayload omits internal IDs pre-sign and redacts PII post-sign/override', () => {
  const rawRecord = {
    id: 'consent-uuid-secret',
    guardian_name: 'Pat Guardian',
    guardian_email: 'guardian@example.com',
    allow_cohort_feed: false,
    allow_challenge_mode: true,
    signed_at: null,
    shifu_override_verified: false,
    users: {
      id: 'minor-uuid-secret',
      display_name: 'Minor Student',
      weekly_streak_count: 4,
      weekly_target_sessions: 3,
      account_status: 'GUARDIAN_PENDING',
    },
  };

  const preSign = buildGuardianConsentPublicPayload(rawRecord);
  assert.equal('id' in preSign, false);
  assert.equal(preSign.guardian_name, 'Pat Guardian');
  assert.equal(preSign.guardian_email, 'guardian@example.com');
  assert.equal(preSign.allow_cohort_feed, false);
  assert.equal(preSign.allow_challenge_mode, true);
  assert.equal(preSign.signed_at, null);
  assert.equal(preSign.shifu_override_verified, false);
  assert.ok(preSign.minor);
  assert.equal('id' in preSign.minor, false);
  assert.deepEqual(preSign.minor, {
    display_name: 'Minor Student',
    weekly_streak_count: 4,
    weekly_target_sessions: 3,
    account_status: 'GUARDIAN_PENDING',
  });

  // Post-sign and Shifu-override MUST withhold guardian_name, guardian_email, minor.display_name, and all IDs
  for (const variant of [
    { signed_at: '2026-12-19T12:00:00.000Z', shifu_override_verified: false },
    { signed_at: null, shifu_override_verified: true },
  ]) {
    const postSign = buildGuardianConsentPublicPayload({
      ...rawRecord,
      ...variant,
      users: [{ ...rawRecord.users, account_status: 'ACTIVE' }],
    });
    assert.equal('id' in postSign, false);
    assert.equal('guardian_name' in postSign, false);
    assert.equal('guardian_email' in postSign, false);
    assert.equal(postSign.signed_at, variant.signed_at);
    assert.equal(postSign.shifu_override_verified, variant.shifu_override_verified);
    assert.equal(postSign.allow_cohort_feed, false);
    assert.equal(postSign.allow_challenge_mode, true);
    assert.ok(postSign.minor);
    assert.equal('id' in postSign.minor, false);
    assert.equal('display_name' in postSign.minor, false);
    assert.equal('weekly_streak_count' in postSign.minor, false);
    assert.equal('weekly_target_sessions' in postSign.minor, false);
    assert.deepEqual(postSign.minor, { account_status: 'ACTIVE' });
  }
});

test('buildGuardianConsentUserUpdate only activates GUARDIAN_PENDING and preserves adult unlocks', () => {
  const pendingMinor = buildGuardianConsentUserUpdate(
    {
      account_status: 'GUARDIAN_PENDING',
      is_minor: true,
      blue_sash_locked: true,
      default_upload_visibility: 'PRIVATE_1_TO_1',
      cohort_feed_allowed: false,
      challenge_mode_allowed: false,
    },
    { allowCohortFeed: true, allowChallengeMode: false }
  );
  assert.deepEqual(pendingMinor, {
    account_status: 'ACTIVE',
    cohort_feed_allowed: true,
    challenge_mode_allowed: false,
    default_upload_visibility: 'PRIVATE_1_TO_1',
    blue_sash_locked: true,
  });

  // PAUSED or SUSPENDED accounts must NOT be reactivated to ACTIVE
  const pausedMinor = buildGuardianConsentUserUpdate(
    {
      account_status: 'PAUSED',
      is_minor: true,
      blue_sash_locked: true,
      default_upload_visibility: 'PRIVATE_1_TO_1',
      cohort_feed_allowed: false,
      challenge_mode_allowed: false,
    },
    { allowCohortFeed: false, allowChallengeMode: true }
  );
  assert.equal(pausedMinor.account_status, 'PAUSED');

  // Already-unlocked adult (!is_minor) must NOT have blue_sash_locked or visibility overwritten
  const unlockedAdult = buildGuardianConsentUserUpdate(
    {
      account_status: 'ACTIVE',
      is_minor: false,
      blue_sash_locked: false,
      default_upload_visibility: 'SHARED_COHORT',
      cohort_feed_allowed: true,
      challenge_mode_allowed: true,
    },
    { allowCohortFeed: false, allowChallengeMode: false }
  );
  assert.deepEqual(unlockedAdult, {
    account_status: 'ACTIVE',
    cohort_feed_allowed: true,
    challenge_mode_allowed: true,
    default_upload_visibility: 'SHARED_COHORT',
    blue_sash_locked: false,
  });
});

test('resolveStudentPageRedirect and resolveAuthCallbackDecision block SUSPENDED and enforce waiver currency', () => {
  const routes = [
    { path: '/app/today', allowPaused: true, checkWelcome: true },
    { path: '/app/book', allowPaused: true, checkWelcome: true },
    { path: '/app/ask', allowPaused: true, checkWelcome: false },
    { path: '/app/curriculum', allowPaused: true, checkWelcome: false },
    { path: '/app/gate/g1', allowPaused: false, checkWelcome: false },
    { path: '/app/workout/s1', allowPaused: false, checkWelcome: false },
    { path: '/app/welcome', allowPaused: true, checkWelcome: false },
  ];

  // Unauthenticated redirects to /login?next=...
  assert.equal(
    resolveStudentPageRedirect(null, { currentPath: '/app/curriculum' }),
    '/login?next=%2Fapp%2Fcurriculum'
  );

  // SUSPENDED is ALWAYS blocked to /login?error=... even with valid waiver version
  for (const r of routes) {
    const target = resolveStudentPageRedirect(
      {
        role: 'STUDENT',
        account_status: 'SUSPENDED',
        signed_waiver_version: CURRENT_WAIVER_VERSION,
        has_seen_welcome_video: true,
      },
      { currentPath: r.path, allowPaused: r.allowPaused, checkWelcome: r.checkWelcome }
    );
    assert.ok(target?.startsWith('/login?error='), `Expected /login?error= on ${r.path}, got ${target}`);
  }

  // Stale signed_waiver_version ALWAYS redirects to /onboarding/waivers
  for (const r of routes) {
    const target = resolveStudentPageRedirect(
      {
        role: 'STUDENT',
        account_status: 'ACTIVE',
        signed_waiver_version: 'v0.9',
        has_seen_welcome_video: true,
      },
      { currentPath: r.path, allowPaused: r.allowPaused, checkWelcome: r.checkWelcome }
    );
    assert.equal(target, '/onboarding/waivers', `Expected waiver redirect on ${r.path}`);
  }

  // PAUSED is allowed on dashboard/book/ask/curriculum/welcome, redirected to /app/today on gate/workout
  assert.equal(
    resolveStudentPageRedirect(
      {
        role: 'STUDENT',
        account_status: 'PAUSED',
        signed_waiver_version: CURRENT_WAIVER_VERSION,
        has_seen_welcome_video: true,
      },
      { currentPath: '/app/curriculum', allowPaused: true, checkWelcome: false }
    ),
    null
  );
  assert.equal(
    resolveStudentPageRedirect(
      {
        role: 'STUDENT',
        account_status: 'PAUSED',
        signed_waiver_version: CURRENT_WAIVER_VERSION,
        has_seen_welcome_video: true,
      },
      { currentPath: '/app/workout/s1', allowPaused: false, checkWelcome: false }
    ),
    '/app/today'
  );

  // Auth callback signs out SUSPENDED regardless of safeNext
  const suspendedCb = resolveAuthCallbackDecision(
    {
      role: 'STUDENT',
      account_status: 'SUSPENDED',
      signed_waiver_version: CURRENT_WAIVER_VERSION,
      has_seen_welcome_video: true,
    },
    '/app/book'
  );
  assert.equal(suspendedCb.action, 'signout_suspended');
  assert.ok(suspendedCb.redirectPath.startsWith('/login?error='));

  // Auth callback redirects stale waiver students to /onboarding/waivers
  assert.deepEqual(
    resolveAuthCallbackDecision(
      {
        role: 'STUDENT',
        account_status: 'ACTIVE',
        signed_waiver_version: null,
        has_seen_welcome_video: false,
      },
      '/app/curriculum'
    ),
    { action: 'redirect', redirectPath: '/onboarding/waivers' }
  );
});

test('isAtGateBoundaryForWeeklyTarget unlocks Gate 1 start and Gates 2–5 boundaries and locks mid-gate', () => {
  const gates = [
    { id: 'g1', gate_number: 1, unlock_after_lesson_number: 0 },
    { id: 'g2', gate_number: 2, unlock_after_lesson_number: 5 },
    { id: 'g3', gate_number: 3, unlock_after_lesson_number: 11 },
    { id: 'g4', gate_number: 4, unlock_after_lesson_number: 17 },
    { id: 'g5', gate_number: 5, unlock_after_lesson_number: 24 },
  ];

  // Gate 1 boundary: Lesson 1 unlocked, Lesson 2 locked
  assert.equal(
    isAtGateBoundaryForWeeklyTarget({
      enrollment: { current_gate_number: 1, current_lesson_number: 1 },
      currentGate: gates[0],
      prevGate: null,
      hasPrevGatePass: false,
    }),
    true
  );
  assert.equal(
    isAtGateBoundaryForWeeklyTarget({
      enrollment: { current_gate_number: 1, current_lesson_number: 2 },
      currentGate: gates[0],
      prevGate: null,
      hasPrevGatePass: false,
    }),
    false
  );

  // Gates 2–5 boundaries: unlocked at unlock_after_lesson_number + 1 when prevGate has PASS
  for (let i = 1; i < gates.length; i += 1) {
    const cur = gates[i];
    const prev = gates[i - 1];
    const boundaryLesson = cur.unlock_after_lesson_number + 1;

    assert.equal(
      isAtGateBoundaryForWeeklyTarget({
        enrollment: { current_gate_number: cur.gate_number, current_lesson_number: boundaryLesson },
        currentGate: cur,
        prevGate: prev,
        hasPrevGatePass: true,
      }),
      true,
      `Expected Gate ${cur.gate_number} Lesson ${boundaryLesson} boundary unlocked`
    );

    // Mid-gate (1 lesson later) must be locked
    assert.equal(
      isAtGateBoundaryForWeeklyTarget({
        enrollment: { current_gate_number: cur.gate_number, current_lesson_number: boundaryLesson + 1 },
        currentGate: cur,
        prevGate: prev,
        hasPrevGatePass: true,
      }),
      false,
      `Expected Gate ${cur.gate_number} Lesson ${boundaryLesson + 1} locked`
    );

    // Missing PASS on prevGate must be locked even at boundary lesson
    assert.equal(
      isAtGateBoundaryForWeeklyTarget({
        enrollment: { current_gate_number: cur.gate_number, current_lesson_number: boundaryLesson },
        currentGate: cur,
        prevGate: prev,
        hasPrevGatePass: false,
      }),
      false,
      `Expected Gate ${cur.gate_number} locked without prevGate PASS`
    );
  }
});

test('Spec 1 & Spec 2 routes and pages wire shared guards and pass SOP-08 airgap', () => {
  const files = [
    'src/lib/studentAccessCore.ts',
    'src/lib/studentPageGuard.ts',
    'src/lib/weeklyTargetCore.ts',
    'src/app/api/onboarding/submit/route.ts',
    'src/app/api/guardian/[token]/route.ts',
    'src/app/guardian/[token]/page.tsx',
    'src/components/OnboardingWaiversClient.tsx',
    'src/app/api/settings/weekly-target/route.ts',
    'src/app/auth/callback/route.ts',
    'src/app/app/today/page.tsx',
    'src/app/app/book/page.tsx',
    'src/app/app/ask/page.tsx',
    'src/app/app/curriculum/page.tsx',
    'src/app/app/gate/[gateId]/page.tsx',
    'src/app/app/workout/[sessionId]/page.tsx',
    'src/app/app/welcome/page.tsx',
    'src/app/onboarding/waivers/page.tsx',
    'src/app/not-found.tsx',
    'src/app/layout.tsx',
    'src/app/robots.ts',
    'next.config.ts',
  ];

  for (const rel of files) {
    const src = readFileSync(resolve(repoRoot, rel), 'utf8');
    for (const pattern of AIRGAP_FORBIDDEN_PATTERNS) {
      assert.doesNotMatch(src, pattern, `Airgap violation in ${rel}: ${pattern}`);
    }
  }

  const onboardingSrc = readFileSync(
    resolve(repoRoot, 'src/app/api/onboarding/submit/route.ts'),
    'utf8'
  );
  assert.match(onboardingSrc, /validateOnboardingSubmitAccountStatus/);
  assert.match(onboardingSrc, /\.order\('created_at',\s*\{\s*ascending:\s*false\s*\}\)/);
  assert.match(onboardingSrc, /\.update\(guardianPayload\)/);

  const guardianSrc = readFileSync(
    resolve(repoRoot, 'src/app/api/guardian/[token]/route.ts'),
    'utf8'
  );
  assert.match(guardianSrc, /evaluateGuardianTokenAccess/);
  assert.match(guardianSrc, /buildGuardianConsentPublicPayload/);
  assert.match(guardianSrc, /buildGuardianConsentUserUpdate/);
  assert.match(guardianSrc, /no-store, max-age=0/);
  assert.match(guardianSrc, /no-referrer/);
  assert.match(guardianSrc, /noindex, nofollow/);
  assert.match(guardianSrc, /\.is\('signed_at',\s*null\)/);
  assert.doesNotMatch(guardianSrc, /!consent\.signed_at\s*&&/);

  const weeklySrc = readFileSync(
    resolve(repoRoot, 'src/app/api/settings/weekly-target/route.ts'),
    'utf8'
  );
  assert.match(weeklySrc, /isAtGateBoundaryForWeeklyTarget/);
  assert.match(weeklySrc, /currentGate/);
  assert.match(weeklySrc, /prevGate/);

  for (const pagePath of [
    'src/app/app/today/page.tsx',
    'src/app/app/book/page.tsx',
    'src/app/app/ask/page.tsx',
    'src/app/app/curriculum/page.tsx',
    'src/app/app/gate/[gateId]/page.tsx',
    'src/app/app/workout/[sessionId]/page.tsx',
  ]) {
    const src = readFileSync(resolve(repoRoot, pagePath), 'utf8');
    assert.match(src, /requireStudentPageAccess/, `Expected shared guard in ${pagePath}`);
  }
});
