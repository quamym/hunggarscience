import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_CHECK_IN_STATE,
  normalizeCheckInState,
  toAvailableGear,
} from '../src/lib/workouts/checkInStorage.ts';
import {
  normalizeReviewFlags,
  removeReviewFlagInList,
  toggleReviewFlagInList,
} from '../src/lib/workouts/reviewFlags.ts';
import { shouldAdvanceLessonPointer } from '../src/lib/workouts/technique-progress.ts';
import {
  buildCoachingForBlock,
  enrichWorkoutForDisplay,
} from '../src/lib/workouts/workoutEnricher.ts';
import { buildWorkout } from '../src/engine/workoutBuilder.ts';
import { loadVol1SeedBundle } from '../src/lib/seedLoader.ts';
import type { WorkoutRequest } from '../src/engine/types.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const VOL1_CATALOG = loadVol1SeedBundle().techniques;

const AIRGAP_FORBIDDEN_PATTERNS = [
  /@google\.com/i,
  /\bgo\/[a-z0-9_-]+/i,
  /\bb\/\d{5,}/i,
  /\bmoma\b/i,
  /\bgoogle3\b/i,
  /\bcorpagent\b/i,
  /\bdragonlance\b/i,
];

test('Spec d8a631a1: persistent check-in helper, strict 400 generate schema, readiness UI & 4 Shifu warm-up questions', () => {
  assert.deepEqual(normalizeCheckInState(null), DEFAULT_CHECK_IN_STATE);
  const parsed = normalizeCheckInState({
    spaceTier: 'TIGHT',
    hasPartner: true,
    hasHeavyBag: false,
    sleepHours: 5.5,
    activeInjuries: ['KNEE', 'KNEE', 'INVALID_ZONE'],
    readinessTier: 'AMBER',
  });
  assert.equal(parsed.spaceTier, 'TIGHT');
  assert.equal(parsed.hasPartner, true);
  assert.equal(parsed.sleepHours, 5.5);
  assert.deepEqual(parsed.activeInjuries, ['KNEE']);
  assert.equal(parsed.readinessTier, 'AMBER');
  assert.deepEqual(toAvailableGear(parsed), ['NONE', 'WALL', 'TIMER_ONLY', 'PARTNER']);

  const genRoute = readFileSync(resolve(repoRoot, 'src/app/api/workouts/generate/route.ts'), 'utf8');
  assert.doesNotMatch(genRoute, /sleepHours:.*default\(/);
  assert.doesNotMatch(genRoute, /activeInjuries:[\s\S]{0,120}\.default\(/);
  assert.doesNotMatch(genRoute, /readinessTier:.*default\(/);
  assert.match(genRoute, /calculateAgeFromDob/);
  assert.match(genRoute, /reviewTechniqueCodes/);

  const launchBtn = readFileSync(
    resolve(repoRoot, 'src/components/LessonWorkoutLaunchButton.tsx'),
    'utf8',
  );
  assert.match(launchBtn, /loadSavedCheckIn/);
  assert.doesNotMatch(launchBtn, /sleepHours:\s*7\.5/);
  assert.doesNotMatch(launchBtn, /activeInjuries:\s*\[\]/);
  assert.match(launchBtn, /readinessTier:\s*liveCheckIn\.readinessTier/);

  const todaySrc = readFileSync(
    resolve(repoRoot, 'src/components/TodayDashboardClient.tsx'),
    'utf8',
  );
  assert.match(todaySrc, /Daily readiness tier/);
  assert.match(todaySrc, /saveCheckIn/);
  assert.match(todaySrc, /Review Session/);

  const warmupSrc = readFileSync(
    resolve(repoRoot, 'src/components/ShifuWarmupCheckInCard.tsx'),
    'utf8',
  );
  assert.match(warmupSrc, /1\. Sleep & Energy/);
  assert.match(warmupSrc, /2\. Joints & Pain Check/);
  assert.match(warmupSrc, /3\. Breath & Heart Rate Ease/);
  assert.match(warmupSrc, /4\. Bandwidth & Focus/);
  assert.match(warmupSrc, /Full Plan \(GREEN\)/);
  assert.match(warmupSrc, /Scale Down \(AMBER\)/);
  assert.match(warmupSrc, /Recovery Only \(RED\)/);
});

test('Spec 9365bec1: atomic IN_PROGRESS + user_id + completed_at null guard & 409 on swap update', () => {
  const routeSrc = readFileSync(
    resolve(repoRoot, 'src/app/api/workouts/[id]/complete/route.ts'),
    'utf8',
  );
  const swapSectionIdx = routeSrc.indexOf("if (parsed.data.action === 'swap')");
  const completeSectionIdx = routeSrc.indexOf('// Complete workout flow');
  assert.ok(swapSectionIdx > 0 && completeSectionIdx > swapSectionIdx);
  const swapSection = routeSrc.slice(swapSectionIdx, completeSectionIdx);

  assert.match(swapSection, /\.eq\('id',\s*sessionId\)/);
  assert.match(swapSection, /\.eq\('user_id',\s*user\.id\)/);
  assert.match(swapSection, /\.eq\('credit_status',\s*'IN_PROGRESS'\)/);
  assert.match(swapSection, /\.is\('completed_at',\s*null\)/);
  assert.match(swapSection, /\.select\('id'\)/);
  assert.match(swapSection, /\.maybeSingle\(\)/);
  assert.match(swapSection, /if \(!swappedSession\)[\s\S]{0,180}status:\s*409/);
});

test('Spec 5880cecc: strict LESSON advancement, CAS guard, real curriculum rows, review flags & anti-sprint dosage', () => {
  // Only LESSON matching currentLessonNum strictly below gateCapLesson advances
  assert.equal(
    shouldAdvanceLessonPointer({
      workoutType: 'LESSON',
      completedLessonNum: 3,
      currentLessonNum: 3,
      gateCapLesson: 5,
    }),
    true,
  );
  assert.equal(
    shouldAdvanceLessonPointer({
      workoutType: 'DYNAMIC_SPIRAL',
      completedLessonNum: undefined,
      currentLessonNum: 3,
      gateCapLesson: 5,
    }),
    false,
  );
  assert.equal(
    shouldAdvanceLessonPointer({
      workoutType: undefined,
      completedLessonNum: undefined,
      currentLessonNum: 3,
      gateCapLesson: 5,
    }),
    false,
  );
  assert.equal(
    shouldAdvanceLessonPointer({
      workoutType: 'LESSON',
      completedLessonNum: 2,
      currentLessonNum: 3,
      gateCapLesson: 5,
    }),
    false,
  );
  assert.equal(
    shouldAdvanceLessonPointer({
      workoutType: 'LESSON',
      completedLessonNum: 5,
      currentLessonNum: 5,
      gateCapLesson: 5,
    }),
    false,
  );

  const completeRoute = readFileSync(
    resolve(repoRoot, 'src/app/api/workouts/[id]/complete/route.ts'),
    'utf8',
  );
  assert.match(completeRoute, /shouldAdvanceLessonPointer\(/);
  assert.match(completeRoute, /\.eq\('current_lesson_number',\s*currentLessonNum\)/);

  const curriculumSrc = readFileSync(
    resolve(repoRoot, 'src/app/app/curriculum/page.tsx'),
    'utf8',
  );
  assert.match(curriculumSrc, /completedLessonSet\.has\(lesson\.lesson_number\)/);
  assert.doesNotMatch(curriculumSrc, /lesson\.lesson_number\s*<\s*currentLessonNum/);

  // Review flags helper
  assert.deepEqual(normalizeReviewFlags(['ns-03', ' NS-03 ', '', 'WS-01']), ['NS-03', 'WS-01']);
  assert.deepEqual(toggleReviewFlagInList(['NS-03'], 'ns-07'), ['NS-03', 'NS-07']);
  assert.deepEqual(toggleReviewFlagInList(['NS-03', 'NS-07'], 'NS-03'), ['NS-07']);
  assert.deepEqual(removeReviewFlagInList(['NS-03', 'NS-07'], 'ns-07'), ['NS-03']);

  // Review session prioritizes flagged codes while keeping explicit non-"Timed round" dosage
  const req: WorkoutRequest = {
    studentId: 'stu-review',
    durationMinutes: 60,
    trackMode: 'SINGLE_NO_SASH',
    unlockedTracks: ['VOL_1_NO_SASH'],
    workoutType: 'DYNAMIC_SPIRAL',
    reviewTechniqueCodes: ['NS-11', 'NS-29'],
    environment: { spaceTier: 'STANDARD', availableGear: ['NONE', 'WALL'], audioOnly: false },
    dailyCheckIn: { sleepHours: 7.5, activeInjuries: [], readinessTier: 'GREEN' },
    historyContext: { lastDaSamSingAtUtc: null, noSashLoopCursor: 0, spiralState: {} },
  };
  const reviewWkt = buildWorkout(req, VOL1_CATALOG, '2026-12-31T01:00:00Z');
  assert.equal(reviewWkt.briefing?.isReviewSession, true);
  assert.ok(reviewWkt.blocks.some((b) => b.techniqueId === 'NS-11'));
  assert.ok(reviewWkt.blocks.some((b) => b.techniqueId === 'NS-29'));
  for (const blk of reviewWkt.blocks) {
    assert.ok(blk.coaching);
    assert.doesNotMatch(blk.coaching.repsOrHoldLabel, /^Timed round$/i);
    assert.ok(blk.coaching.setsLabel.length > 0);
    assert.ok(blk.coaching.restLabel.length > 0);
    assert.ok(blk.coaching.tempoOrBreathLabel.length > 0);
  }

  // Unknown technique fallback & legacy "Timed round" hydration both avoid generic fallback
  const unknownCoaching = buildCoachingForBlock(
    {
      techniqueId: 'CUSTOM-99',
      phaseIndex: 3,
      cueSummary: ['Snap and retract cleanly.'],
      prescription: { cadenceNote: '' },
      targetSeconds: 180,
    },
    { durationMinutes: 60, hasPartner: false },
  );
  assert.doesNotMatch(unknownCoaching.repsOrHoldLabel, /^Timed round$/i);
  assert.match(unknownCoaching.repsOrHoldLabel, /90s\/set controlled reps/i);

  const rehydrated = enrichWorkoutForDisplay({
    ...reviewWkt,
    blocks: reviewWkt.blocks.map((b, i) =>
      i === 0 && b.coaching
        ? { ...b, coaching: { ...b.coaching, repsOrHoldLabel: 'Timed round' } }
        : b,
    ),
  });
  assert.doesNotMatch(rehydrated.blocks[0].coaching?.repsOrHoldLabel ?? '', /^Timed round$/i);
});

test('Spec b8a5d51f: aria-pressed/group on duration pills, auto-collapse on activeIndex>0 & beginner cap gloss', () => {
  const launchBtn = readFileSync(
    resolve(repoRoot, 'src/components/LessonWorkoutLaunchButton.tsx'),
    'utf8',
  );
  assert.match(launchBtn, /role="group"/);
  assert.match(launchBtn, /aria-label="Workout duration"/);
  assert.match(launchBtn, /aria-pressed=\{duration === min\}/);

  const playerSrc = readFileSync(
    resolve(repoRoot, 'src/components/WorkoutPlayerClient.tsx'),
    'utf8',
  );
  assert.match(playerSrc, /if \(saved\.activeIndex > 0\) setBriefingOpen\(false\)/);

  const cardSrc = readFileSync(
    resolve(repoRoot, 'src/components/WorkoutCoachingCard.tsx'),
    'utf8',
  );
  assert.match(cardSrc, /10 min hold cap/);
  assert.match(cardSrc, /bone rest/);
  assert.match(cardSrc, /Mark: Needs Review \(Not Proficient Yet\)/);
});

test('SOP-08 airgap check across newly added helper/component files', () => {
  for (const rel of [
    'src/lib/workouts/checkInStorage.ts',
    'src/lib/workouts/reviewFlags.ts',
    'src/components/ShifuWarmupCheckInCard.tsx',
    'tests/twoLawUpdates.test.ts',
  ]) {
    const src = readFileSync(resolve(repoRoot, rel), 'utf8');
    for (const pat of AIRGAP_FORBIDDEN_PATTERNS) {
      assert.doesNotMatch(src, pat, `Airgap violation in ${rel}: ${pat}`);
    }
  }
});
