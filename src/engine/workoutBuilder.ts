import type {
  DrillCatalogItem,
  EngineType,
  FallbackMode,
  GeneratedWorkout,
  GearItem,
  PhaseIndex,
  SpaceTier,
  SpiralHistoryEntry,
  TrackId,
  WorkoutBlock,
  WorkoutRequest,
} from './types.ts';

const MAX_ISOMETRIC_SECONDS = 600; // Baar 10-minute tendon cap
const MAX_DA_SAM_SING_CYCLES = 48; // Rubin 2x24 osteocyte saturation cap
const DA_SAM_SING_COOLDOWN_HOURS = 48;
const FIXED_NO_SASH_ANCHORS = new Set(['NS-01', 'NS-22', 'NS-36']);

const SPACE_RANK: Record<SpaceTier, number> = {
  TIGHT: 1,
  STANDARD: 2,
  OPEN: 3,
};

function makeDeterministicId(prefix: string, seedText: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seedText.length; i += 1) {
    hash ^= seedText.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${prefix}-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function hasRequiredGear(requiredGear: GearItem[], availableGear: GearItem[]): boolean {
  const availableSet = new Set<GearItem>(availableGear);
  for (const gear of requiredGear) {
    if (gear === 'NONE') {
      continue;
    }
    if (!availableSet.has(gear)) {
      return false;
    }
  }
  return true;
}

function hasInjuryConflict(
  contraindications: DrillCatalogItem['contraindicatedInjuries'],
  activeInjuries: WorkoutRequest['dailyCheckIn']['activeInjuries'],
): boolean {
  if (activeInjuries.length === 0 || contraindications.length === 0) {
    return false;
  }
  const activeSet = new Set(activeInjuries);
  return contraindications.some((zone) => activeSet.has(zone));
}

function scoreCandidate(
  item: DrillCatalogItem,
  entry: SpiralHistoryEntry | undefined,
  loopCursor: number,
  lastEngine: EngineType | null,
  nowMs: number,
): number {
  const daysSince = entry?.lastPracticedAtUtc
    ? Math.min(30, Math.max(0, (nowMs - Date.parse(entry.lastPracticedAtUtc)) / 86_400_000))
    : 21;

  // Merzenich 21-day spiral decay: unpracticed or stale drills rank higher
  const stalenessScore = Math.min(21, daysSince) * 2;
  const underExposedBonus = (entry?.exposuresLast21d ?? 0) < 3 ? 10 : 0;

  let trackBonus = 0;
  if (item.trackId === 'VOL_1_NO_SASH') {
    const match = /^NS-(\d+)$/.exec(item.techniqueId);
    const parsedSeq = match ? Number(match[1]) : item.lessonNumber;
    const seq = entry?.sequenceOrder ?? parsedSeq;
    const dist = ((seq - 1 - loopCursor) % 36 + 36) % 36;
    trackBonus = Math.max(0, 20 - dist);
  } else {
    trackBonus =
      entry?.masteryTier === 'NEW' ? 24 : entry?.masteryTier === 'BUILDING' ? 14 : 4;
  }

  // 3-Engine Pairing penalty: avoid consecutive non-neural overload
  const enginePenalty =
    lastEngine && lastEngine === item.primaryEngine && item.primaryEngine !== 'NEURAL_SKILL'
      ? -25
      : 0;

  return stalenessScore + underExposedBonus + trackBonus + enginePenalty;
}

function toWorkoutBlock(
  item: DrillCatalogItem,
  blockId: string,
  targetSeconds: number,
  isoSeconds: number,
  dssCycles: number,
  cadenceNote: string,
): WorkoutBlock {
  const isPublishedVideo = item.assetStatus === 'PUBLISHED' && Boolean(item.videoUrl);
  return {
    blockId,
    phaseIndex: item.phaseIndex,
    trackId: item.trackId,
    techniqueId: item.techniqueId,
    title: item.title,
    primaryEngine: item.primaryEngine,
    targetSeconds,
    prescription: {
      isometricHoldSec: isoSeconds > 0 ? isoSeconds : undefined,
      daSamSingCycles: dssCycles > 0 ? dssCycles : undefined,
      cadenceNote,
    },
    mediaRenderMode: isPublishedVideo ? 'VIDEO_EMBED' : 'AUDIO_CUE_CARD',
    videoUrl: isPublishedVideo ? item.videoUrl : null,
    fallbackAudioRef: item.audioRef,
    cueSummary: item.cueSummary,
    swapEligible: item.phaseIndex >= 2 && item.phaseIndex <= 6,
  };
}

function allocateDurationsProportionally(
  blocks: WorkoutBlock[],
  targetTotalSeconds: number,
): void {
  if (blocks.length === 0) {
    return;
  }
  const minBlockFloor = Math.max(
    15,
    Math.min(60, Math.floor(targetTotalSeconds / blocks.length)),
  );
  const currentSum = blocks.reduce((acc, b) => acc + b.targetSeconds, 0);
  if (currentSum <= 0) {
    const even = Math.floor(targetTotalSeconds / blocks.length);
    let remainder = targetTotalSeconds - even * blocks.length;
    for (const block of blocks) {
      block.targetSeconds = even + (remainder > 0 ? 1 : 0);
      if (remainder > 0) remainder -= 1;
    }
    return;
  }

  let assigned = 0;
  for (let i = 0; i < blocks.length; i += 1) {
    if (i === blocks.length - 1) {
      blocks[i].targetSeconds = Math.max(minBlockFloor, targetTotalSeconds - assigned);
    } else {
      const scaled = Math.max(
        minBlockFloor,
        Math.round((blocks[i].targetSeconds / currentSum) * targetTotalSeconds),
      );
      blocks[i].targetSeconds = scaled;
      assigned += scaled;
    }
  }

  // Clamp exact total cleanly without collapsing any block under 15s
  let delta = targetTotalSeconds - blocks.reduce((acc, b) => acc + b.targetSeconds, 0);
  for (let i = blocks.length - 1; i >= 0 && delta !== 0; i -= 1) {
    const cur = blocks[i].targetSeconds;
    const minKeep = Math.min(minBlockFloor, Math.max(15, cur));
    if (delta > 0) {
      blocks[i].targetSeconds = cur + delta;
      delta = 0;
    } else {
      const reducible = Math.max(0, cur - minKeep);
      const take = Math.min(reducible, -delta);
      blocks[i].targetSeconds = cur - take;
      delta += take;
    }
  }
}

export function buildStackedSafeRecovery(
  req: WorkoutRequest,
  catalog: DrillCatalogItem[],
): GeneratedWorkout {
  const totalSeconds = req.durationMinutes * 60;
  const safeCatalog = catalog.filter(
    (d) =>
      !d.spinalFlexionCrunch &&
      !d.isDaSamSing &&
      d.isometricSeconds === 0 &&
      req.unlockedTracks.includes(d.trackId) &&
      !hasInjuryConflict(d.contraindicatedInjuries, req.dailyCheckIn.activeInjuries),
  );

  const saluteItem = safeCatalog.find((d) => d.techniqueId === 'NS-01');
  const recoveryItem = safeCatalog.find((d) => d.techniqueId === 'NS-36');
  const safeMobility = safeCatalog.find((d) => d.phaseIndex === 1 && d.techniqueId !== 'NS-01');

  const defaultAudio = recoveryItem?.audioRef ??
    saluteItem?.audioRef ?? {
      overviewId: 'AUDIO_01',
      startSec: 0,
      label: 'Audio #1 — Polyvagal & Foundations Overview',
    };

  const blocks: WorkoutBlock[] = [];

  blocks.push(
    saluteItem
      ? toWorkoutBlock(
          saluteItem,
          makeDeterministicId('blk', `${req.studentId}-rec-1`),
          Math.round(totalSeconds * 0.2),
          0,
          0,
          'Nasal 3s inhale / 4s exhale vagal centering; zero joint strain.',
        )
      : {
          blockId: makeDeterministicId('blk', `${req.studentId}-rec-1`),
          phaseIndex: 1,
          trackId: 'VOL_1_NO_SASH',
          techniqueId: 'NS-01',
          title: 'Bao Quan Li — Vagal Centering & De-Escalation Breath',
          primaryEngine: 'NEURAL_SKILL',
          targetSeconds: Math.round(totalSeconds * 0.2),
          prescription: {
            cadenceNote: 'Nasal 3s inhale / 4s exhale vagal centering; zero joint strain.',
          },
          mediaRenderMode: 'AUDIO_CUE_CARD',
          videoUrl: null,
          fallbackAudioRef: defaultAudio,
          cueSummary: [
            'Stand upright or seated with neutral spine and relaxed shoulders.',
            'Press right fist lightly into left open palm 12 inches in front of sternum.',
            'Breathe slowly (3s nasal inhale / 4s exhale) to engage ventral vagal calm.',
          ],
          swapEligible: false,
        },
  );

  blocks.push(
    safeMobility
      ? toWorkoutBlock(
          safeMobility,
          makeDeterministicId('blk', `${req.studentId}-rec-2`),
          Math.round(totalSeconds * 0.35),
          0,
          0,
          'Pain-free ocular & gentle joint range exploration only.',
        )
      : {
          blockId: makeDeterministicId('blk', `${req.studentId}-rec-2`),
          phaseIndex: 1,
          trackId: 'VOL_1_NO_SASH',
          techniqueId: 'SAFE-AUDIO-STUDY',
          title: 'Guided Mental Blueprint & Audio Overview Study',
          primaryEngine: 'NEURAL_SKILL',
          targetSeconds: Math.round(totalSeconds * 0.35),
          prescription: {
            cadenceNote: 'Zero physical load; mental rehearsal & Quiet Eye visualization.',
          },
          mediaRenderMode: 'AUDIO_CUE_CARD',
          videoUrl: null,
          fallbackAudioRef: defaultAudio,
          cueSummary: [
            'Listen to the paired NotebookLM Audio Overview segment.',
            'Mentally rehearse 4-Gate Guard geometry and stance weight distribution.',
            'Zero ballistic strikes, zero isometric holds, zero spinal flexion.',
          ],
          swapEligible: false,
        },
  );

  blocks.push(
    recoveryItem
      ? toWorkoutBlock(
          recoveryItem,
          makeDeterministicId('blk', `${req.studentId}-rec-3`),
          totalSeconds - blocks[0].targetSeconds - blocks[1].targetSeconds,
          0,
          0,
          '1:2 Physiological Sigh (4s inhale / 8s exhale) + Lazar interoceptive scan.',
        )
      : {
          blockId: makeDeterministicId('blk', `${req.studentId}-rec-3`),
          phaseIndex: 7,
          trackId: 'VOL_1_NO_SASH',
          techniqueId: 'NS-36',
          title: 'Porges 1:2 Physiological Sigh & Lazar Body Scan',
          primaryEngine: 'NEURAL_SKILL',
          targetSeconds: totalSeconds - blocks[0].targetSeconds - blocks[1].targetSeconds,
          prescription: {
            cadenceNote: '4s double-inhale / 8s pursed-lip exhale for 10–12 cycles.',
          },
          mediaRenderMode: 'AUDIO_CUE_CARD',
          videoUrl: null,
          fallbackAudioRef: defaultAudio,
          cueSummary: [
            'Inhale nasally for 4 seconds (3s belly + 1s top-off sniff).',
            'Exhale slowly for 8 seconds through pursed lips (1:2 ratio).',
            'Scan feet, knees, hips, shoulders, and jaw to release all residual tone.',
          ],
          swapEligible: false,
        },
  );

  allocateDurationsProportionally(blocks, totalSeconds);
  blocks.sort((a, b) => a.phaseIndex - b.phaseIndex);

  return {
    workoutId: makeDeterministicId(
      'wkt-rec',
      `${req.studentId}-${req.durationMinutes}-${req.trackMode}`,
    ),
    effectiveDurationMinutes: req.durationMinutes,
    fallbackMode: 'STACKED_SAFE_RECOVERY',
    safetyBanners: [
      'Stacked safety constraints active: switched to Safe Recovery Template (counts 100% toward weekly streak at >=75% completion).',
    ],
    blocks,
    totalIsometricSeconds: 0,
    totalDaSamSingCycles: 0,
    nextNoSashLoopCursor: req.historyContext.noSashLoopCursor,
  };
}

interface SafetyCeilings {
  suppressedPhases: Set<PhaseIndex>;
  allowDaSamSing: boolean;
  conditioningScale: number;
  sleepCapped: boolean;
  cooldownCapped: boolean;
  safetyBanners: string[];
}

function resolveSafetyCeilings(req: WorkoutRequest, nowMs: number): SafetyCeilings {
  const safetyBanners: string[] = [];
  const suppressedPhases = new Set<PhaseIndex>();
  let allowDaSamSing = true;
  let conditioningScale = 1.0;
  let sleepCapped = false;
  let cooldownCapped = false;

  if (req.historyContext.lastDaSamSingAtUtc) {
    const lastMs = Date.parse(req.historyContext.lastDaSamSingAtUtc);
    const hoursSince = (nowMs - lastMs) / 3_600_000;
    if (!Number.isNaN(lastMs) && hoursSince < DA_SAM_SING_COOLDOWN_HOURS) {
      allowDaSamSing = false;
      cooldownCapped = true;
      safetyBanners.push(
        `Da Sam Sing excluded (${Math.max(0, Math.floor(hoursSince))}h elapsed < 48h Rubin recovery window).`,
      );
    }
  }

  if (req.dailyCheckIn.sleepHours < 6.0) {
    suppressedPhases.add(5);
    suppressedPhases.add(6);
    allowDaSamSing = false;
    sleepCapped = true;
    safetyBanners.push(
      `Walker sleep gate active (${req.dailyCheckIn.sleepHours.toFixed(1)}h < 6.0h): high-CNS phases (5–6) and Da Sam Sing suppressed; Phase 7 vagal recovery preserved.`,
    );
  } else if (req.dailyCheckIn.readinessTier === 'RED') {
    suppressedPhases.add(5);
    suppressedPhases.add(6);
    allowDaSamSing = false;
    sleepCapped = true;
    safetyBanners.push(
      'Readiness RED: high-CNS phases (5–6) and Da Sam Sing suppressed; Phase 7 vagal recovery preserved.',
    );
  } else if (req.dailyCheckIn.readinessTier === 'AMBER') {
    suppressedPhases.add(6);
    allowDaSamSing = false;
    conditioningScale = 0.7;
    safetyBanners.push(
      'Readiness AMBER: conditioning volume reduced 30% and Da Sam Sing suppressed.',
    );
  }

  return {
    suppressedPhases,
    allowDaSamSing,
    conditioningScale,
    sleepCapped,
    cooldownCapped,
    safetyBanners,
  };
}

function filterEligibleCatalog(
  req: WorkoutRequest,
  catalog: DrillCatalogItem[],
  ceilings: SafetyCeilings,
): DrillCatalogItem[] {
  const unlockedSet = new Set<TrackId>(req.unlockedTracks);
  const reqSpaceRank = SPACE_RANK[req.environment.spaceTier];

  return catalog.filter((item) => {
    // McGill absolute blocklist: zero spinal flexion crunches
    if (item.spinalFlexionCrunch) {
      return false;
    }
    if (!unlockedSet.has(item.trackId)) {
      return false;
    }
    if (ceilings.suppressedPhases.has(item.phaseIndex)) {
      return false;
    }
    if (item.isDaSamSing && !ceilings.allowDaSamSing) {
      return false;
    }
    if (SPACE_RANK[item.minSpaceTier] > reqSpaceRank) {
      return false;
    }
    if (!hasRequiredGear(item.requiredGear, req.environment.availableGear)) {
      return false;
    }
    if (hasInjuryConflict(item.contraindicatedInjuries, req.dailyCheckIn.activeInjuries)) {
      return false;
    }
    if (req.environment.audioOnly && !item.audioRef?.overviewId) {
      return false;
    }
    return true;
  });
}

function selectTrackBlocks(params: {
  trackId: TrackId;
  candidates: DrillCatalogItem[];
  targetSeconds: number;
  req: WorkoutRequest;
  nowMs: number;
  ceilings: SafetyCeilings;
  remainingIsoHeadroom: () => number;
  consumeIso: (sec: number) => void;
  remainingDssHeadroom: () => number;
  consumeDss: (cycles: number) => void;
  salt: string;
}): WorkoutBlock[] {
  const {
    trackId,
    candidates,
    targetSeconds,
    req,
    nowMs,
    ceilings,
    remainingIsoHeadroom,
    consumeIso,
    remainingDssHeadroom,
    consumeDss,
    salt,
  } = params;

  const pool = candidates.filter((c) => c.trackId === trackId);
  if (pool.length === 0 || targetSeconds <= 0) {
    return [];
  }

  const chosen: WorkoutBlock[] = [];
  const usedIds = new Set<string>();
  let accumulatedSec = 0;
  let lastEngine: EngineType | null = null;
  let stepIdx = 0;

  // First pass: ensure phase diversity across available CNS phases (preserving Phase 7 vagal recovery)
  const availablePhases = Array.from(new Set(pool.map((p) => p.phaseIndex))).sort((a, b) => a - b);

  const pickBestFromList = (list: DrillCatalogItem[]): DrillCatalogItem | null => {
    let best: DrillCatalogItem | null = null;
    let bestScore = -Infinity;
    for (const item of list) {
      if (usedIds.has(item.techniqueId)) {
        continue;
      }
      if (item.isometricSeconds > 0 && remainingIsoHeadroom() <= 0) {
        continue;
      }
      if (item.isDaSamSing && remainingDssHeadroom() <= 0) {
        continue;
      }
      const entry = req.historyContext.spiralState[item.techniqueId];
      const s = scoreCandidate(
        item,
        entry,
        req.historyContext.noSashLoopCursor,
        lastEngine,
        nowMs,
      );
      if (
        s > bestScore ||
        (s === bestScore && best !== null && item.techniqueId < best.techniqueId)
      ) {
        best = item;
        bestScore = s;
      }
    }
    return best;
  };

  const addPickedItem = (item: DrillCatalogItem): void => {
    usedIds.add(item.techniqueId);
    const isoAllowed =
      item.isometricSeconds > 0
        ? Math.min(item.isometricSeconds, remainingIsoHeadroom())
        : 0;
    consumeIso(isoAllowed);

    const dssAllowed = item.isDaSamSing
      ? Math.min(item.defaultDaSamSingCycles, remainingDssHeadroom())
      : 0;
    consumeDss(dssAllowed);

    const scaledDur = Math.max(
      90,
      Math.round(
        item.baseDurationSeconds *
          (item.primaryEngine === 'METABOLIC_CONDITIONING' ? ceilings.conditioningScale : 1),
      ),
    );

    const cadenceNote =
      item.cueSummary[0] ?? 'Maintain 7-Phase CNS precision and external focus cue.';

    chosen.push(
      toWorkoutBlock(
        item,
        makeDeterministicId('blk', `${salt}-${trackId}-${stepIdx}-${item.techniqueId}`),
        scaledDur,
        isoAllowed,
        dssAllowed,
        cadenceNote,
      ),
    );
    accumulatedSec += scaledDur;
    lastEngine = item.primaryEngine;
    stepIdx += 1;
  };

  const PHASE_TARGET_SHARE: Record<PhaseIndex, number> = {
    1: 0.13,
    2: 0.2,
    3: 0.23,
    4: 0.15,
    5: 0.11,
    6: 0.11,
    7: 0.07,
  };

  const phaseQuota = (phase: PhaseIndex): number => {
    if (targetSeconds >= 4500) {
      return ({ 1: 3, 2: 3, 3: 4, 4: 2, 5: 1, 6: 2, 7: 2 } as const)[phase];
    }
    if (targetSeconds >= 2400) {
      return ({ 1: 2, 2: 3, 3: 3, 4: 2, 5: 1, 6: 2, 7: 2 } as const)[phase];
    }
    if (targetSeconds >= 1200) {
      return ({ 1: 2, 2: 2, 3: 2, 4: 1, 5: 1, 6: 1, 7: 2 } as const)[phase];
    }
    return 1;
  };

  // Pass 1: Structured 7-Phase Full-Workout Skeleton (role & functional diversity per phase)
  const chosenPhaseCounts: Record<number, number> = {};
  const chosenPhaseSec: Record<number, number> = {};
  const chosenGroupsByPhase: Record<number, Set<number>> = {};
  const phase2HasTendon: Set<number> = new Set();
  const phase2HasNeural: Set<number> = new Set();

  const pickStructuredForPhase = (phase: PhaseIndex): DrillCatalogItem | null => {
    const phaseCandidates = pool.filter((p) => p.phaseIndex === phase && !usedIds.has(p.techniqueId));
    if (phaseCandidates.length === 0) return null;

    if (phase === 1) {
      // Always start classes with Salute (NS-01) and Joint CARs (NS-22) before Ukemi extras
      if (!usedIds.has('NS-01')) {
        const sal = phaseCandidates.find((p) => p.techniqueId === 'NS-01');
        if (sal) return sal;
      }
      if (!usedIds.has('NS-22')) {
        const cars = phaseCandidates.find((p) => p.techniqueId === 'NS-22');
        if (cars) return cars;
      }
    }

    if (phase === 7) {
      // Never omit Pores 1:2 Vagal Sigh closing ritual (NS-36)
      if (!usedIds.has('NS-36')) {
        const sigh = phaseCandidates.find((p) => p.techniqueId === 'NS-36');
        if (sigh) return sigh;
      }
    }

    if (phase === 2) {
      if (!phase2HasTendon.has(1)) {
        const stances = phaseCandidates.filter((p) => p.primaryEngine === 'STRUCTURAL_TENDON');
        const pickedStance = pickBestFromList(stances);
        if (pickedStance) {
          phase2HasTendon.add(1);
          return pickedStance;
        }
      }
      if (!phase2HasNeural.has(1)) {
        const footwork = phaseCandidates.filter((p) => p.primaryEngine === 'NEURAL_SKILL');
        const pickedFootwork = pickBestFromList(footwork);
        if (pickedFootwork) {
          phase2HasNeural.add(1);
          return pickedFootwork;
        }
      }
    }

    const usedGroups = chosenGroupsByPhase[phase] ?? new Set<number>();
    const unusedGroupPool = phaseCandidates.filter((p) => !usedGroups.has(p.coreEngineGroup));
    const preferredPool = unusedGroupPool.length > 0 ? unusedGroupPool : phaseCandidates;
    return pickBestFromList(preferredPool);
  };

  const maxAffordableBlocks = Math.max(2, Math.floor(targetSeconds / 75));

  const usedGroupsGlobal = new Set<number>();
  const recordPickedMeta = (picked: DrillCatalogItem) => {
    usedGroupsGlobal.add(picked.coreEngineGroup);
    chosenPhaseCounts[picked.phaseIndex] = (chosenPhaseCounts[picked.phaseIndex] ?? 0) + 1;
    const lastBlk = chosen[chosen.length - 1];
    chosenPhaseSec[picked.phaseIndex] =
      (chosenPhaseSec[picked.phaseIndex] ?? 0) + lastBlk.targetSeconds;
    if (!chosenGroupsByPhase[picked.phaseIndex]) chosenGroupsByPhase[picked.phaseIndex] = new Set();
    chosenGroupsByPhase[picked.phaseIndex].add(picked.coreEngineGroup);
  };

  // Pass 1A: Ensure 1 anchor block across every available CNS phase in monotonic order
  for (const phase of availablePhases) {
    if (chosen.length >= maxAffordableBlocks) break;
    const picked = pickStructuredForPhase(phase);
    if (picked) {
      addPickedItem(picked);
      recordPickedMeta(picked);
    }
  }

  // Pass 1B: Fill phase quotas so Warmup (Salute + CARs), Stances + Footwork,
  // Strikes + Bridges + Kicks, Phase 4 Combos, Core/Bag/Bone, and PNF CRAC + Vagal Sigh are complete.
  for (const phase of availablePhases) {
    const quota = phaseQuota(phase);
    while ((chosenPhaseCounts[phase] ?? 0) < quota && chosen.length < maxAffordableBlocks) {
      const picked = pickStructuredForPhase(phase);
      if (!picked) break;
      addPickedItem(picked);
      recordPickedMeta(picked);
    }
  }

  // Pass 2: Top up remaining time budget proportionally across underrepresented phases & functional groups
  while (accumulatedSec < targetSeconds && chosen.length < maxAffordableBlocks) {
    const remainingPool = pool.filter(
      (p) =>
        !usedIds.has(p.techniqueId) &&
        !(p.isometricSeconds > 0 && remainingIsoHeadroom() <= 0) &&
        !(p.isDaSamSing && remainingDssHeadroom() <= 0),
    );
    if (remainingPool.length === 0) break;

    let bestGap = -Infinity;
    let targetPhase: PhaseIndex | null = null;
    for (const p of availablePhases) {
      const hasMore = remainingPool.some((item) => item.phaseIndex === p);
      if (!hasMore) continue;
      const currentShare = (chosenPhaseSec[p] ?? 0) / Math.max(1, targetSeconds);
      const gap = PHASE_TARGET_SHARE[p] - currentShare;
      if (gap > bestGap) {
        bestGap = gap;
        targetPhase = p;
      }
    }

    const phasePool =
      targetPhase !== null
        ? remainingPool.filter((item) => item.phaseIndex === targetPhase)
        : remainingPool;
    const unusedPhaseGroups = phasePool.filter((item) => !usedGroupsGlobal.has(item.coreEngineGroup));
    const preferredPhasePool = unusedPhaseGroups.length > 0 ? unusedPhaseGroups : phasePool;
    const picked = pickBestFromList(preferredPhasePool) ?? pickBestFromList(remainingPool);
    if (!picked) break;
    addPickedItem(picked);
    recordPickedMeta(picked);
  }

  allocateDurationsProportionally(chosen, targetSeconds);
  return chosen;
}

export function buildWorkout(
  req: WorkoutRequest,
  catalog: DrillCatalogItem[],
  nowUtc: string,
): GeneratedWorkout {
  const nowMs = Date.parse(nowUtc);
  if (Number.isNaN(nowMs)) {
    throw new Error(`Invalid nowUtc timestamp: ${nowUtc}`);
  }

  const ceilings = resolveSafetyCeilings(req, nowMs);
  const eligible = filterEligibleCatalog(req, catalog, ceilings);

  const mainEligible = eligible.filter((d) => d.phaseIndex >= 2 && d.phaseIndex <= 4);
  const hasMultipleExclusions =
    ceilings.sleepCapped || ceilings.cooldownCapped || req.dailyCheckIn.activeInjuries.length >= 2;
  const baselinePool = catalog.filter(
    (d) => !d.spinalFlexionCrunch && req.unlockedTracks.includes(d.trackId),
  );

  if (
    eligible.length === 0 ||
    mainEligible.length < 3 ||
    (hasMultipleExclusions &&
      baselinePool.length > 0 &&
      eligible.length < Math.ceil(baselinePool.length * 0.35))
  ) {
    return buildStackedSafeRecovery(req, catalog);
  }

  const totalSeconds = req.durationMinutes * 60;
  const hasNoSash = eligible.some((d) => d.trackId === 'VOL_1_NO_SASH');
  const hasWhiteSash =
    req.unlockedTracks.includes('VOL_2_WHITE_SASH') &&
    eligible.some((d) => d.trackId === 'VOL_2_WHITE_SASH');

  let noSashRatio = 1.0;
  let whiteSashRatio = 0.0;

  if (req.trackMode === 'CONCURRENT_30_70' && hasNoSash && hasWhiteSash) {
    noSashRatio = 0.3;
    whiteSashRatio = 0.7;
  } else if (req.trackMode === 'CONCURRENT_50_50' && hasNoSash && hasWhiteSash) {
    noSashRatio = 0.5;
    whiteSashRatio = 0.5;
  } else if (req.trackMode === 'SINGLE_WHITE_SASH' && hasWhiteSash) {
    noSashRatio = 0.0;
    whiteSashRatio = 1.0;
  } else if (req.trackMode !== 'SINGLE_NO_SASH' && !hasWhiteSash) {
    ceilings.safetyBanners.push(
      'White Sash track not yet unlocked or seeded: running 100% Vol 1 No Sash spiral.',
    );
  }

  let runningIsoSec = 0;
  let runningDssCycles = 0;

  const remainingIsoHeadroom = (): number => Math.max(0, MAX_ISOMETRIC_SECONDS - runningIsoSec);
  const consumeIso = (sec: number): void => {
    runningIsoSec = Math.min(MAX_ISOMETRIC_SECONDS, runningIsoSec + Math.max(0, sec));
  };
  const remainingDssHeadroom = (): number =>
    Math.max(0, MAX_DA_SAM_SING_CYCLES - runningDssCycles);
  const consumeDss = (cycles: number): void => {
    runningDssCycles = Math.min(MAX_DA_SAM_SING_CYCLES, runningDssCycles + Math.max(0, cycles));
  };

  const salt = `${req.studentId}-${req.durationMinutes}-${req.trackMode}-${nowUtc}`;
  const noSashTargetSec =
    whiteSashRatio === 0 ? totalSeconds : Math.round(totalSeconds * noSashRatio);
  const whiteSashTargetSec = totalSeconds - noSashTargetSec;

  const blocks: WorkoutBlock[] = [];
  if (noSashTargetSec > 0) {
    blocks.push(
      ...selectTrackBlocks({
        trackId: 'VOL_1_NO_SASH',
        candidates: eligible,
        targetSeconds: noSashTargetSec,
        req,
        nowMs,
        ceilings,
        remainingIsoHeadroom,
        consumeIso,
        remainingDssHeadroom,
        consumeDss,
        salt,
      }),
    );
  }

  if (whiteSashTargetSec > 0) {
    blocks.push(
      ...selectTrackBlocks({
        trackId: 'VOL_2_WHITE_SASH',
        candidates: eligible,
        targetSeconds: whiteSashTargetSec,
        req,
        nowMs,
        ceilings,
        remainingIsoHeadroom,
        consumeIso,
        remainingDssHeadroom,
        consumeDss,
        salt,
      }),
    );
  }

  if (blocks.length === 0) {
    return buildStackedSafeRecovery(req, catalog);
  }

  // Hard monotonic CNS Fatigue Gradient sort (Phase 1 -> Phase 7)
  blocks.sort((a, b) => {
    if (a.phaseIndex !== b.phaseIndex) {
      return a.phaseIndex - b.phaseIndex;
    }
    return a.techniqueId.localeCompare(b.techniqueId);
  });

  // Compute exact final totals from blocks
  const totalIsometricSeconds = blocks.reduce(
    (sum, b) => sum + (b.prescription.isometricHoldSec ?? 0),
    0,
  );
  const totalDaSamSingCycles = blocks.reduce(
    (sum, b) => sum + (b.prescription.daSamSingCycles ?? 0),
    0,
  );

  // Advance No Sash front-to-back loop cursor modularly across Phase 2–6 rotating drills
  // (excluding fixed Phase 1/7 anchors NS-01, NS-22, and NS-36 so cursor never locks at 0).
  const currentCursor = ((Math.trunc(req.historyContext.noSashLoopCursor) % 36) + 36) % 36;
  let minForwardDist = Infinity;
  for (const block of blocks) {
    if (
      block.trackId !== 'VOL_1_NO_SASH' ||
      block.phaseIndex < 2 ||
      block.phaseIndex > 6 ||
      FIXED_NO_SASH_ANCHORS.has(block.techniqueId)
    ) {
      continue;
    }
    const entry = req.historyContext.spiralState[block.techniqueId];
    const match = /^NS-(\d+)$/.exec(block.techniqueId);
    const seq = entry?.sequenceOrder ?? (match ? Number(match[1]) : 0);
    if (!Number.isFinite(seq) || seq <= 0) {
      continue;
    }
    const pos = ((Math.trunc(seq) - 1) % 36 + 36) % 36;
    const dist = ((pos - currentCursor) % 36 + 36) % 36;
    if (dist < minForwardDist) {
      minForwardDist = dist;
    }
  }
  let nextNoSashLoopCursor = currentCursor;
  if (Number.isFinite(minForwardDist)) {
    const candidate = (currentCursor + minForwardDist + 1) % 36;
    nextNoSashLoopCursor = candidate === currentCursor ? (currentCursor + 1) % 36 : candidate;
  }

  let fallbackMode: FallbackMode = 'NONE';
  if (ceilings.sleepCapped) {
    fallbackMode = 'SLEEP_CAP';
  } else if (ceilings.cooldownCapped) {
    fallbackMode = 'COOLDOWN_CAP';
  }

  return {
    workoutId: makeDeterministicId('wkt', salt),
    effectiveDurationMinutes: req.durationMinutes,
    fallbackMode,
    safetyBanners: ceilings.safetyBanners,
    blocks,
    totalIsometricSeconds,
    totalDaSamSingCycles,
    nextNoSashLoopCursor,
  };
}

export function resolveDrillSwap(
  workout: GeneratedWorkout,
  targetBlockId: string,
  req: WorkoutRequest,
  catalog: DrillCatalogItem[],
  nowUtc: string,
): WorkoutBlock | null {
  const nowMs = Date.parse(nowUtc);
  if (Number.isNaN(nowMs)) {
    throw new Error(`Invalid nowUtc timestamp: ${nowUtc}`);
  }

  const targetBlock = workout.blocks.find((b) => b.blockId === targetBlockId);
  if (!targetBlock || !targetBlock.swapEligible) {
    return null;
  }

  const ceilings = resolveSafetyCeilings(req, nowMs);
  const eligible = filterEligibleCatalog(req, catalog, ceilings);

  const usedTechniqueIds = new Set(workout.blocks.map((b) => b.techniqueId));
  const otherIsoSec = workout.blocks.reduce(
    (sum, b) =>
      b.blockId === targetBlockId ? sum : sum + (b.prescription.isometricHoldSec ?? 0),
    0,
  );
  const otherDssCycles = workout.blocks.reduce(
    (sum, b) =>
      b.blockId === targetBlockId ? sum : sum + (b.prescription.daSamSingCycles ?? 0),
    0,
  );

  const remainingIso = Math.max(0, MAX_ISOMETRIC_SECONDS - otherIsoSec);
  const remainingDss = Math.max(0, MAX_DA_SAM_SING_CYCLES - otherDssCycles);

  const candidates = eligible.filter(
    (item) =>
      item.phaseIndex === targetBlock.phaseIndex &&
      item.trackId === targetBlock.trackId &&
      item.techniqueId !== targetBlock.techniqueId &&
      !usedTechniqueIds.has(item.techniqueId) &&
      (!item.isDaSamSing || remainingDss > 0),
  );

  if (candidates.length === 0) {
    return null;
  }

  let best: DrillCatalogItem | null = null;
  let bestScore = -Infinity;

  for (const item of candidates) {
    if (item.isometricSeconds > 0 && remainingIso <= 0) {
      continue;
    }
    const entry = req.historyContext.spiralState[item.techniqueId];
    const s = scoreCandidate(
      item,
      entry,
      req.historyContext.noSashLoopCursor,
      targetBlock.primaryEngine,
      nowMs,
    );
    if (
      s > bestScore ||
      (s === bestScore && best !== null && item.techniqueId < best.techniqueId)
    ) {
      best = item;
      bestScore = s;
    }
  }

  if (!best) {
    return null;
  }

  const isoHold =
    best.isometricSeconds > 0 ? Math.min(best.isometricSeconds, remainingIso) : 0;
  const dssCycles = best.isDaSamSing
    ? Math.min(best.defaultDaSamSingCycles, remainingDss)
    : 0;

  return toWorkoutBlock(
    best,
    makeDeterministicId('blk-swap', `${targetBlockId}-${best.techniqueId}`),
    targetBlock.targetSeconds,
    isoHold,
    dssCycles,
    best.cueSummary[0] ?? 'Maintain 7-Phase CNS alignment.',
  );
}
