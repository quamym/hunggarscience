import type { SpiralHistoryEntry, TrackId, WorkoutBlock } from '../../engine/types.ts';

export const MERZENICH_SPIRAL_WINDOW_DAYS = 21;
export const MIN_MASTERY_TIER = 1;
export const MAX_MASTERY_TIER = 5;

const MS_PER_DAY = 86_400_000;

export type TrackSlug = 'no-sash' | 'white-sash';

export interface ExistingTechniqueProgress {
  technique_code: string;
  track_id?: string | null;
  last_practiced_at: string | null;
  exposures_21d: number;
  mastery_tier: number;
}

export interface TechniqueProgressUpsertRow {
  user_id: string;
  technique_code: string;
  track_id: string;
  last_practiced_at: string;
  exposures_21d: number;
  mastery_tier: number;
}

export interface BuildTechniqueProgressUpsertsInput {
  userId: string;
  blocks: readonly (Pick<WorkoutBlock, 'phaseIndex' | 'trackId' | 'techniqueId'> & {
    blockId?: string;
  })[];
  completedBlockIds?: readonly string[];
  completedPhaseIndices?: readonly number[];
  trackIdBySlug: Readonly<Record<string, string>>;
  existingByCode: Readonly<Record<string, ExistingTechniqueProgress>>;
  completedAtIso: string;
  sessionCompletedAt?: string | null;
  streakEligible?: boolean;
}

export interface SpiralProgressRow {
  technique_code: string;
  last_practiced_at: string | null;
  exposures_21d: number;
  mastery_tier: number;
  sash_tracks?: { slug?: string } | null;
}

/**
 * Hydrates `WorkoutRequest.historyContext.spiralState` from `student_technique_progress` rows.
 */
export function hydrateSpiralStateFromRows(
  rows: readonly SpiralProgressRow[] | null | undefined
): Record<string, SpiralHistoryEntry> {
  const spiralState: Record<string, SpiralHistoryEntry> = {};
  for (const row of rows ?? []) {
    const tierLabel =
      row.mastery_tier >= 4 ? 'RETAINED' : row.mastery_tier >= 2 ? 'BUILDING' : 'NEW';
    const seqNum = Number(row.technique_code.replace(/\D/g, '')) || 1;
    spiralState[row.technique_code] = {
      techniqueId: row.technique_code,
      trackId: row.sash_tracks?.slug === 'white-sash' ? 'VOL_2_WHITE_SASH' : 'VOL_1_NO_SASH',
      lastPracticedAtUtc: row.last_practiced_at,
      exposuresLast21d: row.exposures_21d,
      masteryTier: tierLabel,
      sequenceOrder: seqNum,
    };
  }
  return spiralState;
}

/**
 * Derives completed phase indices: a phase is complete ONLY when every scheduled
 * block belonging to that `phaseIndex` is included in `completedBlockIds`.
 */
export function deriveCompletedPhaseIndices(
  blocks: readonly Pick<WorkoutBlock, 'blockId' | 'phaseIndex'>[],
  completedBlockIds: readonly string[]
): number[] {
  const completedSet = new Set(completedBlockIds);
  const phaseBlocks = new Map<number, string[]>();
  for (const blk of blocks) {
    const existing = phaseBlocks.get(blk.phaseIndex);
    if (existing) {
      existing.push(blk.blockId);
    } else {
      phaseBlocks.set(blk.phaseIndex, [blk.blockId]);
    }
  }

  const completedPhases: number[] = [];
  for (const [phaseIndex, blockIds] of phaseBlocks.entries()) {
    if (blockIds.length > 0 && blockIds.every((id) => completedSet.has(id))) {
      completedPhases.push(phaseIndex);
    }
  }
  return completedPhases.sort((a, b) => a - b);
}

export function toggleBlockCompletion(
  completedBlockIds: readonly string[],
  blockId: string
): string[] {
  return completedBlockIds.includes(blockId)
    ? completedBlockIds.filter((id) => id !== blockId)
    : [...completedBlockIds, blockId];
}

export function togglePhaseCompletion(
  blocks: readonly Pick<WorkoutBlock, 'blockId' | 'phaseIndex'>[],
  completedBlockIds: readonly string[],
  phaseIndex: number
): string[] {
  const phaseIds = blocks.filter((b) => b.phaseIndex === phaseIndex).map((b) => b.blockId);
  if (phaseIds.length === 0) return [...completedBlockIds];
  const currentSet = new Set(completedBlockIds);
  const allDone = phaseIds.every((id) => currentSet.has(id));
  if (allDone) {
    const removeSet = new Set(phaseIds);
    return completedBlockIds.filter((id) => !removeSet.has(id));
  }
  const next = [...completedBlockIds];
  for (const id of phaseIds) {
    if (!currentSet.has(id)) {
      next.push(id);
      currentSet.add(id);
    }
  }
  return next;
}

export function migrateSavedWorkoutCompletionState(
  blocks: readonly Pick<WorkoutBlock, 'blockId' | 'phaseIndex'>[],
  saved: { completedBlockIds?: unknown; checkedPhases?: unknown }
): string[] {
  const validBlockIds = new Set(blocks.map((b) => b.blockId));
  if (Array.isArray(saved.completedBlockIds)) {
    const deduped: string[] = [];
    const seen = new Set<string>();
    for (const id of saved.completedBlockIds) {
      if (typeof id === 'string' && validBlockIds.has(id) && !seen.has(id)) {
        seen.add(id);
        deduped.push(id);
      }
    }
    return deduped;
  }
  if (Array.isArray(saved.checkedPhases)) {
    const phaseSet = new Set(
      saved.checkedPhases.filter((p): p is number => typeof p === 'number')
    );
    return blocks.filter((b) => phaseSet.has(b.phaseIndex)).map((b) => b.blockId);
  }
  return [];
}

/**
 * Maps an engine TrackId to its canonical `sash_tracks.slug` value.
 */
export function trackIdToSlug(trackId: TrackId): TrackSlug {
  return trackId === 'VOL_2_WHITE_SASH' ? 'white-sash' : 'no-sash';
}

/**
 * Maps rolling 21-day exposure count to Merzenich mastery tier (1..5):
 *   1 -> Tier 1 ('NEW')
 *   2 -> Tier 2 ('BUILDING')
 *   3 -> Tier 3 ('BUILDING')
 *   4..5 -> Tier 4 ('RETAINED')
 *   6+ -> Tier 5 ('RETAINED')
 */
export function computeMasteryTierFromExposures(exposures21d: number): number {
  if (exposures21d >= 6) return 5;
  if (exposures21d >= 4) return 4;
  if (exposures21d >= 3) return 3;
  if (exposures21d >= 2) return 2;
  return 1;
}

function clampMasteryTier(tier: number): number {
  const normalized = Number.isFinite(tier) ? Math.trunc(tier) : MIN_MASTERY_TIER;
  return Math.min(MAX_MASTERY_TIER, Math.max(MIN_MASTERY_TIER, normalized));
}

/**
 * Computes the next `exposures_21d` and `mastery_tier` for a single technique
 * under the Merzenich 21-day spiral window.
 */
export function computeNextTechniqueProgress(params: {
  existing?: ExistingTechniqueProgress;
  completedAtIso: string;
}): { exposures_21d: number; mastery_tier: number } {
  const completedAtMs = Date.parse(params.completedAtIso);
  if (Number.isNaN(completedAtMs)) {
    throw new Error(`Invalid completedAtIso timestamp: ${params.completedAtIso}`);
  }

  const { existing } = params;
  if (!existing) {
    return {
      exposures_21d: 1,
      mastery_tier: MIN_MASTERY_TIER,
    };
  }

  const priorTier = clampMasteryTier(existing.mastery_tier);
  const priorMs = existing.last_practiced_at ? Date.parse(existing.last_practiced_at) : NaN;

  if (Number.isNaN(priorMs)) {
    return {
      exposures_21d: 1,
      mastery_tier: Math.max(MIN_MASTERY_TIER, priorTier - 1),
    };
  }

  const daysSinceLast = (completedAtMs - priorMs) / MS_PER_DAY;
  if (daysSinceLast > MERZENICH_SPIRAL_WINDOW_DAYS) {
    const missedWindows = Math.max(1, Math.floor(daysSinceLast / MERZENICH_SPIRAL_WINDOW_DAYS));
    return {
      exposures_21d: 1,
      mastery_tier: Math.max(MIN_MASTERY_TIER, priorTier - missedWindows),
    };
  }

  const priorExposures = Math.max(0, Math.trunc(existing.exposures_21d || 0));
  const nextExposures = priorExposures + 1;
  const exposureTier = computeMasteryTierFromExposures(nextExposures);

  return {
    exposures_21d: nextExposures,
    mastery_tier: Math.min(MAX_MASTERY_TIER, Math.max(priorTier, exposureTier)),
  };
}

/**
 * Pure builder for `public.student_technique_progress` upsert rows from a completed workout.
 * Guards idempotently against re-completion (`sessionCompletedAt` already set), non-streak
 * sessions, exact-timestamp retries, and duplicate technique blocks within one workout.
 */
export function buildTechniqueProgressUpserts(
  input: BuildTechniqueProgressUpsertsInput
): TechniqueProgressUpsertRow[] {
  if (input.sessionCompletedAt) {
    return [];
  }
  if (input.streakEligible === false) {
    return [];
  }
  if (Number.isNaN(Date.parse(input.completedAtIso))) {
    throw new Error(`Invalid completedAtIso timestamp: ${input.completedAtIso}`);
  }

  const completedBlockSet = input.completedBlockIds
    ? new Set<string>(input.completedBlockIds)
    : null;
  const completedPhaseSet = input.completedPhaseIndices
    ? new Set<number>(input.completedPhaseIndices)
    : null;

  const seenCodes = new Set<string>();
  const rows: TechniqueProgressUpsertRow[] = [];

  for (const block of input.blocks) {
    if (completedBlockSet) {
      if (block.blockId) {
        if (!completedBlockSet.has(block.blockId)) {
          continue;
        }
      } else if (completedPhaseSet && !completedPhaseSet.has(block.phaseIndex)) {
        continue;
      }
    } else if (completedPhaseSet && !completedPhaseSet.has(block.phaseIndex)) {
      continue;
    }

    const techniqueCode = block.techniqueId.trim();
    if (!techniqueCode || seenCodes.has(techniqueCode)) {
      continue;
    }
    seenCodes.add(techniqueCode);

    const existing = input.existingByCode[techniqueCode];
    if (existing?.last_practiced_at && existing.last_practiced_at === input.completedAtIso) {
      continue;
    }

    const slug = trackIdToSlug(block.trackId);
    const resolvedTrackId =
      input.trackIdBySlug[slug] ?? existing?.track_id ?? input.trackIdBySlug['no-sash'];
    if (!resolvedTrackId) {
      continue;
    }

    const { exposures_21d, mastery_tier } = computeNextTechniqueProgress({
      existing,
      completedAtIso: input.completedAtIso,
    });

    rows.push({
      user_id: input.userId,
      technique_code: techniqueCode,
      track_id: resolvedTrackId,
      last_practiced_at: input.completedAtIso,
      exposures_21d,
      mastery_tier,
    });
  }

  return rows;
}

/**
 * Strictly guards lesson progression so only an eligible LESSON workout matching
 * the student's current lesson pointer (and strictly below the Gate cap) advances it.
 */
export function shouldAdvanceLessonPointer(params: {
  workoutType?: string | null;
  completedLessonNum?: number | null;
  currentLessonNum: number;
  gateCapLesson: number;
}): boolean {
  return (
    params.workoutType === 'LESSON' &&
    typeof params.completedLessonNum === 'number' &&
    params.completedLessonNum === params.currentLessonNum &&
    params.currentLessonNum < params.gateCapLesson
  );
}
