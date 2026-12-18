import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildStackedSafeRecovery,
  buildWorkout,
  resolveDrillSwap,
} from '../src/engine/workoutBuilder.ts';
import type {
  DrillCatalogItem,
  DurationMinutes,
  GearItem,
  InjuryZone,
  ReadinessTier,
  SpaceTier,
  TrackMode,
  WorkoutRequest,
} from '../src/engine/types.ts';
import { loadVol1SeedBundle } from '../src/lib/seedLoader.ts';

const seedBundle = loadVol1SeedBundle();
const VOL1_CATALOG = seedBundle.techniques;

function makeBaseRequest(overrides: Partial<WorkoutRequest> = {}): WorkoutRequest {
  return {
    studentId: 'stu-test-01',
    durationMinutes: 60,
    trackMode: 'SINGLE_NO_SASH',
    unlockedTracks: ['VOL_1_NO_SASH'],
    environment: {
      spaceTier: 'STANDARD',
      availableGear: ['NONE', 'PARTNER', 'HEAVY_BAG'],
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

function buildMultiTrackCatalog(): DrillCatalogItem[] {
  const whiteSashSynthetics: DrillCatalogItem[] = [1, 2, 3, 4, 5, 6, 7].map((phase) => ({
    techniqueId: `WS-0${phase}`,
    trackId: 'VOL_2_WHITE_SASH',
    gateNumber: 1,
    lessonNumber: phase,
    title: `White Sash Phase ${phase} Drill`,
    phaseIndex: phase as DrillCatalogItem['phaseIndex'],
    primaryEngine:
      phase === 2 || phase === 6
        ? 'STRUCTURAL_TENDON'
        : phase === 4 || phase === 5
          ? 'METABOLIC_CONDITIONING'
          : 'NEURAL_SKILL',
    engineRole: phase === 2 ? 'lower_footwork' : phase === 3 ? 'strike_bridge' : 'taolu',
    coreEngineGroup: 1,
    minSpaceTier: 'TIGHT',
    requiredGear: ['NONE'],
    contraindicatedInjuries: [],
    isDaSamSing: false,
    defaultDaSamSingCycles: 0,
    isometricSeconds: phase === 2 ? 180 : 0,
    spinalFlexionCrunch: false,
    baseDurationSeconds: 300,
    assetStatus: 'UNSCRIPTED',
    videoUrl: null,
    audioRef: { overviewId: 'AUDIO_01', startSec: 0, label: 'Audio #1' },
    cueSummary: [`White Sash Phase ${phase} cue.`],
  }));

  return [...VOL1_CATALOG, ...whiteSashSynthetics];
}

// Simple deterministic PRNG for 1,000-case fuzzing
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

test('Invariant 1: 1,000-case fuzzed CNS gradient monotonicity & exact duration', () => {
  const rng = createRng(20261130);
  const durations: DurationMinutes[] = [30, 60, 90];
  const trackModes: TrackMode[] = [
    'SINGLE_NO_SASH',
    'CONCURRENT_30_70',
    'CONCURRENT_50_50',
    'SINGLE_WHITE_SASH',
  ];
  const spaces: SpaceTier[] = ['TIGHT', 'STANDARD', 'OPEN'];
  const gears: GearItem[][] = [
    ['NONE'],
    ['NONE', 'PARTNER'],
    ['NONE', 'HEAVY_BAG'],
    ['NONE', 'PARTNER', 'HEAVY_BAG'],
  ];
  const injuries: InjuryZone[] = ['KNEE', 'SHOULDER', 'WRIST', 'LOWER_BACK', 'ANKLE', 'ELBOW'];
  const readiness: ReadinessTier[] = ['GREEN', 'AMBER', 'RED', 'UNSET'];
  const multiCatalog = buildMultiTrackCatalog();

  for (let i = 0; i < 1000; i += 1) {
    const durationMinutes = durations[Math.floor(rng() * durations.length)];
    const trackMode = trackModes[Math.floor(rng() * trackModes.length)];
    const spaceTier = spaces[Math.floor(rng() * spaces.length)];
    const availableGear = gears[Math.floor(rng() * gears.length)];
    const readinessTier = readiness[Math.floor(rng() * readiness.length)];
    const sleepHours = 4.5 + rng() * 4.5;
    const activeInjuries = injuries.filter(() => rng() < 0.2);
    const hoursAgo = rng() < 0.5 ? Math.floor(rng() * 72) : 96;
    const nowMs = Date.parse('2026-11-30T12:00:00Z');

    const req = makeBaseRequest({
      studentId: `fuzz-${i}`,
      durationMinutes,
      trackMode,
      unlockedTracks:
        trackMode === 'SINGLE_NO_SASH'
          ? ['VOL_1_NO_SASH']
          : ['VOL_1_NO_SASH', 'VOL_2_WHITE_SASH'],
      environment: {
        spaceTier,
        availableGear,
        audioOnly: rng() < 0.15,
      },
      dailyCheckIn: {
        sleepHours,
        activeInjuries,
        readinessTier,
      },
      historyContext: {
        lastDaSamSingAtUtc: new Date(nowMs - hoursAgo * 3_600_000).toISOString(),
        noSashLoopCursor: Math.floor(rng() * 36),
        spiralState: {},
      },
    });

    const wkt = buildWorkout(req, multiCatalog, '2026-11-30T12:00:00Z');
    assert.ok(wkt.blocks.length >= 1, `Fuzz ${i}: blocks must not be empty`);

    for (let b = 1; b < wkt.blocks.length; b += 1) {
      assert.ok(
        wkt.blocks[b - 1].phaseIndex <= wkt.blocks[b].phaseIndex,
        `Fuzz ${i}: phaseIndex decreased (${wkt.blocks[b - 1].phaseIndex} -> ${wkt.blocks[b].phaseIndex})`,
      );
    }

    const totalSec = wkt.blocks.reduce((sum, blk) => sum + blk.targetSeconds, 0);
    assert.equal(totalSec, durationMinutes * 60, `Fuzz ${i}: duration mismatch`);
    assert.ok(wkt.totalIsometricSeconds <= 600, `Fuzz ${i}: isometric cap exceeded`);
    assert.ok(wkt.totalDaSamSingCycles <= 48, `Fuzz ${i}: DSS cap exceeded`);
  }
});

test('Invariant 2: Rubin Da Sam Sing <=48 cycles & >=48h cooldown', () => {
  const nowUtc = '2026-11-30T12:00:00Z';
  const thirtyHoursAgo = '2026-11-29T06:00:00Z';

  const blockedReq = makeBaseRequest({
    durationMinutes: 90,
    historyContext: {
      lastDaSamSingAtUtc: thirtyHoursAgo,
      noSashLoopCursor: 0,
      spiralState: {},
    },
  });
  const blockedWkt = buildWorkout(blockedReq, VOL1_CATALOG, nowUtc);
  assert.equal(blockedWkt.fallbackMode, 'COOLDOWN_CAP');
  assert.equal(blockedWkt.totalDaSamSingCycles, 0);
  assert.equal(
    blockedWkt.blocks.some((b) => b.techniqueId === 'NS-33'),
    false,
  );

  // Even if catalog tries to inject >48 cycles across multiple DSS drills, cap clamps <=48
  const inflatedCatalog: DrillCatalogItem[] = [
    ...VOL1_CATALOG,
    {
      ...VOL1_CATALOG.find((d) => d.techniqueId === 'NS-33')!,
      techniqueId: 'NS-33-EXTRA',
      defaultDaSamSingCycles: 48,
    },
  ];
  const allowedReq = makeBaseRequest({
    durationMinutes: 90,
    historyContext: {
      lastDaSamSingAtUtc: '2026-11-27T10:00:00Z', // >48h ago
      noSashLoopCursor: 0,
      spiralState: {},
    },
  });
  const allowedWkt = buildWorkout(allowedReq, inflatedCatalog, nowUtc);
  assert.ok(allowedWkt.totalDaSamSingCycles <= 48);
});

test('Invariant 3: Baar <=600s isometric cap across build + 3 sequential Swap Drill calls', () => {
  const nowUtc = '2026-11-30T12:00:00Z';
  const heavyIsoCatalog: DrillCatalogItem[] = VOL1_CATALOG.map((item) =>
    item.phaseIndex === 2
      ? { ...item, isometricSeconds: 250 }
      : item,
  );

  const req = makeBaseRequest({ durationMinutes: 90 });
  const wkt = buildWorkout(req, heavyIsoCatalog, nowUtc);
  assert.ok(wkt.totalIsometricSeconds <= 600);

  // Run 3 sequential swaps on Phase 2 blocks and verify cap never exceeds 600s
  let currentWorkout = wkt;
  for (let swapCount = 0; swapCount < 3; swapCount += 1) {
    const swappable = currentWorkout.blocks.find((b) => b.phaseIndex === 2 && b.swapEligible);
    if (!swappable) break;
    const replacement = resolveDrillSwap(
      currentWorkout,
      swappable.blockId,
      req,
      heavyIsoCatalog,
      nowUtc,
    );
    if (!replacement) break;
    assert.equal(replacement.phaseIndex, swappable.phaseIndex);
    assert.equal(replacement.trackId, swappable.trackId);

    const updatedBlocks = currentWorkout.blocks.map((b) =>
      b.blockId === swappable.blockId ? replacement : b,
    );
    const updatedIso = updatedBlocks.reduce(
      (sum, b) => sum + (b.prescription.isometricHoldSec ?? 0),
      0,
    );
    assert.ok(updatedIso <= 600, `Swap #${swapCount + 1} broke 600s cap: ${updatedIso}`);
    currentWorkout = {
      ...currentWorkout,
      blocks: updatedBlocks,
      totalIsometricSeconds: updatedIso,
    };
  }
});

test('Invariant 4: McGill 0-crunch hard blocklist', () => {
  const pollutedCatalog: DrillCatalogItem[] = [
    ...VOL1_CATALOG,
    {
      ...VOL1_CATALOG[0],
      techniqueId: 'BANNED-SITUP',
      title: 'Legacy Sit-Up',
      phaseIndex: 6,
      spinalFlexionCrunch: true,
    },
  ];
  const wkt = buildWorkout(
    makeBaseRequest({ durationMinutes: 90 }),
    pollutedCatalog,
    '2026-11-30T12:00:00Z',
  );
  assert.equal(
    wkt.blocks.some((b) => b.techniqueId === 'BANNED-SITUP'),
    false,
  );
});

test('Invariant 5: Walker <6.0h sleep gate and RED readiness suppress Phases 5–6 & Da Sam Sing while preserving Phase 7 (NS-36) vagal recovery', () => {
  const sleepWkt = buildWorkout(
    makeBaseRequest({
      durationMinutes: 60,
      dailyCheckIn: {
        sleepHours: 5.2,
        activeInjuries: [],
        readinessTier: 'GREEN', // GREEN cannot override Walker sleep cap
      },
    }),
    VOL1_CATALOG,
    '2026-11-30T12:00:00Z',
  );
  assert.equal(sleepWkt.fallbackMode, 'SLEEP_CAP');
  assert.equal(sleepWkt.totalDaSamSingCycles, 0);
  assert.equal(
    sleepWkt.blocks.some((b) => b.phaseIndex === 5 || b.phaseIndex === 6),
    false,
    'Expected high-CNS phases 5–6 to be suppressed under Walker <6.0h sleep cap',
  );
  assert.equal(
    sleepWkt.blocks.some((b) => b.phaseIndex === 7 && b.techniqueId === 'NS-36'),
    true,
    'Expected Phase 7 NS-36 vagal recovery to be preserved under Walker <6.0h sleep cap',
  );
  assert.ok(
    sleepWkt.safetyBanners.some((banner) =>
      banner.includes('high-CNS phases (5–6) and Da Sam Sing suppressed; Phase 7 vagal recovery preserved'),
    ),
    `Unexpected Walker sleep banner: ${sleepWkt.safetyBanners.join(' | ')}`,
  );

  const redWkt = buildWorkout(
    makeBaseRequest({
      durationMinutes: 60,
      dailyCheckIn: {
        sleepHours: 7.5,
        activeInjuries: [],
        readinessTier: 'RED',
      },
    }),
    VOL1_CATALOG,
    '2026-11-30T12:00:00Z',
  );
  assert.equal(redWkt.fallbackMode, 'SLEEP_CAP');
  assert.equal(redWkt.totalDaSamSingCycles, 0);
  assert.equal(
    redWkt.blocks.some((b) => b.phaseIndex === 5 || b.phaseIndex === 6),
    false,
    'Expected high-CNS phases 5–6 to be suppressed under RED readiness',
  );
  assert.equal(
    redWkt.blocks.some((b) => b.phaseIndex === 7 && b.techniqueId === 'NS-36'),
    true,
    'Expected Phase 7 NS-36 vagal recovery to be preserved under RED readiness',
  );
  assert.ok(
    redWkt.safetyBanners.some((banner) =>
      banner.includes('high-CNS phases (5–6) and Da Sam Sing suppressed; Phase 7 vagal recovery preserved'),
    ),
    `Unexpected RED readiness banner: ${redWkt.safetyBanners.join(' | ')}`,
  );
});

test('Invariant 6: Stacked-cap extreme exclusions trigger STACKED_SAFE_RECOVERY for 30/60/90m', () => {
  for (const duration of [30, 60, 90] as DurationMinutes[]) {
    const req = makeBaseRequest({
      durationMinutes: duration,
      environment: {
        spaceTier: 'TIGHT',
        availableGear: ['NONE'],
        audioOnly: false,
      },
      dailyCheckIn: {
        sleepHours: 4.5,
        activeInjuries: ['KNEE', 'SHOULDER', 'WRIST', 'LOWER_BACK'],
        readinessTier: 'RED',
      },
      historyContext: {
        lastDaSamSingAtUtc: '2026-11-30T00:00:00Z',
        noSashLoopCursor: 0,
        spiralState: {},
      },
    });
    const wkt = buildWorkout(req, VOL1_CATALOG, '2026-11-30T12:00:00Z');
    assert.equal(wkt.fallbackMode, 'STACKED_SAFE_RECOVERY');
    assert.equal(wkt.totalDaSamSingCycles, 0);
    assert.equal(wkt.totalIsometricSeconds, 0);
    assert.equal(
      wkt.blocks.reduce((sum, b) => sum + b.targetSeconds, 0),
      duration * 60,
    );

    const directRecovery = buildStackedSafeRecovery(req, VOL1_CATALOG);
    assert.equal(directRecovery.fallbackMode, 'STACKED_SAFE_RECOVERY');
    assert.equal(
      directRecovery.blocks.reduce((sum, b) => sum + b.targetSeconds, 0),
      duration * 60,
    );
  }
});

test('Invariant 7: Multi-track 30/70 and 50/50 time allocation across 30/60/90-min', () => {
  const multiCatalog = buildMultiTrackCatalog();

  for (const duration of [30, 60, 90] as DurationMinutes[]) {
    for (const [mode, expectedNoSashRatio] of [
      ['CONCURRENT_30_70', 0.3],
      ['CONCURRENT_50_50', 0.5],
    ] as const) {
      const req = makeBaseRequest({
        durationMinutes: duration,
        trackMode: mode,
        unlockedTracks: ['VOL_1_NO_SASH', 'VOL_2_WHITE_SASH'],
      });
      const wkt = buildWorkout(req, multiCatalog, '2026-11-30T12:00:00Z');
      const totalSec = wkt.blocks.reduce((s, b) => s + b.targetSeconds, 0);
      const noSashSec = wkt.blocks
        .filter((b) => b.trackId === 'VOL_1_NO_SASH')
        .reduce((s, b) => s + b.targetSeconds, 0);
      const actualRatio = noSashSec / totalSec;
      assert.ok(
        Math.abs(actualRatio - expectedNoSashRatio) <= 0.1,
        `${mode} @ ${duration}m: expected ~${expectedNoSashRatio}, got ${actualRatio.toFixed(3)}`,
      );
    }
  }
});

test('Invariant 8: Zero-video AUDIO_CUE_CARD fallback & VIDEO_EMBED when PUBLISHED', () => {
  const nowUtc = '2026-11-30T12:00:00Z';
  const wktDay1 = buildWorkout(makeBaseRequest(), VOL1_CATALOG, nowUtc);
  for (const block of wktDay1.blocks) {
    assert.equal(block.mediaRenderMode, 'AUDIO_CUE_CARD');
    assert.equal(block.videoUrl, null);
    assert.ok(block.fallbackAudioRef.overviewId.startsWith('AUDIO_'));
  }

  const publishedCatalog = VOL1_CATALOG.map((d) =>
    d.techniqueId === 'NS-01'
      ? {
          ...d,
          assetStatus: 'PUBLISHED' as const,
          videoUrl: 'https://cdn.hunggarscience.com/videos/ns-01.mp4',
        }
      : d,
  );
  const wktPublished = buildWorkout(makeBaseRequest(), publishedCatalog, nowUtc);
  const ns01 = wktPublished.blocks.find((b) => b.techniqueId === 'NS-01');
  assert.ok(ns01);
  assert.equal(ns01.mediaRenderMode, 'VIDEO_EMBED');
  assert.equal(ns01.videoUrl, 'https://cdn.hunggarscience.com/videos/ns-01.mp4');
});

test('Invariant 9: Merzenich 21-day spiral prioritizes stale drills & advances loop cursor', () => {
  const nowUtc = '2026-11-30T12:00:00Z';
  const yesterdayUtc = '2026-11-29T12:00:00Z';
  const twentyDaysAgoUtc = '2026-11-10T12:00:00Z';

  const spiralState: WorkoutRequest['historyContext']['spiralState'] = {};
  for (const item of VOL1_CATALOG) {
    const match = /^NS-(\d+)$/.exec(item.techniqueId);
    const seq = match ? Number(match[1]) : item.lessonNumber;
    spiralState[item.techniqueId] = {
      techniqueId: item.techniqueId,
      trackId: 'VOL_1_NO_SASH',
      lastPracticedAtUtc: item.techniqueId === 'NS-11' ? twentyDaysAgoUtc : yesterdayUtc,
      exposuresLast21d: item.techniqueId === 'NS-11' ? 1 : 6,
      masteryTier: item.techniqueId === 'NS-11' ? 'BUILDING' : 'RETAINED',
      sequenceOrder: seq,
    };
  }

  const wkt = buildWorkout(
    makeBaseRequest({
      durationMinutes: 30,
      historyContext: {
        lastDaSamSingAtUtc: null,
        noSashLoopCursor: 10,
        spiralState,
      },
    }),
    VOL1_CATALOG,
    nowUtc,
  );

  assert.ok(
    wkt.blocks.some((b) => b.techniqueId === 'NS-11'),
    'Expected stale under-exposed NS-11 to be selected via Merzenich 21-day spiral',
  );
  assert.notEqual(
    wkt.nextNoSashLoopCursor,
    10,
    'Expected nextNoSashLoopCursor to advance past cursor 10 without masking',
  );
  assert.ok(wkt.nextNoSashLoopCursor >= 0 && wkt.nextNoSashLoopCursor < 36);

  // Sequential workouts must advance steadily across 0..35 and wrap past 35 without locking at 0 (NS-36 anchor)
  const visitedCursors: number[] = [];
  let cursor = 0;
  for (let step = 0; step < 12; step += 1) {
    const seqWkt = buildWorkout(
      makeBaseRequest({
        durationMinutes: 60,
        historyContext: {
          lastDaSamSingAtUtc: null,
          noSashLoopCursor: cursor,
          spiralState: {},
        },
      }),
      VOL1_CATALOG,
      nowUtc,
    );
    assert.notEqual(
      seqWkt.nextNoSashLoopCursor,
      cursor,
      `Step ${step}: cursor froze at ${cursor}`,
    );
    assert.ok(seqWkt.nextNoSashLoopCursor >= 0 && seqWkt.nextNoSashLoopCursor < 36);
    visitedCursors.push(seqWkt.nextNoSashLoopCursor);
    cursor = seqWkt.nextNoSashLoopCursor;
  }
  assert.ok(new Set(visitedCursors).size >= 10, `Expected steady cursor advancement, got ${visitedCursors.join(',')}`);

  // Boundary wrap check around cursor=34 -> 35 -> wraps cleanly past NS-36 Phase 7 anchor
  const wkt34 = buildWorkout(
    makeBaseRequest({
      durationMinutes: 60,
      historyContext: {
        lastDaSamSingAtUtc: null,
        noSashLoopCursor: 34,
        spiralState: {},
      },
    }),
    VOL1_CATALOG,
    nowUtc,
  );
  assert.equal(wkt34.nextNoSashLoopCursor, 35);

  const wkt35 = buildWorkout(
    makeBaseRequest({
      durationMinutes: 60,
      historyContext: {
        lastDaSamSingAtUtc: null,
        noSashLoopCursor: 35,
        spiralState: {},
      },
    }),
    VOL1_CATALOG,
    nowUtc,
  );
  assert.notEqual(wkt35.nextNoSashLoopCursor, 0, 'Phase 7 NS-36 must not hijack cursor back to 0');
  assert.notEqual(wkt35.nextNoSashLoopCursor, 35);
});

test('resolveDrillSwap rejects non-swapEligible blocks (Phase 1/7 anchors and forged flags)', () => {
  const nowUtc = '2026-11-30T12:00:00Z';
  const req = makeBaseRequest({ durationMinutes: 60 });
  const wkt = buildWorkout(req, VOL1_CATALOG, nowUtc);

  const phase1Anchor = wkt.blocks.find((b) => b.phaseIndex === 1);
  const phase7Anchor = wkt.blocks.find((b) => b.phaseIndex === 7);
  assert.ok(phase1Anchor && !phase1Anchor.swapEligible);
  assert.ok(phase7Anchor && !phase7Anchor.swapEligible);
  assert.equal(resolveDrillSwap(wkt, phase1Anchor.blockId, req, VOL1_CATALOG, nowUtc), null);
  assert.equal(resolveDrillSwap(wkt, phase7Anchor.blockId, req, VOL1_CATALOG, nowUtc), null);

  const phase2LockedWorkout = {
    ...wkt,
    blocks: wkt.blocks.map((b) =>
      b.phaseIndex === 2 ? { ...b, swapEligible: false } : b,
    ),
  };
  const lockedPhase2 = phase2LockedWorkout.blocks.find((b) => b.phaseIndex === 2);
  assert.ok(lockedPhase2);
  assert.equal(
    resolveDrillSwap(phase2LockedWorkout, lockedPhase2.blockId, req, VOL1_CATALOG, nowUtc),
    null,
  );
});

test('Invariant 10: Full 7-phase workout structure across 30/60/90m solo and full-gear configs', () => {
  const configs: Array<{ duration: DurationMinutes; gear: GearItem[] }> = [
    { duration: 30, gear: ['NONE'] },
    { duration: 60, gear: ['NONE'] },
    { duration: 90, gear: ['NONE'] },
    { duration: 30, gear: ['NONE', 'PARTNER', 'HEAVY_BAG'] },
    { duration: 60, gear: ['NONE', 'PARTNER', 'HEAVY_BAG'] },
    { duration: 90, gear: ['NONE', 'PARTNER', 'HEAVY_BAG'] },
  ];

  for (const cfg of configs) {
    const wkt = buildWorkout(
      makeBaseRequest({
        durationMinutes: cfg.duration,
        environment: {
          spaceTier: 'STANDARD',
          availableGear: cfg.gear,
          audioOnly: false,
        },
      }),
      VOL1_CATALOG,
      '2026-12-06T12:00:00Z',
    );
    const presentPhases = new Set(wkt.blocks.map((b) => b.phaseIndex));
    for (const p of [1, 2, 3, 4, 5, 6, 7] as const) {
      assert.ok(
        presentPhases.has(p),
        `${cfg.duration}m (${cfg.gear.join(',')}) missing Phase ${p}`,
      );
    }
    assert.ok(wkt.blocks.some((b) => b.techniqueId === 'NS-01'), `${cfg.duration}m missing NS-01`);
    assert.ok(wkt.blocks.some((b) => b.techniqueId === 'NS-22'), `${cfg.duration}m missing NS-22`);
    assert.ok(wkt.blocks.some((b) => b.techniqueId === 'NS-32'), `${cfg.duration}m missing NS-32`);
    assert.ok(wkt.blocks.some((b) => b.techniqueId === 'NS-36'), `${cfg.duration}m missing NS-36`);
    assert.ok(
      wkt.blocks.some((b) => b.phaseIndex === 7 && b.techniqueId !== 'NS-36'),
      `${cfg.duration}m missing Phase 7 mobility/PNF drill`,
    );
    assert.equal(
      wkt.blocks.reduce((sum, b) => sum + b.targetSeconds, 0),
      cfg.duration * 60,
    );
  }
});

