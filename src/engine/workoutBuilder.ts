import type {
  BlockCoachingDetail,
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
  WorkoutBriefing,
  WorkoutRequest,
} from './types.ts';
import type { LessonWorkoutPlan } from '../data/lessonWorkouts.ts';
import {
  buildCoachingForBlock,
  buildDefaultSpiralBriefing,
} from '../lib/workouts/workoutEnricher.ts';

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
  reviewCodes?: ReadonlySet<string>,
): number {
  const daysSince = entry?.lastPracticedAtUtc
    ? Math.min(30, Math.max(0, (nowMs - Date.parse(entry.lastPracticedAtUtc)) / 86_400_000))
    : 21;

  // Merzenich 21-day spiral decay: unpracticed or stale drills rank higher
  const stalenessScore = Math.min(21, daysSince) * 2;
  const underExposedBonus = (entry?.exposuresLast21d ?? 0) < 3 ? 10 : 0;
  const reviewBonus = reviewCodes?.has(item.techniqueId.toUpperCase()) ? 100 : 0;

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

  return stalenessScore + underExposedBonus + reviewBonus + trackBonus + enginePenalty;
}

const MINOR_PUSH_UP_RE =
  /\b(?:\d+\s*×\s*\d+(?:–\d+)?\s*)?(?:\d+\s+)?(?:eccentric\s+)?2-Knuckle\s+Push-Ups\b/gi;

export function isUnder13Minor(
  req: Pick<WorkoutRequest, 'isMinorStudent' | 'studentAgeYears'>,
): boolean {
  if (!req.isMinorStudent) {
    return false;
  }
  if (typeof req.studentAgeYears === 'number' && Number.isFinite(req.studentAgeYears)) {
    return req.studentAgeYears < 13;
  }
  // Conservative safety fallback when <18 age/DOB is unknown: no Heavy Bag (mitts/shields only)
  return true;
}

export interface MinorPrescriptionCapsInput {
  techniqueId: string;
  title: string;
  isoAllowed: number;
  minorHorseIsoUsed: number;
  isMinor: boolean;
  isUnder13: boolean;
  cadenceNote: string;
  requiredGear?: GearItem[];
  dssAllowed?: number;
  prescription: {
    setsLabel: string;
    repsOrHoldLabel: string;
    restLabel: string;
    tempoOrBreathLabel: string;
  };
}

export interface MinorPrescriptionCapsResult {
  isoAllowed: number;
  minorHorseIsoDelta: number;
  title: string;
  cadenceNote: string;
  prescription: {
    setsLabel: string;
    repsOrHoldLabel: string;
    restLabel: string;
    tempoOrBreathLabel: string;
  };
  banners: string[];
}

export function applyMinorPrescriptionCaps(
  input: MinorPrescriptionCapsInput,
): MinorPrescriptionCapsResult {
  let isoAllowed = input.isoAllowed;
  let minorHorseIsoDelta = 0;
  let title = input.title;
  let cadenceNote = input.cadenceNote;
  const prescription = { ...input.prescription };
  const banners: string[] = [];

  if (!input.isMinor) {
    return { isoAllowed, minorHorseIsoDelta, title, cadenceNote, prescription, banners };
  }

  // NS-03: Sei Ping Ma capped at <= 45s/set, <= 90s session total (shallow 45°-50°)
  if (input.techniqueId === 'NS-03' && isoAllowed > 0) {
    const minorRemaining = Math.max(0, 90 - input.minorHorseIsoUsed);
    isoAllowed = Math.min(isoAllowed, 45, minorRemaining);
    minorHorseIsoDelta = isoAllowed;
    if (isoAllowed > 0) {
      prescription.repsOrHoldLabel = `Youth-capped hold (${isoAllowed}s max, shallow 45°–50°)`;
      cadenceNote = `Youth-capped Sei Ping Ma (${isoAllowed}s max, shallow 45°–50°, relaxed nasal breath).`;
    }
  }

  // NS-35: never prescribe full-body 2-Knuckle Push-Ups to <18 students
  if (input.techniqueId === 'NS-35') {
    const replaced = prescription.repsOrHoldLabel.replace(
      MINOR_PUSH_UP_RE,
      'wall-incline or knee-plank 2-knuckle holds (5mm pinky-side gap)',
    );
    prescription.repsOrHoldLabel =
      replaced !== prescription.repsOrHoldLabel
        ? replaced
        : /push-?up/i.test(prescription.repsOrHoldLabel)
          ? 'Wall-incline or knee-plank 2-knuckle holds (5mm pinky-side gap)'
          : prescription.repsOrHoldLabel;
    cadenceNote = cadenceNote.replace(
      MINOR_PUSH_UP_RE,
      'wall-incline or knee-plank 2-knuckle holds (5mm pinky-side gap)',
    );
  }

  // NS-33: <18 zero bone-on-bone limb clashes (5-Star air-gap mirror at 60 BPM)
  if (input.techniqueId === 'NS-33' && (input.dssAllowed ?? 0) > 0) {
    prescription.repsOrHoldLabel = `${Math.min(input.dssAllowed ?? 24, 48)} light taps (15–20% pool noodle / open palm; zero limb clashes)`;
    prescription.tempoOrBreathLabel =
      'Partner-supervised muscular belly ONLY (5-Star: 15–30 cm air-gap mirror at 60 BPM)';
  }

  // NS-34 / Heavy Bag tiered youth rule (2026-12-31 live ruling):
  //   - Ages 13–17: wrapped & gloved Heavy Bag <= 50% (no bare Heavy Bag)
  //   - Under 13: no Heavy Bag — focus mitts / shields only
  const isHeavyBagDrill =
    input.techniqueId === 'NS-34' || Boolean(input.requiredGear?.includes('HEAVY_BAG'));
  if (isHeavyBagDrill) {
    if (input.isUnder13) {
      title = title.replace(/Heavy Bag/gi, 'Focus Mitts / Shields');
      prescription.repsOrHoldLabel =
        'Focus mitts / shields or shadow rounds (no heavy bag <13)';
      prescription.tempoOrBreathLabel = 'Crisp root & snap — mitts/shields only (<13)';
      cadenceNote =
        'Under 13: no Heavy Bag needed — focus mitts / shields or empty-air snap rounds only.';
      banners.push(
        'Under-13 youth rule: Heavy Bag replaced with focus mitts / shields or shadow rounds.',
      );
    } else {
      prescription.repsOrHoldLabel =
        'Wrapped & gloved Heavy Bag <= 50% technique rounds (no bare bag)';
      prescription.tempoOrBreathLabel = 'Wrapped & gloved, <= 50% power, rooted heels';
      cadenceNote =
        'Ages 13–17: wrapped & gloved Heavy Bag <= 50% technique rounds only (no bare Heavy Bag).';
      banners.push(
        'Ages 13–17 youth rule: wrapped & gloved Heavy Bag capped at <= 50% (no bare Heavy Bag).',
      );
    }
  }

  return { isoAllowed, minorHorseIsoDelta, title, cadenceNote, prescription, banners };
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
          title: 'Pou Kuen Lai — Vagal Centering & De-Escalation Breath',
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

  const recoveryWorkout: GeneratedWorkout = {
    workoutId: makeDeterministicId(
      'wkt-rec',
      `${req.studentId}-${req.durationMinutes}-${req.trackMode}`,
    ),
    effectiveDurationMinutes: req.durationMinutes,
    fallbackMode: 'STACKED_SAFE_RECOVERY',
    safetyBanners: [
      'Stacked safety constraints active: switched to Safe Recovery Template (counts 100% toward weekly streak at >=75% completion).',
    ],
    blocks: blocks.map((blk) => ({
      ...blk,
      coaching: buildCoachingForBlock(blk, {
        durationMinutes: req.durationMinutes,
        hasPartner: req.environment.availableGear.includes('PARTNER'),
        hasHeavyBag: req.environment.availableGear.includes('HEAVY_BAG'),
        isMinor: Boolean(req.isMinorStudent),
      }),
    })),
    totalIsometricSeconds: 0,
    totalDaSamSingCycles: 0,
    nextNoSashLoopCursor: req.historyContext.noSashLoopCursor,
  };
  recoveryWorkout.briefing = buildDefaultSpiralBriefing(recoveryWorkout, {
    hasPartner: req.environment.availableGear.includes('PARTNER'),
    isMinor: Boolean(req.isMinorStudent),
  });
  return recoveryWorkout;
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
    if (item.isDaSamSing && !req.environment.availableGear.includes('PARTNER')) {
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
  const reviewCodes = req.reviewTechniqueCodes?.length
    ? new Set(req.reviewTechniqueCodes.map((c) => c.trim().toUpperCase()).filter(Boolean))
    : undefined;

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
        reviewCodes,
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

  // Compute exact final totals from blocks (isometric total recomputed post minor-caps)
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

  const hasPartner = req.environment.availableGear.includes('PARTNER');
  const hasHeavyBag = req.environment.availableGear.includes('HEAVY_BAG');
  const isMinor = Boolean(req.isMinorStudent);
  const under13 = isUnder13Minor(req);
  let minorHorseIsoUsed = 0;

  const catalogByCode = new Map<string, DrillCatalogItem>();
  for (const item of catalog) {
    if (!catalogByCode.has(item.techniqueId)) {
      catalogByCode.set(item.techniqueId, item);
    }
  }

  const spiralBannerDedup = new Set<string>(ceilings.safetyBanners);
  const enrichedBlocks = blocks.map((blk) => {
    const baseCoaching = buildCoachingForBlock(blk, {
      durationMinutes: req.durationMinutes,
      hasPartner,
      hasHeavyBag,
      isMinor,
    });
    const capped = applyMinorPrescriptionCaps({
      techniqueId: blk.techniqueId,
      title: blk.title,
      isoAllowed: blk.prescription.isometricHoldSec ?? 0,
      minorHorseIsoUsed,
      isMinor,
      isUnder13: under13,
      cadenceNote: blk.prescription.cadenceNote,
      requiredGear: catalogByCode.get(blk.techniqueId)?.requiredGear,
      dssAllowed: blk.prescription.daSamSingCycles ?? 0,
      prescription: {
        setsLabel: baseCoaching.setsLabel,
        repsOrHoldLabel: baseCoaching.repsOrHoldLabel,
        restLabel: baseCoaching.restLabel,
        tempoOrBreathLabel: baseCoaching.tempoOrBreathLabel,
      },
    });
    minorHorseIsoUsed += capped.minorHorseIsoDelta;
    for (const msg of capped.banners) {
      if (!spiralBannerDedup.has(msg)) {
        spiralBannerDedup.add(msg);
        ceilings.safetyBanners.push(msg);
      }
    }
    return {
      ...blk,
      title: capped.title,
      prescription: {
        ...blk.prescription,
        isometricHoldSec: capped.isoAllowed > 0 ? capped.isoAllowed : undefined,
        cadenceNote: capped.cadenceNote,
      },
      coaching: {
        ...baseCoaching,
        ...capped.prescription,
      },
    };
  });

  const finalIso = enrichedBlocks.reduce(
    (sum, b) => sum + (b.prescription.isometricHoldSec ?? 0),
    0,
  );
  const isReviewSession = Boolean(req.reviewTechniqueCodes && req.reviewTechniqueCodes.length > 0);

  const spiralWorkout: GeneratedWorkout = {
    workoutId: makeDeterministicId('wkt', salt),
    effectiveDurationMinutes: req.durationMinutes,
    fallbackMode,
    safetyBanners: ceilings.safetyBanners,
    blocks: enrichedBlocks,
    totalIsometricSeconds: finalIso,
    totalDaSamSingCycles,
    nextNoSashLoopCursor,
  };
  spiralWorkout.briefing = buildDefaultSpiralBriefing(spiralWorkout, {
    hasPartner,
    isMinor,
    isReviewSession,
    reviewCount: req.reviewTechniqueCodes?.length,
  });
  return spiralWorkout;
}

export function buildLessonWorkout(
  req: WorkoutRequest,
  lessonPlan: LessonWorkoutPlan,
  catalog: DrillCatalogItem[],
  nowUtc: string,
): GeneratedWorkout {
  const nowMs = Date.parse(nowUtc);
  if (Number.isNaN(nowMs)) {
    throw new Error(`Invalid nowUtc timestamp: ${nowUtc}`);
  }

  const ceilings = resolveSafetyCeilings(req, nowMs);
  const safetyBanners = [...ceilings.safetyBanners];
  const hasPartner = req.environment.availableGear.includes('PARTNER');
  const hasHeavyBag = req.environment.availableGear.includes('HEAVY_BAG');
  const isMinor = Boolean(req.isMinorStudent);
  const under13 = isUnder13Minor(req);
  const durationKey = `d${req.durationMinutes}` as const;

  const catalogByCode = new Map<string, DrillCatalogItem>();
  for (const item of catalog) {
    if (!item.spinalFlexionCrunch && !catalogByCode.has(item.techniqueId)) {
      catalogByCode.set(item.techniqueId, item);
    }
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

  const salt = `${req.studentId}-L${lessonPlan.lessonNumber}-${req.durationMinutes}-${nowUtc}`;
  const built: Array<{ orderIdx: number; block: WorkoutBlock }> = [];
  const usedSubstitutes = new Set<string>();
  const bannerDedup = new Set<string>(safetyBanners);
  const pushBanner = (msg: string): void => {
    if (!bannerDedup.has(msg)) {
      bannerDedup.add(msg);
      safetyBanners.push(msg);
    }
  };

  if (isMinor) {
    pushBanner(
      under13
        ? 'Youth-safe mode active (<13): Sei Ping Ma <=45s/set (<=90s total); wall/knee 2-knuckle holds; zero wall-bag/5-Star clashes; no Heavy Bag (mitts/shields only); adult-supervised topical Dit Da only; food-first nutrition.'
        : 'Youth-safe mode active (13–17): Sei Ping Ma <=45s/set (<=90s total); wall/knee 2-knuckle holds; zero wall-bag/5-Star clashes; wrapped & gloved Heavy Bag <=50% (no bare bag); adult-supervised topical Dit Da only; food-first nutrition.',
    );
  }

  let minorHorseIsoTotal = 0;

  for (let i = 0; i < lessonPlan.drills.length; i += 1) {
    const spec = lessonPlan.drills[i];
    if (ceilings.suppressedPhases.has(spec.phaseIndex)) {
      continue;
    }

    const dosage = spec.dosage[durationKey];
    let targetItem = catalogByCode.get(spec.techniqueId);
    let overrideTitle = spec.titleOverride;
    let overrideSoloNote = spec.soloNote;
    let overridePrescription:
      | {
          setsLabel: string;
          repsOrHoldLabel: string;
          restLabel: string;
          tempoOrBreathLabel: string;
        }
      | undefined = {
      setsLabel: dosage.setsLabel,
      repsOrHoldLabel: dosage.repsOrHoldLabel,
      restLabel: dosage.restLabel,
      tempoOrBreathLabel: dosage.tempoOrBreathLabel,
    };
    let effectiveIsoRequested = dosage.isometricSeconds ?? 0;
    let effectiveDssRequested = dosage.daSamSingCycles ?? 0;

    // 1. Handle Da Sam Sing (NS-33) cooldown, solo hard block & minor safety
    if (spec.techniqueId === 'NS-33') {
      if (!ceilings.allowDaSamSing) {
        continue;
      }
      if (!hasPartner) {
        const wristSub = catalogByCode.get('NS-35');
        if (!wristSub) {
          pushBanner('Da Sam Sing omitted (solo mode — never strike walls or hard objects).');
          continue;
        }
        targetItem = wristSub;
        overrideTitle = 'Solo Wrist-Column Isometrics (Replaces Da Sam Sing)';
        overrideSoloNote =
          'SOLO SAFETY BLOCK: Never strike walls, poles, or hard objects solo. Run 2-Knuckle wall/knee plank + Fu Jow tennis-ball crushes instead.';
        overridePrescription = {
          setsLabel: '2 sets',
          repsOrHoldLabel: '25s 2-Knuckle Plank + 3×10s Fu Jow crush',
          restLabel: '30s rest',
          tempoOrBreathLabel: '5mm gap under pinky side',
        };
        effectiveIsoRequested = 40;
        effectiveDssRequested = 0;
        pushBanner(
          'Solo training active: Da Sam Sing (NS-33) swapped safely to Wrist-Column Isometrics (NS-35A) — never strike walls/poles solo.',
        );
      }
    }

    if (!targetItem || targetItem.spinalFlexionCrunch) {
      continue;
    }

    // 2. Check active injury contraindications (Phase 1/7 anchors NS-01 & NS-36 have [])
    if (
      hasInjuryConflict(targetItem.contraindicatedInjuries, req.dailyCheckIn.activeInjuries) &&
      targetItem.techniqueId !== 'NS-01' &&
      targetItem.techniqueId !== 'NS-36'
    ) {
      const matchedZone = req.dailyCheckIn.activeInjuries.find((z) =>
        targetItem!.contraindicatedInjuries.includes(z),
      );
      const subCandidate = catalog.find(
        (c) =>
          !c.spinalFlexionCrunch &&
          c.phaseIndex === spec.phaseIndex &&
          c.techniqueId !== targetItem!.techniqueId &&
          !usedSubstitutes.has(c.techniqueId) &&
          !hasInjuryConflict(c.contraindicatedInjuries, req.dailyCheckIn.activeInjuries) &&
          (!c.isDaSamSing || (ceilings.allowDaSamSing && hasPartner)) &&
          (c.isometricSeconds === 0 || remainingIsoHeadroom() > 0),
      );

      if (subCandidate) {
        pushBanner(
          `Adapted for ${matchedZone?.replace('_', ' ') ?? 'joint'} soreness: swapped ${targetItem.techniqueId} → ${subCandidate.techniqueId}.`,
        );
        usedSubstitutes.add(subCandidate.techniqueId);
        targetItem = subCandidate;
        overrideTitle = `${subCandidate.title} (Soreness-Safe Swap)`;
        overridePrescription = undefined;
        overrideSoloNote = undefined;
        effectiveIsoRequested = subCandidate.isometricSeconds;
        effectiveDssRequested = subCandidate.isDaSamSing ? subCandidate.defaultDaSamSingCycles : 0;
      } else {
        pushBanner(
          `Skipped ${targetItem.techniqueId} due to active ${matchedZone?.replace('_', ' ') ?? 'joint'} soreness.`,
        );
        continue;
      }
    }

    // 3. Enforce Baar <= 600s isometric cap & Rubin <= 48 Da Sam Sing cap
    const preCapIso =
      effectiveIsoRequested > 0 ? Math.min(effectiveIsoRequested, remainingIsoHeadroom()) : 0;
    const dssAllowed =
      targetItem.isDaSamSing && ceilings.allowDaSamSing && hasPartner
        ? Math.min(effectiveDssRequested || targetItem.defaultDaSamSingCycles, remainingDssHeadroom())
        : 0;

    // 4. Shared minor (<18 / <13) caps covering NS-03, NS-35 (incl. NS-33 solo fallback), NS-33, and tiered Heavy Bag
    const tempBaseCoaching = buildCoachingForBlock(
      {
        techniqueId: targetItem.techniqueId,
        phaseIndex: targetItem.phaseIndex,
        cueSummary: targetItem.cueSummary,
        prescription: {
          isometricHoldSec: preCapIso > 0 ? preCapIso : undefined,
          daSamSingCycles: dssAllowed > 0 ? dssAllowed : undefined,
          cadenceNote: overridePrescription?.tempoOrBreathLabel ?? targetItem.cueSummary[0] ?? 'Calm nasal focus.',
        },
        targetSeconds: dosage.targetSeconds,
      },
      {
        durationMinutes: req.durationMinutes,
        hasPartner,
        hasHeavyBag,
        isMinor,
        isNewConcept: spec.isNewConcept,
        isFlowRound: spec.isFlowRound,
        soloNoteOverride: overrideSoloNote,
        watchOutOverride: spec.watchOutOverride,
        prescriptionOverride: overridePrescription,
      },
    );

    const minorCapped = applyMinorPrescriptionCaps({
      techniqueId: targetItem.techniqueId,
      title: overrideTitle ?? targetItem.title,
      isoAllowed: preCapIso,
      minorHorseIsoUsed: minorHorseIsoTotal,
      isMinor,
      isUnder13: under13,
      cadenceNote:
        overridePrescription?.tempoOrBreathLabel ?? targetItem.cueSummary[0] ?? 'Calm nasal focus.',
      requiredGear: targetItem.requiredGear,
      dssAllowed,
      prescription: {
        setsLabel: tempBaseCoaching.setsLabel,
        repsOrHoldLabel: tempBaseCoaching.repsOrHoldLabel,
        restLabel: tempBaseCoaching.restLabel,
        tempoOrBreathLabel: tempBaseCoaching.tempoOrBreathLabel,
      },
    });
    const isoAllowed = minorCapped.isoAllowed;
    minorHorseIsoTotal += minorCapped.minorHorseIsoDelta;
    for (const b of minorCapped.banners) {
      pushBanner(b);
    }
    consumeIso(isoAllowed);
    consumeDss(dssAllowed);

    const baseItem =
      minorCapped.title !== targetItem.title ? { ...targetItem, title: minorCapped.title } : targetItem;
    const scaledDur = Math.max(
      45,
      Math.round(
        dosage.targetSeconds *
          (targetItem.primaryEngine === 'METABOLIC_CONDITIONING' ? ceilings.conditioningScale : 1),
      ),
    );

    const blk = toWorkoutBlock(
      baseItem,
      makeDeterministicId('blk', `${salt}-${spec.id}-${targetItem.techniqueId}-${i}`),
      scaledDur,
      isoAllowed,
      dssAllowed,
      minorCapped.cadenceNote,
    );

    // Tag coaching detail faithfully for both Solo & Partner modes
    const coaching: BlockCoachingDetail = {
      ...tempBaseCoaching,
      ...minorCapped.prescription,
    };
    if (spec.requiresPartner && !hasPartner) {
      coaching.partnerDrillMode = 'SOLO_ADAPTED';
    } else if (spec.requiresHeavyBag && !hasHeavyBag) {
      coaching.partnerDrillMode = 'SOLO_ADAPTED';
    }
    blk.coaching = coaching;

    built.push({ orderIdx: i, block: blk });
  }

  // Always preserve Phase 7 closing ritual NS-36 (even under sleep/RED gates)
  const hasNs36 = built.some((entry) => entry.block.techniqueId === 'NS-36');
  if (!hasNs36) {
    const ns36 = catalogByCode.get('NS-36');
    if (ns36) {
      const blk = toWorkoutBlock(
        ns36,
        makeDeterministicId('blk', `${salt}-closing-NS-36`),
        150,
        0,
        0,
        '15s Somatic Win Lock + 1:2 Physiological Sigh + Pou Kuen Lai.',
      );
      blk.coaching = buildCoachingForBlock(blk, {
        durationMinutes: req.durationMinutes,
        hasPartner,
        hasHeavyBag,
        isMinor,
      });
      built.push({ orderIdx: 999, block: blk });
    }
  }

  // Stacked extreme exclusions fallback (< 2 core blocks in Phases 2–4)
  const coreCount = built.filter(
    (entry) => entry.block.phaseIndex >= 2 && entry.block.phaseIndex <= 4,
  ).length;
  if (coreCount < 2) {
    const recovery = buildStackedSafeRecovery(req, catalog);
    recovery.briefing = {
      workoutType: 'LESSON',
      lessonNumber: lessonPlan.lessonNumber,
      gateNumber: lessonPlan.gateNumber,
      gateTitle: `Gate ${lessonPlan.gateNumber}`,
      workoutTitle: `Workout #${lessonPlan.lessonNumber}: Safe Recovery Adaptation`,
      workoutSubtitle:
        'Stacked safety constraints shifted today’s session to gentle recovery (counts 100% toward your streak at >= 75%).',
      isMinorStudent: isMinor,
      trainingWithPartner: hasPartner,
      newConceptCodes: lessonPlan.newConceptCodes,
      knowledgeHeading: lessonPlan.knowledgeToIntroduce.headline,
      knowledgeSummary: lessonPlan.knowledgeToIntroduce.newConceptsSummary,
      whyItMatters: lessonPlan.knowledgeToIntroduce.whyTodayMatters,
      positiveIdentityCue: lessonPlan.knowledgeToIntroduce.positiveIdentityCue,
      scientistSpotlight: lessonPlan.knowledgeToIntroduce.scientistSpotlight,
      cantoneseTerms: lessonPlan.knowledgeToIntroduce.cantoneseTerms,
      gateAuditCheck: lessonPlan.gateAuditNote,
      bookTabId: lessonPlan.knowledgeToIntroduce.bookTabId,
      audioRef: {
        overviewId: lessonPlan.knowledgeToIntroduce.audioOverviewId,
        startSec: lessonPlan.knowledgeToIntroduce.audioStartSec,
        label: lessonPlan.knowledgeToIntroduce.audioLabel,
      },
      closingRitual: {
        ...lessonPlan.closingChecklist,
        homeMicroSession: lessonPlan.homeMicroSession,
      },
    };
    recovery.safetyBanners = Array.from(new Set([...safetyBanners, ...recovery.safetyBanners]));
    return recovery;
  }

  // Sort monotonically by phaseIndex while preserving authored drill sequence inside each phase
  built.sort((a, b) => {
    if (a.block.phaseIndex !== b.block.phaseIndex) {
      return a.block.phaseIndex - b.block.phaseIndex;
    }
    return a.orderIdx - b.orderIdx;
  });

  const blocks = built.map((entry) => entry.block);
  allocateDurationsProportionally(blocks, req.durationMinutes * 60);

  const totalIsometricSeconds = blocks.reduce(
    (sum, b) => sum + (b.prescription.isometricHoldSec ?? 0),
    0,
  );
  const totalDaSamSingCycles = blocks.reduce(
    (sum, b) => sum + (b.prescription.daSamSingCycles ?? 0),
    0,
  );

  let fallbackMode: FallbackMode = 'NONE';
  if (ceilings.sleepCapped) {
    fallbackMode = 'SLEEP_CAP';
  } else if (ceilings.cooldownCapped) {
    fallbackMode = 'COOLDOWN_CAP';
  }

  const briefing: WorkoutBriefing = {
    workoutType: 'LESSON',
    lessonNumber: lessonPlan.lessonNumber,
    gateNumber: lessonPlan.gateNumber,
    gateTitle: `Gate ${lessonPlan.gateNumber}`,
    workoutTitle: lessonPlan.title,
    workoutSubtitle: lessonPlan.subtitle,
    isMinorStudent: isMinor,
    trainingWithPartner: hasPartner,
    newConceptCodes: [...lessonPlan.newConceptCodes],
    knowledgeHeading: lessonPlan.knowledgeToIntroduce.headline,
    knowledgeSummary: lessonPlan.knowledgeToIntroduce.newConceptsSummary,
    whyItMatters: lessonPlan.knowledgeToIntroduce.whyTodayMatters,
    positiveIdentityCue: lessonPlan.knowledgeToIntroduce.positiveIdentityCue,
    scientistSpotlight: lessonPlan.knowledgeToIntroduce.scientistSpotlight,
    cantoneseTerms: [...lessonPlan.knowledgeToIntroduce.cantoneseTerms],
    gateAuditCheck: lessonPlan.gateAuditNote,
    bookTabId: lessonPlan.knowledgeToIntroduce.bookTabId,
    audioRef: {
      overviewId: lessonPlan.knowledgeToIntroduce.audioOverviewId,
      startSec: lessonPlan.knowledgeToIntroduce.audioStartSec,
      label: lessonPlan.knowledgeToIntroduce.audioLabel,
    },
    closingRitual: {
      ...lessonPlan.closingChecklist,
      homeMicroSession: lessonPlan.homeMicroSession,
    },
  };

  return {
    workoutId: makeDeterministicId('wkt-les', salt),
    effectiveDurationMinutes: req.durationMinutes,
    fallbackMode,
    safetyBanners,
    blocks,
    totalIsometricSeconds,
    totalDaSamSingCycles,
    nextNoSashLoopCursor: req.historyContext.noSashLoopCursor,
    briefing,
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

  const rawIsoHold =
    best.isometricSeconds > 0 ? Math.min(best.isometricSeconds, remainingIso) : 0;
  const dssCycles = best.isDaSamSing
    ? Math.min(best.defaultDaSamSingCycles, remainingDss)
    : 0;

  const isMinor = Boolean(req.isMinorStudent);
  const under13 = isUnder13Minor(req);
  const otherMinorHorseIso = workout.blocks.reduce(
    (sum, b) =>
      b.blockId === targetBlockId || b.techniqueId !== 'NS-03'
        ? sum
        : sum + (b.prescription.isometricHoldSec ?? 0),
    0,
  );

  const prelimBlock = toWorkoutBlock(
    best,
    makeDeterministicId('blk-swap', `${targetBlockId}-${best.techniqueId}`),
    targetBlock.targetSeconds,
    rawIsoHold,
    dssCycles,
    best.cueSummary[0] ?? 'Maintain 7-Phase CNS alignment.',
  );
  const baseCoaching = buildCoachingForBlock(prelimBlock, {
    durationMinutes: workout.effectiveDurationMinutes,
    hasPartner: req.environment.availableGear.includes('PARTNER'),
    hasHeavyBag: req.environment.availableGear.includes('HEAVY_BAG'),
    isMinor,
  });
  const capped = applyMinorPrescriptionCaps({
    techniqueId: best.techniqueId,
    title: best.title,
    isoAllowed: rawIsoHold,
    minorHorseIsoUsed: otherMinorHorseIso,
    isMinor,
    isUnder13: under13,
    cadenceNote: best.cueSummary[0] ?? 'Maintain 7-Phase CNS alignment.',
    requiredGear: best.requiredGear,
    dssAllowed: dssCycles,
    prescription: {
      setsLabel: baseCoaching.setsLabel,
      repsOrHoldLabel: baseCoaching.repsOrHoldLabel,
      restLabel: baseCoaching.restLabel,
      tempoOrBreathLabel: baseCoaching.tempoOrBreathLabel,
    },
  });

  const swapBlock = toWorkoutBlock(
    capped.title !== best.title ? { ...best, title: capped.title } : best,
    prelimBlock.blockId,
    targetBlock.targetSeconds,
    capped.isoAllowed,
    dssCycles,
    capped.cadenceNote,
  );
  swapBlock.coaching = {
    ...baseCoaching,
    ...capped.prescription,
  };
  return swapBlock;
}
