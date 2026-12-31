export type DurationMinutes = 30 | 60 | 90;

export type TrackId = 'VOL_1_NO_SASH' | 'VOL_2_WHITE_SASH';

export type TrackMode =
  | 'SINGLE_NO_SASH'
  | 'CONCURRENT_30_70'
  | 'CONCURRENT_50_50'
  | 'SINGLE_WHITE_SASH';

export type SpaceTier = 'TIGHT' | 'STANDARD' | 'OPEN';

export type GearItem =
  | 'NONE'
  | 'WALL'
  | 'HEAVY_BAG'
  | 'WOODEN_DUMMY'
  | 'PARTNER'
  | 'TIMER_ONLY';

export type InjuryZone =
  | 'KNEE'
  | 'SHOULDER'
  | 'WRIST'
  | 'LOWER_BACK'
  | 'ANKLE'
  | 'ELBOW';

export type ReadinessTier = 'GREEN' | 'AMBER' | 'RED' | 'UNSET';

export type EngineType =
  | 'NEURAL_SKILL'
  | 'STRUCTURAL_TENDON'
  | 'METABOLIC_CONDITIONING';

export type EngineRole =
  | 'lower_footwork'
  | 'strike_bridge'
  | 'haptic_reaction'
  | 'taolu'
  | 'conditioning'
  | 'mobility_vagal';

export type PhaseIndex = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type FallbackMode =
  | 'NONE'
  | 'SLEEP_CAP'
  | 'COOLDOWN_CAP'
  | 'STACKED_SAFE_RECOVERY';

export type AssetStatus =
  | 'UNSCRIPTED'
  | 'SCRIPT_READY'
  | 'RECORDED'
  | 'PUBLISHED';

export interface AudioReference {
  overviewId: string;
  startSec: number;
  label: string;
}

export interface SpiralHistoryEntry {
  techniqueId: string;
  trackId: TrackId;
  lastPracticedAtUtc: string | null;
  exposuresLast21d: number;
  masteryTier: 'NEW' | 'BUILDING' | 'RETAINED';
  sequenceOrder: number;
}

export type WorkoutType = 'LESSON' | 'DYNAMIC_SPIRAL';

export interface WatchOutItem {
  fault: string;
  fix: string;
}

export interface BlockCoachingDetail {
  setsLabel: string;
  repsOrHoldLabel: string;
  restLabel: string;
  tempoOrBreathLabel: string;
  wulfCue: string;
  howToSteps: string[];
  watchOutFor: WatchOutItem[];
  soloAdaptation?: string;
  orthopaedicRegression?: string;
  minorAdjustment?: string;
  safetyNote?: string;
  cantoneseLabel?: string;
  isNewConcept?: boolean;
  isFlowRound?: boolean;
  partnerDrillMode?: 'SOLO_ADAPTED' | 'PARTNER_READY' | 'SOLO_NATIVE';
}

export interface WorkoutBriefing {
  workoutType: WorkoutType;
  lessonNumber?: number;
  gateNumber?: number;
  gateTitle?: string;
  workoutTitle: string;
  workoutSubtitle: string;
  isUpNextLesson?: boolean;
  isMinorStudent?: boolean;
  trainingWithPartner: boolean;
  newConceptCodes: string[];
  knowledgeHeading: string;
  knowledgeSummary: string;
  whyItMatters: string;
  positiveIdentityCue: string;
  scientistSpotlight?: { name: string; takeaway: string };
  cantoneseTerms: Array<{ term: string; hanzi: string; phonetic: string; meaning: string }>;
  gateAuditCheck?: string;
  bookTabId?: string;
  audioRef?: AudioReference;
  isReviewSession?: boolean;
  closingRitual: {
    hansonWinPrompt: string;
    vagalBreathCue: string;
    matChatNote?: string;
    closingSaluteCue: string;
    homeMicroSession?: string;
  };
}

export interface WorkoutRequest {
  studentId: string;
  durationMinutes: DurationMinutes;
  trackMode: TrackMode;
  unlockedTracks: TrackId[];
  workoutType?: WorkoutType;
  lessonNumber?: number;
  isMinorStudent?: boolean;
  studentAgeYears?: number;
  reviewTechniqueCodes?: string[];
  environment: {
    spaceTier: SpaceTier;
    availableGear: GearItem[];
    audioOnly: boolean;
  };
  dailyCheckIn: {
    sleepHours: number;
    activeInjuries: InjuryZone[];
    readinessTier: ReadinessTier;
  };
  historyContext: {
    lastDaSamSingAtUtc: string | null;
    noSashLoopCursor: number;
    spiralState: Record<string, SpiralHistoryEntry>;
  };
}

export interface TechniqueSubVariant {
  id: string;
  parentId: string;
  title: string;
}

export interface DrillCatalogItem {
  techniqueId: string;
  trackId: TrackId;
  gateNumber: 1 | 2 | 3 | 4 | 5;
  lessonNumber: number;
  title: string;
  phaseIndex: PhaseIndex;
  primaryEngine: EngineType;
  engineRole: EngineRole;
  coreEngineGroup: number;
  minSpaceTier: SpaceTier;
  requiredGear: GearItem[];
  contraindicatedInjuries: InjuryZone[];
  isDaSamSing: boolean;
  defaultDaSamSingCycles: number;
  isometricSeconds: number;
  spinalFlexionCrunch: boolean;
  baseDurationSeconds: number;
  assetStatus: AssetStatus;
  videoUrl: string | null;
  audioRef: AudioReference;
  cueSummary: string[];
  cantoneseTerm?: string;
  cantonesePhonetic?: string;
  hanzi?: string;
  authorities?: string[];
  subVariants?: TechniqueSubVariant[];
}

export interface WorkoutBlock {
  blockId: string;
  phaseIndex: PhaseIndex;
  trackId: TrackId;
  techniqueId: string;
  title: string;
  primaryEngine: EngineType;
  targetSeconds: number;
  prescription: {
    reps?: number;
    isometricHoldSec?: number;
    daSamSingCycles?: number;
    cadenceNote: string;
  };
  mediaRenderMode: 'VIDEO_EMBED' | 'AUDIO_CUE_CARD';
  videoUrl: string | null;
  fallbackAudioRef: AudioReference;
  cueSummary: string[];
  swapEligible: boolean;
  coaching?: BlockCoachingDetail;
}

export interface GeneratedWorkout {
  workoutId: string;
  effectiveDurationMinutes: DurationMinutes;
  fallbackMode: FallbackMode;
  safetyBanners: string[];
  blocks: WorkoutBlock[];
  totalIsometricSeconds: number;
  totalDaSamSingCycles: number;
  nextNoSashLoopCursor: number;
  briefing?: WorkoutBriefing;
}
