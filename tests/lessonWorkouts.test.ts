import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GATE_LESSON_RANGES,
  LESSON_WORKOUTS,
  getAllLessonWorkouts,
  getGateCapLesson,
  getLessonWorkout,
  getLessonsForGate,
} from '../src/data/lessonWorkouts.ts';
import {
  TECHNIQUE_COACHING,
  getTechniqueCoaching,
} from '../src/data/techniqueCoaching.ts';
import {
  WORKOUT_SECTIONS,
  enrichWorkoutForDisplay,
} from '../src/lib/workouts/workoutEnricher.ts';
import {
  applyMinorPrescriptionCaps,
  buildLessonWorkout,
  buildWorkout,
  isUnder13Minor,
  resolveDrillSwap,
} from '../src/engine/workoutBuilder.ts';
import { loadVol1SeedBundle } from '../src/lib/seedLoader.ts';
import type { DurationMinutes, GeneratedWorkout, WorkoutRequest } from '../src/engine/types.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const seedBundle = loadVol1SeedBundle();
const VOL1_CATALOG = seedBundle.techniques;
const vol1Book = JSON.parse(readFileSync(resolve(repoRoot, 'src/data/vol1Book.json'), 'utf8')) as {
  chapters: Array<{ tabId: string; title: string }>;
};
const VALID_BOOK_TAB_IDS = new Set(vol1Book.chapters.map((c) => c.tabId));
const VALID_AUDIO_IDS = new Set(seedBundle.audioOverviews.overviews.map((o) => o.overview_id));

const BANNED_ABSOLUTE_SAFETY_RE =
  /100%\s*safe|zero\s+[^.\n]{0,60}\brisk|eliminate\s+(?:dynamic\s+)?(?:ACL|saccadic|fracture)/i;

const MANDARIN_LEAK_RE =
  /\b(Bao Quan Li|Qi Shen|Jie Di Li|Wu De|Taolu|Zuo Chan|Chaai Tek)\b/i;

const INTERNAL_WULF_WORD_RE =
  /\b(your|eyes|chest|heel|shoe|chin|shoulder|elbow|wrist|nose-line)\b/i;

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

function makeBaseReq(overrides: Partial<WorkoutRequest> = {}): WorkoutRequest {
  return {
    studentId: 'stu-lesson-test',
    durationMinutes: 60,
    trackMode: 'SINGLE_NO_SASH',
    unlockedTracks: ['VOL_1_NO_SASH'],
    workoutType: 'LESSON',
    lessonNumber: 1,
    isMinorStudent: false,
    environment: {
      spaceTier: 'STANDARD',
      availableGear: ['NONE', 'WALL', 'TIMER_ONLY'],
      audioOnly: false,
    },
    dailyCheckIn: {
      sleepHours: 7.5,
      activeInjuries: [],
      readinessTier: 'GREEN',
    },
    historyContext: {
      lastDaSamSingAtUtc: null,
      noSashLoopCursor: 0,
      spiralState: {},
    },
    ...overrides,
  };
}

test('All 30 Lesson Workouts cover Gates 1–5, <= 2 new concepts, valid book/audio refs, and Warm-Up + Closing', () => {
  assert.equal(LESSON_WORKOUTS.length, 30);
  assert.equal(getAllLessonWorkouts().length, 30);
  assert.deepEqual(
    LESSON_WORKOUTS.map((w) => w.lessonNumber),
    Array.from({ length: 30 }, (_, i) => i + 1),
  );

  assert.equal(getGateCapLesson(1), 5);
  assert.equal(getGateCapLesson(2), 11);
  assert.equal(getGateCapLesson(3), 17);
  assert.equal(getGateCapLesson(4), 24);
  assert.equal(getGateCapLesson(5), 30);
  assert.equal(getLessonsForGate(1).length, 5);
  assert.equal(getLessonsForGate(2).length, 6);
  assert.equal(getLessonsForGate(3).length, 6);
  assert.equal(getLessonsForGate(4).length, 7);
  assert.equal(getLessonsForGate(5).length, 6);

  const coveredTechniques = new Set<string>();
  const validTechIds = new Set(VOL1_CATALOG.map((t) => t.techniqueId));

  for (const w of LESSON_WORKOUTS) {
    assert.ok(w.newConceptCodes.length <= 2, `Workout #${w.lessonNumber} introduces > 2 new concepts`);
    const range = GATE_LESSON_RANGES[w.gateNumber];
    assert.ok(
      w.lessonNumber >= range.start && w.lessonNumber <= range.end,
      `Workout #${w.lessonNumber} outside Gate ${w.gateNumber} range`,
    );
    assert.ok(
      VALID_BOOK_TAB_IDS.has(w.knowledgeToIntroduce.bookTabId),
      `Workout #${w.lessonNumber} invalid bookTabId: ${w.knowledgeToIntroduce.bookTabId}`,
    );
    assert.ok(
      VALID_AUDIO_IDS.has(w.knowledgeToIntroduce.audioOverviewId),
      `Workout #${w.lessonNumber} invalid audioOverviewId: ${w.knowledgeToIntroduce.audioOverviewId}`,
    );
    assert.ok(w.knowledgeToIntroduce.newConceptsSummary.trim().length > 10);
    assert.ok(w.knowledgeToIntroduce.whyTodayMatters.trim().length > 10);
    assert.ok(w.closingChecklist.hansonWinPrompt.trim().length > 10);
    assert.ok(w.drills.some((dr) => dr.phaseIndex === 1), `Workout #${w.lessonNumber} missing Phase 1 Warm-Up`);
    assert.ok(w.drills.some((dr) => dr.phaseIndex === 7), `Workout #${w.lessonNumber} missing Phase 7 Closing`);

    for (const dr of w.drills) {
      assert.ok(validTechIds.has(dr.techniqueId), `Workout #${w.lessonNumber} unknown technique: ${dr.techniqueId}`);
      coveredTechniques.add(dr.techniqueId);
    }
    for (const code of w.newConceptCodes) {
      coveredTechniques.add(code);
    }
  }

  assert.equal(coveredTechniques.size, 36, `Expected 36/36 techniques covered across Workouts 1–30, got ${coveredTechniques.size}`);
  assert.equal(WORKOUT_SECTIONS.length, 4);
});

test('All 36 Technique Coaching entries match seed Wulf cues, <=10w external rule on flagged IDs, and solo adaptations', () => {
  const expectedIds = Array.from({ length: 36 }, (_, i) => `NS-${String(i + 1).padStart(2, '0')}`);
  assert.deepEqual(Object.keys(TECHNIQUE_COACHING).sort(), expectedIds);

  const seedById = new Map(VOL1_CATALOG.map((t) => [t.techniqueId, t]));
  const singleClauseFlagged = new Set([
    'NS-01', 'NS-04', 'NS-05', 'NS-13', 'NS-14', 'NS-15', 'NS-17', 'NS-29', 'NS-30', 'NS-32',
  ]);

  for (const code of expectedIds) {
    const spec = getTechniqueCoaching(code);
    assert.ok(spec, `Missing coaching spec for ${code}`);
    assert.ok(spec.howToSteps.length >= 3, `${code} needs >= 3 howToSteps`);
    assert.ok(spec.watchOutFor.length >= 1, `${code} needs >= 1 watchOutFor item`);

    const seedWulf = seedById
      .get(code)!
      .cueSummary.find((c) => c.startsWith('Wulf Cue:'))!
      .replace(/^Wulf Cue:\s*/, '')
      .trim();
    assert.equal(spec.wulfCue, seedWulf, `${code} wulfCue drifted from seed JSON`);

    const wulfWords = spec.wulfCue.trim().split(/\s+/).filter(Boolean);
    assert.ok(wulfWords.length > 0 && wulfWords.length <= 10, `${code} wulfCue word count out of bounds: "${spec.wulfCue}"`);
    if (singleClauseFlagged.has(code)) {
      assert.doesNotMatch(spec.wulfCue, /[;,]/, `${code} wulfCue must be single-clause: "${spec.wulfCue}"`);
      assert.doesNotMatch(spec.wulfCue, INTERNAL_WULF_WORD_RE, `${code} wulfCue has internal word: "${spec.wulfCue}"`);
    }

    if (spec.requiresPartnerByDefault || spec.requiresHeavyBagByDefault) {
      assert.ok(spec.soloAdaptation && spec.soloAdaptation.length > 15, `${code} missing soloAdaptation`);
    }
  }

  // Verify Dit Da hepatotoxicity & safety requirements on NS-36
  const ns36 = getTechniqueCoaching('NS-36')!;
  const ns36All = JSON.stringify(ns36);
  assert.match(ns36All, /Corydalis\/THP/i);
  assert.match(ns36All, /hepatotoxicity/i);
  assert.match(ns36All, /external intact skin only/i);
  assert.match(ns36All, /never ingest/i);
  assert.match(ns36All, /follow physician advice/i);
  assert.match(ns36All, /< ?18.*adult-supervised/i);
  assert.doesNotMatch(ns36All, /zero ice\/NSAIDs/i);
});

test('Exhaustive 360-run matrix: buildLessonWorkout across all 30 lessons × 30/60/90m × Solo/Partner × Adult/Minor', () => {
  const durations: DurationMinutes[] = [30, 60, 90];
  const nowUtc = '2026-12-31T01:00:00Z';
  let runs = 0;

  for (const plan of LESSON_WORKOUTS) {
    for (const durationMinutes of durations) {
      for (const withPartner of [false, true]) {
        for (const isMinorStudent of [false, true]) {
          runs += 1;
          const req = makeBaseReq({
            durationMinutes,
            lessonNumber: plan.lessonNumber,
            isMinorStudent,
            environment: {
              spaceTier: 'STANDARD',
              availableGear: withPartner
                ? ['NONE', 'WALL', 'TIMER_ONLY', 'PARTNER', 'HEAVY_BAG']
                : ['NONE', 'WALL', 'TIMER_ONLY'],
              audioOnly: false,
            },
          });
          const wkt = buildLessonWorkout(req, plan, VOL1_CATALOG, nowUtc);
          assert.ok(wkt.briefing, `Run L${plan.lessonNumber}/${durationMinutes}: missing briefing`);
          assert.equal(wkt.briefing.lessonNumber, plan.lessonNumber);
          assert.ok(wkt.blocks.length >= 3, `Run L${plan.lessonNumber}/${durationMinutes}: too few blocks`);

          // Exact duration match
          const totalSec = wkt.blocks.reduce((s, b) => s + b.targetSeconds, 0);
          assert.equal(totalSec, durationMinutes * 60, `Run L${plan.lessonNumber}/${durationMinutes}: duration mismatch`);

          // Monotonic CNS gradient
          for (let i = 1; i < wkt.blocks.length; i += 1) {
            assert.ok(
              wkt.blocks[i - 1].phaseIndex <= wkt.blocks[i].phaseIndex,
              `Run L${plan.lessonNumber}/${durationMinutes}: phase decreased`,
            );
          }

          // Physiological caps
          assert.ok(wkt.totalIsometricSeconds <= 600, `Run L${plan.lessonNumber}/${durationMinutes}: iso > 600s`);
          assert.ok(wkt.totalDaSamSingCycles <= 48, `Run L${plan.lessonNumber}/${durationMinutes}: DSS > 48`);

          // Hard Solo Da Sam Sing Block
          if (!withPartner) {
            assert.equal(
              wkt.blocks.some((b) => b.techniqueId === 'NS-33'),
              false,
              `Run L${plan.lessonNumber}/${durationMinutes}: solo run must NEVER include NS-33`,
            );
            assert.equal(wkt.totalDaSamSingCycles, 0);
          }

          // Minor NS-03 cap & NS-33 youth note
          if (isMinorStudent) {
            for (const blk of wkt.blocks) {
              if (blk.techniqueId === 'NS-03' && blk.prescription.isometricHoldSec) {
                assert.ok(blk.prescription.isometricHoldSec <= 45, `Minor NS-03 hold > 45s on L${plan.lessonNumber}`);
              }
              if (blk.techniqueId === 'NS-33') {
                assert.match(blk.coaching?.repsOrHoldLabel ?? '', /pool noodle|open palm/i);
              }
            }
          }

          // Every block has coaching details
          for (const blk of wkt.blocks) {
            assert.ok(blk.coaching, `Run L${plan.lessonNumber}/${durationMinutes}: block ${blk.techniqueId} missing coaching`);
            assert.ok(blk.coaching.wulfCue.length > 3);
            assert.ok(blk.coaching.howToSteps.length >= 1);
            assert.ok(blk.coaching.setsLabel.length > 0);
            assert.ok(blk.coaching.repsOrHoldLabel.length > 0);
          }

          // Phase 7 NS-36 always present
          assert.ok(wkt.blocks.some((b) => b.techniqueId === 'NS-36'), `Run L${plan.lessonNumber}/${durationMinutes}: missing NS-36 closing`);
        }
      }
    }
  }

  assert.equal(runs, 360);
});

test('buildLessonWorkout enforces Walker <6h sleep, <48h Da Sam Sing cooldown, and stacked injury recovery', () => {
  const plan10 = getLessonWorkout(10)!;
  const nowUtc = '2026-12-31T01:00:00Z';

  // Walker <6.0h sleep suppresses Phases 5–6 while keeping Phase 7 NS-36
  const sleepWkt = buildLessonWorkout(
    makeBaseReq({
      lessonNumber: 10,
      dailyCheckIn: { sleepHours: 5.0, activeInjuries: [], readinessTier: 'GREEN' },
      environment: { spaceTier: 'STANDARD', availableGear: ['NONE', 'PARTNER'], audioOnly: false },
    }),
    plan10,
    VOL1_CATALOG,
    nowUtc,
  );
  assert.equal(sleepWkt.fallbackMode, 'SLEEP_CAP');
  assert.equal(sleepWkt.blocks.some((b) => b.phaseIndex === 5 || b.phaseIndex === 6), false);
  assert.equal(sleepWkt.blocks.some((b) => b.techniqueId === 'NS-36'), true);
  assert.equal(sleepWkt.totalDaSamSingCycles, 0);

  // <48h Da Sam Sing cooldown excludes NS-33
  const cdWkt = buildLessonWorkout(
    makeBaseReq({
      lessonNumber: 10,
      historyContext: {
        lastDaSamSingAtUtc: '2026-12-30T10:00:00Z', // 15h ago
        noSashLoopCursor: 0,
        spiralState: {},
      },
      environment: { spaceTier: 'STANDARD', availableGear: ['NONE', 'PARTNER'], audioOnly: false },
    }),
    plan10,
    VOL1_CATALOG,
    nowUtc,
  );
  assert.equal(cdWkt.fallbackMode, 'COOLDOWN_CAP');
  assert.equal(cdWkt.blocks.some((b) => b.techniqueId === 'NS-33'), false);
  assert.equal(cdWkt.totalDaSamSingCycles, 0);

  // Extreme stacked exclusions fall back cleanly to STACKED_SAFE_RECOVERY
  const recWkt = buildLessonWorkout(
    makeBaseReq({
      lessonNumber: 10,
      durationMinutes: 30,
      dailyCheckIn: {
        sleepHours: 4.5,
        activeInjuries: ['KNEE', 'SHOULDER', 'WRIST', 'LOWER_BACK', 'ANKLE', 'ELBOW'],
        readinessTier: 'RED',
      },
    }),
    plan10,
    VOL1_CATALOG,
    nowUtc,
  );
  assert.equal(recWkt.fallbackMode, 'STACKED_SAFE_RECOVERY');
  assert.equal(recWkt.totalIsometricSeconds, 0);
  assert.equal(recWkt.totalDaSamSingCycles, 0);
  assert.equal(recWkt.blocks.reduce((s, b) => s + b.targetSeconds, 0), 30 * 60);
  assert.ok(recWkt.briefing);
});

test('enrichWorkoutForDisplay hydrates legacy sessions missing briefing and coaching', () => {
  const spiral = buildWorkout(makeBaseReq({ durationMinutes: 60 }), VOL1_CATALOG, '2026-12-31T01:00:00Z');
  const legacy: GeneratedWorkout = {
    ...spiral,
    briefing: undefined,
    blocks: spiral.blocks.map((b) => ({ ...b, coaching: undefined })),
  };
  const enriched = enrichWorkoutForDisplay(legacy, { hasPartner: false, isMinor: true });
  assert.ok(enriched.briefing);
  assert.equal(enriched.briefing.workoutType, 'DYNAMIC_SPIRAL');
  assert.equal(enriched.briefing.isMinorStudent, true);
  for (const blk of enriched.blocks) {
    assert.ok(blk.coaching);
    assert.ok(blk.coaching.wulfCue.length > 0);
  }
});

test('Cantonese-only copy, zero safety overclaims, SOP-08 airgap, and client-safe module imports', () => {
  const clientDataFiles = [
    'src/data/techniqueCoaching.ts',
    'src/data/lessonWorkouts.ts',
    'src/lib/workouts/workoutEnricher.ts',
  ];

  for (const rel of clientDataFiles) {
    const src = readFileSync(resolve(repoRoot, rel), 'utf8');
    assert.doesNotMatch(src, /node:/, `Client-safe module ${rel} must not import node: modules`);
    assert.doesNotMatch(src, /seedLoader/, `Client-safe module ${rel} must not import seedLoader`);
    assert.doesNotMatch(src, BANNED_ABSOLUTE_SAFETY_RE, `Banned absolute safety overclaim in ${rel}`);
    assert.doesNotMatch(src, MANDARIN_LEAK_RE, `Mandarin term leak in ${rel}`);
  }

  const allNewAndModifiedFiles = [
    ...clientDataFiles,
    'src/engine/types.ts',
    'src/engine/workoutBuilder.ts',
    'src/components/TodayDashboardClient.tsx',
    'src/components/LessonWorkoutLaunchButton.tsx',
    'src/components/WorkoutCoachingCard.tsx',
    'src/components/WorkoutPlayerClient.tsx',
    'src/app/app/today/page.tsx',
    'src/app/app/curriculum/page.tsx',
    'src/app/app/workout/[sessionId]/page.tsx',
    'src/app/api/workouts/generate/route.ts',
    'src/app/api/workouts/[id]/complete/route.ts',
    'src/lib/tutorialCopy.ts',
  ];

  for (const rel of allNewAndModifiedFiles) {
    const src = readFileSync(resolve(repoRoot, rel), 'utf8');
    for (const pattern of AIRGAP_FORBIDDEN_PATTERNS) {
      assert.doesNotMatch(src, pattern, `SOP-08 airgap violation in ${rel}: ${pattern}`);
    }
  }
});

test('Spec 9f9de4ee: shared minor caps cover resolveDrillSwap NS-03, NS-35 push-ups, solo NS-33 guard & tiered 13-17 vs <13 Heavy Bag rule', () => {
  const nowUtc = '2026-12-31T01:00:00Z';

  // 1. resolveDrillSwap enforces NS-03 <=45s/set and <=90s total for minors
  const highIsoNs03Catalog = VOL1_CATALOG.map((item) =>
    item.techniqueId === 'NS-03' ? { ...item, isometricSeconds: 180 } : item,
  );
  const wktForSwap = buildWorkout(
    makeBaseReq({
      durationMinutes: 60,
      isMinorStudent: true,
      studentAgeYears: 15,
    }),
    highIsoNs03Catalog,
    nowUtc,
  );
  const phase2Target = wktForSwap.blocks.find(
    (b) => b.phaseIndex === 2 && b.swapEligible && b.techniqueId !== 'NS-03',
  )!;
  const workoutWithoutNs03 = {
    ...wktForSwap,
    blocks: wktForSwap.blocks.filter((b) => b.techniqueId !== 'NS-03'),
  };
  const swapReq = makeBaseReq({
    durationMinutes: 60,
    isMinorStudent: true,
    studentAgeYears: 15,
    historyContext: {
      lastDaSamSingAtUtc: null,
      noSashLoopCursor: 2,
      spiralState: {
        'NS-03': {
          techniqueId: 'NS-03',
          trackId: 'VOL_1_NO_SASH',
          lastPracticedAtUtc: '2026-12-01T00:00:00Z',
          exposuresLast21d: 0,
          masteryTier: 'NEW',
          sequenceOrder: 3,
        },
      },
    },
  });
  const swappedNs03 = resolveDrillSwap(
    workoutWithoutNs03,
    phase2Target.blockId,
    swapReq,
    highIsoNs03Catalog.filter((d) => d.phaseIndex !== 2 || d.techniqueId === 'NS-03' || d.techniqueId === phase2Target.techniqueId),
    nowUtc,
  );
  assert.ok(swappedNs03, 'Expected NS-03 swap candidate');
  assert.equal(swappedNs03.techniqueId, 'NS-03');
  assert.ok((swappedNs03.prescription.isometricHoldSec ?? 0) <= 45, 'Minor swap NS-03 must stay <=45s');

  // If another NS-03 block already consumed 70s, swap cap leaves <=20s to obey <=90s total
  const withExisting70s = {
    ...workoutWithoutNs03,
    blocks: [
      ...workoutWithoutNs03.blocks,
      {
        ...phase2Target,
        blockId: 'existing-ns03-fake-id',
        techniqueId: 'NS-03',
        prescription: { isometricHoldSec: 70, cadenceNote: 'hold' },
      },
    ],
  };
  const capDirect = applyMinorPrescriptionCaps({
    techniqueId: 'NS-03',
    title: 'Sei Ping Ma',
    isoAllowed: 45,
    minorHorseIsoUsed: 70,
    isMinor: true,
    isUnder13: false,
    cadenceNote: 'hold',
    prescription: {
      setsLabel: '2 sets',
      repsOrHoldLabel: '60s hold',
      restLabel: '60s',
      tempoOrBreathLabel: 'nasal',
    },
  });
  assert.equal(capDirect.isoAllowed, 20);
  assert.ok(withExisting70s.blocks.some((b) => b.techniqueId === 'NS-03'));

  // 2. buildLessonWorkout scales NS-35 full-body 2-Knuckle Push-Ups to wall/knee holds for <18
  for (const lessonNum of [13, 15, 18, 19, 21, 26]) {
    const plan = getLessonWorkout(lessonNum)!;
    const minorWkt = buildLessonWorkout(
      makeBaseReq({
        lessonNumber: lessonNum,
        durationMinutes: 60,
        isMinorStudent: true,
        studentAgeYears: 14,
      }),
      plan,
      VOL1_CATALOG,
      nowUtc,
    );
    for (const blk of minorWkt.blocks) {
      assert.doesNotMatch(
        `${blk.coaching?.repsOrHoldLabel ?? ''} ${blk.prescription.cadenceNote}`,
        /2-Knuckle Push-Ups/i,
        `Minor L${lessonNum} (${blk.techniqueId}) must not prescribe 2-Knuckle Push-Ups`,
      );
    }
  }

  // 3. Explicit solo NS-33 guard in filterEligibleCatalog (even if catalog omits requiredGear PARTNER)
  const looseNs33Catalog = VOL1_CATALOG.map((item) =>
    item.techniqueId === 'NS-33' ? { ...item, requiredGear: ['NONE' as const] } : item,
  );
  const soloWkt = buildWorkout(
    makeBaseReq({
      durationMinutes: 90,
      environment: { spaceTier: 'STANDARD', availableGear: ['NONE', 'WALL'], audioOnly: false },
    }),
    looseNs33Catalog,
    nowUtc,
  );
  assert.equal(
    soloWkt.blocks.some((b) => b.techniqueId === 'NS-33'),
    false,
    'Explicit isDaSamSing guard must block NS-33 without PARTNER even if requiredGear lacks PARTNER',
  );

  // 4. Tiered Heavy Bag rule: 13–17 wrapped & gloved <=50%, <13 (and unknown-age minor) no Heavy Bag / mitts-shields only
  assert.equal(isUnder13Minor({ isMinorStudent: true, studentAgeYears: 12 }), true);
  assert.equal(isUnder13Minor({ isMinorStudent: true, studentAgeYears: undefined }), true);
  assert.equal(isUnder13Minor({ isMinorStudent: true, studentAgeYears: 13 }), false);
  assert.equal(isUnder13Minor({ isMinorStudent: true, studentAgeYears: 17 }), false);
  assert.equal(isUnder13Minor({ isMinorStudent: false, studentAgeYears: 10 }), false);

  const plan22 = getLessonWorkout(22)!;
  const teenWkt = buildLessonWorkout(
    makeBaseReq({
      lessonNumber: 22,
      isMinorStudent: true,
      studentAgeYears: 15,
      environment: { spaceTier: 'STANDARD', availableGear: ['NONE', 'WALL', 'HEAVY_BAG'], audioOnly: false },
    }),
    plan22,
    VOL1_CATALOG,
    nowUtc,
  );
  const teenBag = teenWkt.blocks.find((b) => b.techniqueId === 'NS-34');
  assert.ok(teenBag);
  assert.match(teenBag.coaching?.repsOrHoldLabel ?? '', /Wrapped & gloved.*<= 50%/i);
  assert.match(teenBag.coaching?.repsOrHoldLabel ?? '', /no bare bag/i);

  const kidWkt = buildLessonWorkout(
    makeBaseReq({
      lessonNumber: 22,
      isMinorStudent: true,
      studentAgeYears: 11,
      environment: { spaceTier: 'STANDARD', availableGear: ['NONE', 'WALL', 'HEAVY_BAG'], audioOnly: false },
    }),
    plan22,
    VOL1_CATALOG,
    nowUtc,
  );
  const kidBag = kidWkt.blocks.find((b) => b.techniqueId === 'NS-34');
  assert.ok(kidBag);
  assert.match(kidBag.coaching?.repsOrHoldLabel ?? '', /Focus mitts \/ shields/i);
  assert.match(kidBag.coaching?.repsOrHoldLabel ?? '', /no heavy bag <13/i);
  assert.doesNotMatch(kidBag.title, /Heavy Bag/i);

  // NS-34 & NS-33 coaching specs reflect live tiered ruling (never old 50%–70%)
  const ns34 = getTechniqueCoaching('NS-34')!;
  assert.doesNotMatch(ns34.minorAdjustment ?? '', /50%–70%/);
  assert.match(ns34.minorAdjustment ?? '', /13–17.*wrapped & gloved.*<= 50%/i);
  assert.match(ns34.minorAdjustment ?? '', /Under 13.*no Heavy Bag.*mitts \/ shields/i);
  const ns33 = getTechniqueCoaching('NS-33')!;
  assert.match(ns33.minorAdjustment ?? '', /15–30 cm air-gap mirror/i);
});
