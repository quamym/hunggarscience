import type {
  BlockCoachingDetail,
  DurationMinutes,
  GeneratedWorkout,
  PhaseIndex,
  WorkoutBlock,
  WorkoutBriefing,
} from '../../engine/types.ts';
import { getTechniqueCoaching } from '../../data/techniqueCoaching.ts';

export type WorkoutSectionId = 'WARM_UP' | 'CORE' | 'CONDITIONING' | 'CLOSING';

export interface WorkoutSectionDef {
  id: WorkoutSectionId;
  phases: PhaseIndex[];
  title: string;
  shortTitle: string;
  subtitle: string;
}

export const WORKOUT_SECTIONS: readonly WorkoutSectionDef[] = [
  {
    id: 'WARM_UP',
    phases: [1],
    title: '1. Warm-Up & Joint Prep',
    shortTitle: 'Warm-Up',
    subtitle: 'Prime nervous system, synovial joints & breakfalls while CNS is 100% fresh',
  },
  {
    id: 'CORE',
    phases: [2, 3, 4, 5],
    title: '2. Core Techniques & Drills',
    shortTitle: 'Core Drills',
    subtitle: 'Stances, footwork, strikes, bridges, kicks, combos & Tou Lou',
  },
  {
    id: 'CONDITIONING',
    phases: [6],
    title: '3. Strength, Conditioning & Core Armor',
    shortTitle: 'Conditioning',
    subtitle: 'Spine-safe McGill core, wrist-column armor & safe bone/bag loading',
  },
  {
    id: 'CLOSING',
    phases: [7],
    title: '4. Closing Drills & Recovery Ritual',
    shortTitle: 'Closing',
    subtitle: 'Warm (+2.5°C) PNF CRAC, 15s Somatic Win Lock, 1:2 Vagal Sigh & Closing Salute',
  },
];

export function getSectionForPhase(phaseIndex: number): WorkoutSectionDef {
  return (
    WORKOUT_SECTIONS.find((sec) => sec.phases.includes(phaseIndex as PhaseIndex)) ??
    WORKOUT_SECTIONS[1]
  );
}

export interface BuildCoachingOptions {
  durationMinutes: DurationMinutes;
  hasPartner: boolean;
  hasHeavyBag?: boolean;
  isMinor?: boolean;
  isNewConcept?: boolean;
  isFlowRound?: boolean;
  soloNoteOverride?: string;
  watchOutOverride?: Array<{ fault: string; fix: string }>;
  prescriptionOverride?: {
    setsLabel: string;
    repsOrHoldLabel: string;
    restLabel: string;
    tempoOrBreathLabel: string;
  };
}

function stripWulfPrefix(text: string): string {
  return text.replace(/^Wulf Cue:\s*/i, '').trim();
}

function buildExplicitFallbackPrescription(
  block: Pick<WorkoutBlock, 'phaseIndex' | 'prescription'> & { targetSeconds?: number },
) {
  const totalSec = Math.max(60, block.targetSeconds ?? 180);
  const roundSec = Math.max(30, Math.min(120, Math.round(totalSec / 2 / 15) * 15));
  const phaseTempo: Record<number, string> = {
    1: 'Unrushed nasal 3s in / 4s out',
    2: 'Slow root lock, 4s in / 6s out',
    3: 'Crisp snap, full recoil, nasal reset',
    4: 'Steady rhythm, soft jaw, nasal exhale',
    5: 'Deliberate continuous pace, clear pauses',
    6: 'Anti-Valsalva "Tss—tss" brace, zero rush',
    7: '4s nasal in / 8s slow relaxed exhale',
  };
  return {
    setsLabel: '2 sets',
    repsOrHoldLabel: block.prescription.daSamSingCycles
      ? `${block.prescription.daSamSingCycles} controlled cycles`
      : block.prescription.isometricHoldSec
        ? `<= ${block.prescription.isometricHoldSec}s controlled hold`
        : `${roundSec}s/set controlled reps (no sprint)`,
    restLabel: block.phaseIndex >= 6 ? '45s rest between sets' : '30s reset between sets',
    tempoOrBreathLabel:
      block.prescription.cadenceNote?.trim() ||
      phaseTempo[block.phaseIndex] ||
      'Calm nasal breathing, controlled tempo',
  };
}

export function buildCoachingForBlock(
  block: Pick<WorkoutBlock, 'techniqueId' | 'phaseIndex' | 'cueSummary' | 'prescription'> & {
    targetSeconds?: number;
  },
  opts: BuildCoachingOptions,
): BlockCoachingDetail {
  const spec = getTechniqueCoaching(block.techniqueId);
  const durationKey = `d${opts.durationMinutes}` as const;

  const fallbackSteps = block.cueSummary
    .filter((c) => !c.trim().startsWith('Wulf Cue:'))
    .map((c) => c.trim())
    .filter(Boolean);
  const fallbackWulf = block.cueSummary.find((c) => c.trim().startsWith('Wulf Cue:'));

  const basePrescription =
    opts.prescriptionOverride ??
    spec?.defaultPrescription[durationKey] ??
    buildExplicitFallbackPrescription(block);

  const isFlowRound =
    opts.isFlowRound !== undefined ? opts.isFlowRound : block.phaseIndex === 4 || block.phaseIndex === 5;

  const needsPartner = Boolean(spec?.requiresPartnerByDefault);
  const needsBag = Boolean(spec?.requiresHeavyBagByDefault);
  const hasBag = opts.hasHeavyBag ?? false;

  let partnerDrillMode: BlockCoachingDetail['partnerDrillMode'] = 'SOLO_NATIVE';
  if (needsPartner && !opts.hasPartner) {
    partnerDrillMode = 'SOLO_ADAPTED';
  } else if (needsBag && !hasBag) {
    partnerDrillMode = 'SOLO_ADAPTED';
  } else if (opts.soloNoteOverride && !opts.hasPartner) {
    partnerDrillMode = 'SOLO_ADAPTED';
  } else if (needsPartner && opts.hasPartner) {
    partnerDrillMode = 'PARTNER_READY';
  }

  const soloAdaptation =
    partnerDrillMode === 'SOLO_ADAPTED' || opts.soloNoteOverride
      ? opts.soloNoteOverride ?? spec?.soloAdaptation
      : spec?.soloAdaptation;

  const cantoneseLabel = spec
    ? `${spec.cantoneseTerm} (${spec.hanzi} · ${spec.cantonesePhonetic})`
    : undefined;

  return {
    setsLabel: basePrescription.setsLabel,
    repsOrHoldLabel: basePrescription.repsOrHoldLabel,
    restLabel: basePrescription.restLabel,
    tempoOrBreathLabel: basePrescription.tempoOrBreathLabel,
    wulfCue: spec?.wulfCue ?? (fallbackWulf ? stripWulfPrefix(fallbackWulf) : 'Move smoothly from rooted feet.'),
    howToSteps: spec?.howToSteps.length
      ? [...spec.howToSteps]
      : fallbackSteps.length
        ? fallbackSteps
        : ['Follow the timer and maintain calm nasal breathing throughout.'],
    watchOutFor: opts.watchOutOverride?.length
      ? [...opts.watchOutOverride]
      : spec?.watchOutFor.length
        ? [...spec.watchOutFor]
        : [{ fault: 'Holding breath or shrugging shoulders.', fix: 'Soften jaw and exhale steadily.' }],
    soloAdaptation,
    orthopaedicRegression: spec?.orthopaedicRegression,
    minorAdjustment: opts.isMinor ? spec?.minorAdjustment : spec?.minorAdjustment,
    safetyNote: spec?.safetyNote,
    cantoneseLabel,
    isNewConcept: opts.isNewConcept,
    isFlowRound,
    partnerDrillMode,
  };
}

export function buildDefaultSpiralBriefing(
  workout: GeneratedWorkout,
  opts: { hasPartner: boolean; isMinor: boolean; isReviewSession?: boolean; reviewCount?: number },
): WorkoutBriefing {
  const isRecovery = workout.fallbackMode === 'STACKED_SAFE_RECOVERY';
  const isReview = Boolean(opts.isReviewSession && !isRecovery);
  return {
    workoutType: 'DYNAMIC_SPIRAL',
    isReviewSession: isReview || undefined,
    workoutTitle: isRecovery
      ? 'Safe Recovery & Vagal Reset Session'
      : isReview
        ? `Review Session — Flagged Techniques (${workout.effectiveDurationMinutes}m)`
        : `Dynamic 21-Day Spiral Session (${workout.effectiveDurationMinutes}m)`,
    workoutSubtitle: isRecovery
      ? 'Stacked safety guardrails switched this session to gentle zero-impact recovery (counts 100% toward weekly streak at >= 75%).'
      : isReview
        ? `Prioritizes ${opts.reviewCount ?? 'your'} flagged technique(s) in CNS order with full sets, reps, rest, and tempo cues — does not advance your lesson number.`
        : 'Adaptive full-gradient session prioritizing stale and under-exposed drills before retention fades — does not advance your lesson number.',
    isMinorStudent: opts.isMinor,
    trainingWithPartner: opts.hasPartner,
    newConceptCodes: [],
    knowledgeHeading: isRecovery
      ? 'Why Recovery Today Keeps Progress Moving'
      : isReview
        ? 'Focused Mastery Review (No Lesson Skip)'
        : 'How Your Dynamic Spiral Mix Works',
    knowledgeSummary: isRecovery
      ? 'Active sleep debt, soreness, or stacked safety limits suppressed heavy loads today. Gentle nasal centering and mobility keep your habit alive safely.'
      : isReview
        ? 'Every flagged drill runs with explicit sets, reps/holds, rest intervals, and breath cues while respecting all sleep, injury, and youth safety caps. Clear a flag once it feels crisp.'
        : 'Every block is ordered from fresh-CNS skill precision (Warm-Up & Core) to conditioning and warm PNF recovery—never tiring you out before technical reps.',
    whyItMatters:
      'Rotating drills inside a 21-day Merzenich spiral reinforces earlier neural pathways so your fundamentals stay razor sharp alongside new lessons.',
    positiveIdentityCue: 'One calm rep, one clear external cue—leave better than you arrived.',
    cantoneseTerms: [
      { term: 'Pou Kuen Lai', hanzi: '抱拳禮', phonetic: 'Bow Kuen Lai', meaning: 'Opening & Closing Salute' },
      { term: 'Dit Da Sau Gung', hanzi: '跌打收功', phonetic: 'Deet Dah Sow Gung', meaning: 'Recovery Closing Ritual' },
    ],
    bookTabId: 't.oaojyrto1uh1',
    audioRef: workout.blocks[0]?.fallbackAudioRef,
    closingRitual: {
      hansonWinPrompt: 'Pause 15 seconds to physically feel ONE clean rep, steady root, or calm exhale before closing.',
      vagalBreathCue: 'Complete 6–12 cycles of 4s nasal double-inhale / 8s slow relaxed exhale.',
      closingSaluteCue: 'Close with one calm Pou Kuen Lai salute—horizon gaze, soft jaw.',
    },
  };
}

export function enrichWorkoutForDisplay(
  workout: GeneratedWorkout,
  opts?: { hasPartner?: boolean; hasHeavyBag?: boolean; isMinor?: boolean },
): GeneratedWorkout {
  const hasPartner = opts?.hasPartner ?? workout.briefing?.trainingWithPartner ?? false;
  const hasHeavyBag = opts?.hasHeavyBag ?? false;
  const isMinor = opts?.isMinor ?? workout.briefing?.isMinorStudent ?? false;

  const blocks = (workout.blocks ?? []).map((block) => {
    if (
      block.coaching &&
      block.coaching.repsOrHoldLabel.trim().toLowerCase() !== 'timed round' &&
      block.coaching.setsLabel.trim().length > 0 &&
      block.coaching.restLabel.trim().length > 0 &&
      block.coaching.tempoOrBreathLabel.trim().length > 0
    ) {
      return block;
    }
    return {
      ...block,
      coaching: buildCoachingForBlock(block, {
        durationMinutes: workout.effectiveDurationMinutes,
        hasPartner,
        hasHeavyBag,
        isMinor,
      }),
    };
  });

  const briefing: WorkoutBriefing = workout.briefing
    ? {
        ...workout.briefing,
        isMinorStudent: opts?.isMinor ?? workout.briefing.isMinorStudent,
      }
    : buildDefaultSpiralBriefing({ ...workout, blocks }, { hasPartner, isMinor });

  return {
    ...workout,
    blocks,
    briefing,
  };
}
