import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildTechniqueProgressUpserts,
  computeMasteryTierFromExposures,
  computeNextTechniqueProgress,
  deriveCompletedPhaseIndices,
  hydrateSpiralStateFromRows,
  migrateSavedWorkoutCompletionState,
  toggleBlockCompletion,
  togglePhaseCompletion,
  trackIdToSlug,
  type ExistingTechniqueProgress,
} from '../src/lib/workouts/technique-progress.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const TRACK_UUIDS = {
  'no-sash': '11111111-1111-4111-8111-111111111111',
  'white-sash': '22222222-2222-4222-8222-222222222222',
};

test('first exposure initializes exposures_21d=1, mastery_tier=1, and resolves track UUIDs by slug', () => {
  const rows = buildTechniqueProgressUpserts({
    userId: 'user-1',
    blocks: [
      { phaseIndex: 1, trackId: 'VOL_1_NO_SASH', techniqueId: 'NS-01' },
      { phaseIndex: 3, trackId: 'VOL_2_WHITE_SASH', techniqueId: 'WS-04' },
    ],
    completedPhaseIndices: [1, 3],
    trackIdBySlug: TRACK_UUIDS,
    existingByCode: {},
    completedAtIso: '2026-12-01T15:00:00.000Z',
    sessionCompletedAt: null,
    streakEligible: true,
  });

  assert.equal(trackIdToSlug('VOL_1_NO_SASH'), 'no-sash');
  assert.equal(trackIdToSlug('VOL_2_WHITE_SASH'), 'white-sash');
  assert.deepEqual(rows, [
    {
      user_id: 'user-1',
      technique_code: 'NS-01',
      track_id: TRACK_UUIDS['no-sash'],
      last_practiced_at: '2026-12-01T15:00:00.000Z',
      exposures_21d: 1,
      mastery_tier: 1,
    },
    {
      user_id: 'user-1',
      technique_code: 'WS-04',
      track_id: TRACK_UUIDS['white-sash'],
      last_practiced_at: '2026-12-01T15:00:00.000Z',
      exposures_21d: 1,
      mastery_tier: 1,
    },
  ]);
});

test('repeat exposure within 21 days increments exposures_21d and progresses mastery tiers 1..5', () => {
  assert.equal(computeMasteryTierFromExposures(1), 1);
  assert.equal(computeMasteryTierFromExposures(2), 2);
  assert.equal(computeMasteryTierFromExposures(3), 3);
  assert.equal(computeMasteryTierFromExposures(4), 4);
  assert.equal(computeMasteryTierFromExposures(5), 4);
  assert.equal(computeMasteryTierFromExposures(6), 5);
  assert.equal(computeMasteryTierFromExposures(9), 5);

  let current: ExistingTechniqueProgress | undefined;
  const timestamps = [
    '2026-11-01T12:00:00.000Z', // 1st -> tier 1 (NEW)
    '2026-11-04T12:00:00.000Z', // 2nd -> tier 2 (BUILDING)
    '2026-11-07T12:00:00.000Z', // 3rd -> tier 3 (BUILDING)
    '2026-11-10T12:00:00.000Z', // 4th -> tier 4 (RETAINED)
    '2026-11-13T12:00:00.000Z', // 5th -> tier 4 (RETAINED)
    '2026-11-16T12:00:00.000Z', // 6th -> tier 5 (RETAINED, capped)
    '2026-12-07T12:00:00.000Z', // 7th at exact 21.0 days -> still within 21d window, stays tier 5
  ];

  const expected = [
    { exposures_21d: 1, mastery_tier: 1 },
    { exposures_21d: 2, mastery_tier: 2 },
    { exposures_21d: 3, mastery_tier: 3 },
    { exposures_21d: 4, mastery_tier: 4 },
    { exposures_21d: 5, mastery_tier: 4 },
    { exposures_21d: 6, mastery_tier: 5 },
    { exposures_21d: 7, mastery_tier: 5 },
  ];

  for (let i = 0; i < timestamps.length; i += 1) {
    const next = computeNextTechniqueProgress({
      existing: current,
      completedAtIso: timestamps[i],
    });
    assert.deepEqual(next, expected[i]);
    current = {
      technique_code: 'NS-03',
      track_id: TRACK_UUIDS['no-sash'],
      last_practiced_at: timestamps[i],
      exposures_21d: next.exposures_21d,
      mastery_tier: next.mastery_tier,
    };
  }
});

test('>21-day gap resets exposures_21d to 1 and decays mastery_tier without dropping below 1', () => {
  const priorTier4: ExistingTechniqueProgress = {
    technique_code: 'NS-05',
    track_id: TRACK_UUIDS['no-sash'],
    last_practiced_at: '2026-11-01T12:00:00.000Z',
    exposures_21d: 5,
    mastery_tier: 4,
  };

  // 21 days + 1 second -> expired window: reset exposures_21d to 1, decay 4 -> 3
  const after21dPlus1s = computeNextTechniqueProgress({
    existing: priorTier4,
    completedAtIso: '2026-11-22T12:00:01.000Z',
  });
  assert.deepEqual(after21dPlus1s, { exposures_21d: 1, mastery_tier: 3 });

  // 45 days (2 missed 21-day windows): decay 4 -> 2
  const after45d = computeNextTechniqueProgress({
    existing: priorTier4,
    completedAtIso: '2026-12-16T12:00:00.000Z',
  });
  assert.deepEqual(after45d, { exposures_21d: 1, mastery_tier: 2 });

  // 120 days -> floored at tier 1
  const after120d = computeNextTechniqueProgress({
    existing: priorTier4,
    completedAtIso: '2027-03-01T12:00:00.000Z',
  });
  assert.deepEqual(after120d, { exposures_21d: 1, mastery_tier: 1 });

  // Returning within 21d after decay keeps decayed tier (doesn't drop) and increments exposures
  const followUp = computeNextTechniqueProgress({
    existing: {
      ...priorTier4,
      last_practiced_at: '2026-11-22T12:00:01.000Z',
      exposures_21d: 1,
      mastery_tier: 3,
    },
    completedAtIso: '2026-11-25T12:00:00.000Z',
  });
  assert.deepEqual(followUp, { exposures_21d: 2, mastery_tier: 3 });
});

test('deduplicates repeated techniques within one workout and excludes uncompleted phases', () => {
  const rows = buildTechniqueProgressUpserts({
    userId: 'user-2',
    blocks: [
      { phaseIndex: 1, trackId: 'VOL_1_NO_SASH', techniqueId: 'NS-01' },
      { phaseIndex: 2, trackId: 'VOL_1_NO_SASH', techniqueId: 'NS-03' },
      { phaseIndex: 3, trackId: 'VOL_1_NO_SASH', techniqueId: 'NS-03' }, // duplicate in same workout
      { phaseIndex: 7, trackId: 'VOL_1_NO_SASH', techniqueId: 'NS-36' }, // phase 7 not completed
    ],
    completedPhaseIndices: [1, 2, 3],
    trackIdBySlug: TRACK_UUIDS,
    existingByCode: {
      'NS-03': {
        technique_code: 'NS-03',
        track_id: TRACK_UUIDS['no-sash'],
        last_practiced_at: '2026-11-29T10:00:00.000Z',
        exposures_21d: 1,
        mastery_tier: 1,
      },
    },
    completedAtIso: '2026-12-01T10:00:00.000Z',
    sessionCompletedAt: null,
    streakEligible: true,
  });

  assert.equal(rows.length, 2);
  assert.deepEqual(
    rows.map((r) => ({ code: r.technique_code, exposures: r.exposures_21d, tier: r.mastery_tier })),
    [
      { code: 'NS-01', exposures: 1, tier: 1 },
      { code: 'NS-03', exposures: 2, tier: 2 },
    ]
  );
});

test('idempotent re-completion guard blocks double-counting when session is already completed or non-streak', () => {
  const alreadyCompletedRows = buildTechniqueProgressUpserts({
    userId: 'user-3',
    blocks: [{ phaseIndex: 1, trackId: 'VOL_1_NO_SASH', techniqueId: 'NS-01' }],
    completedPhaseIndices: [1],
    trackIdBySlug: TRACK_UUIDS,
    existingByCode: {},
    completedAtIso: '2026-12-01T15:00:00.000Z',
    sessionCompletedAt: '2026-12-01T14:55:00.000Z',
    streakEligible: true,
  });
  assert.deepEqual(alreadyCompletedRows, []);

  const partialSessionRows = buildTechniqueProgressUpserts({
    userId: 'user-3',
    blocks: [{ phaseIndex: 1, trackId: 'VOL_1_NO_SASH', techniqueId: 'NS-01' }],
    completedPhaseIndices: [1],
    trackIdBySlug: TRACK_UUIDS,
    existingByCode: {},
    completedAtIso: '2026-12-01T15:00:00.000Z',
    sessionCompletedAt: null,
    streakEligible: false,
  });
  assert.deepEqual(partialSessionRows, []);

  const exactTimestampRetryRows = buildTechniqueProgressUpserts({
    userId: 'user-3',
    blocks: [{ phaseIndex: 1, trackId: 'VOL_1_NO_SASH', techniqueId: 'NS-01' }],
    completedPhaseIndices: [1],
    trackIdBySlug: TRACK_UUIDS,
    existingByCode: {
      'NS-01': {
        technique_code: 'NS-01',
        track_id: TRACK_UUIDS['no-sash'],
        last_practiced_at: '2026-12-01T15:00:00.000Z',
        exposures_21d: 2,
        mastery_tier: 2,
      },
    },
    completedAtIso: '2026-12-01T15:00:00.000Z',
    sessionCompletedAt: null,
    streakEligible: true,
  });
  assert.deepEqual(exactTimestampRetryRows, []);
});

test('complete route wires student_technique_progress upsert with atomic completion guard', () => {
  const routeSrc = readFileSync(
    resolve(repoRoot, 'src/app/api/workouts/[id]/complete/route.ts'),
    'utf8'
  );
  assert.ok(routeSrc.includes('buildTechniqueProgressUpserts'));
  assert.ok(routeSrc.includes("from('student_technique_progress')"));
  assert.ok(routeSrc.includes("onConflict: 'user_id,technique_code'"));
  assert.ok(routeSrc.includes(".is('completed_at', null)"));
  assert.ok(routeSrc.includes("from('sash_tracks')"));
  assert.ok(routeSrc.includes('hydrateSpiralStateFromRows'));
  assert.ok(routeSrc.includes('completedBlockIds'));
  assert.ok(routeSrc.includes('deriveCompletedPhaseIndices'));
  assert.ok(routeSrc.includes('logErr'));
  assert.ok(routeSrc.includes('userUpdateErr'));
  assert.ok(routeSrc.includes('progressUpsertErr'));
  assert.ok(routeSrc.includes('enrollmentUpdateErr'));
});

test('per-block completion credits only completed blocks and derives phase completion only when all phase blocks finish', () => {
  const blocks = [
    { blockId: 'b-p1', phaseIndex: 1 as const, trackId: 'VOL_1_NO_SASH' as const, techniqueId: 'NS-01' },
    { blockId: 'b-p2a', phaseIndex: 2 as const, trackId: 'VOL_1_NO_SASH' as const, techniqueId: 'NS-03' },
    { blockId: 'b-p2b', phaseIndex: 2 as const, trackId: 'VOL_1_NO_SASH' as const, techniqueId: 'NS-07' },
    { blockId: 'b-p7', phaseIndex: 7 as const, trackId: 'VOL_1_NO_SASH' as const, techniqueId: 'NS-36' },
  ];

  // Completing only b-p2a leaves Phase 2 incomplete
  assert.deepEqual(deriveCompletedPhaseIndices(blocks, ['b-p1', 'b-p2a']), [1]);
  // Completing both b-p2a and b-p2b marks Phase 2 complete
  assert.deepEqual(deriveCompletedPhaseIndices(blocks, ['b-p1', 'b-p2a', 'b-p2b']), [1, 2]);

  // toggleBlockCompletion & togglePhaseCompletion work cleanly
  assert.deepEqual(toggleBlockCompletion(['b-p1'], 'b-p2a'), ['b-p1', 'b-p2a']);
  assert.deepEqual(toggleBlockCompletion(['b-p1', 'b-p2a'], 'b-p2a'), ['b-p1']);
  assert.deepEqual(togglePhaseCompletion(blocks, ['b-p1', 'b-p2a'], 2), ['b-p1', 'b-p2a', 'b-p2b']);
  assert.deepEqual(togglePhaseCompletion(blocks, ['b-p1', 'b-p2a', 'b-p2b'], 2), ['b-p1']);

  // Legacy localStorage checkedPhases migration expands full phases to block IDs
  assert.deepEqual(
    migrateSavedWorkoutCompletionState(blocks, { checkedPhases: [1, 7] }),
    ['b-p1', 'b-p7']
  );
  assert.deepEqual(
    migrateSavedWorkoutCompletionState(blocks, { completedBlockIds: ['b-p2a', 'stale-id', 'b-p2a'] }),
    ['b-p2a']
  );

  // When completedBlockIds is supplied, skipped sibling NS-07 is NOT credited
  const partialPhaseRows = buildTechniqueProgressUpserts({
    userId: 'user-4',
    blocks,
    completedBlockIds: ['b-p1', 'b-p2a', 'b-p7'],
    completedPhaseIndices: [1, 7],
    trackIdBySlug: TRACK_UUIDS,
    existingByCode: {},
    completedAtIso: '2026-12-10T12:00:00.000Z',
    sessionCompletedAt: null,
    streakEligible: true,
  });
  assert.deepEqual(
    partialPhaseRows.map((r) => r.technique_code),
    ['NS-01', 'NS-03', 'NS-36']
  );

  // hydrateSpiralStateFromRows preserves mastery tier labels & track mapping
  const spiral = hydrateSpiralStateFromRows([
    {
      technique_code: 'NS-11',
      last_practiced_at: '2026-12-01T00:00:00Z',
      exposures_21d: 5,
      mastery_tier: 4,
      sash_tracks: { slug: 'no-sash' },
    },
    {
      technique_code: 'WS-02',
      last_practiced_at: null,
      exposures_21d: 2,
      mastery_tier: 2,
      sash_tracks: { slug: 'white-sash' },
    },
  ]);
  assert.equal(spiral['NS-11'].masteryTier, 'RETAINED');
  assert.equal(spiral['NS-11'].sequenceOrder, 11);
  assert.equal(spiral['WS-02'].trackId, 'VOL_2_WHITE_SASH');
  assert.equal(spiral['WS-02'].masteryTier, 'BUILDING');
});
