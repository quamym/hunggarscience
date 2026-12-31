import type { GearItem, InjuryZone, ReadinessTier, SpaceTier } from '../../engine/types.ts';

export const CHECK_IN_STORAGE_KEY = 'qmma_daily_checkin_v1';

export type ActiveReadinessTier = Exclude<ReadinessTier, 'UNSET'>;

export interface WorkoutCheckInState {
  spaceTier: SpaceTier;
  hasPartner: boolean;
  hasHeavyBag: boolean;
  sleepHours: number;
  activeInjuries: InjuryZone[];
  readinessTier: ActiveReadinessTier;
}

export const DEFAULT_CHECK_IN_STATE: WorkoutCheckInState = {
  spaceTier: 'STANDARD',
  hasPartner: false,
  hasHeavyBag: false,
  sleepHours: 7.5,
  activeInjuries: [],
  readinessTier: 'GREEN',
};

const VALID_SPACES = new Set<SpaceTier>(['TIGHT', 'STANDARD', 'OPEN']);
const VALID_INJURIES = new Set<InjuryZone>([
  'KNEE',
  'SHOULDER',
  'WRIST',
  'LOWER_BACK',
  'ANKLE',
  'ELBOW',
]);
const VALID_READINESS = new Set<ActiveReadinessTier>(['GREEN', 'AMBER', 'RED']);

export function normalizeCheckInState(raw: unknown): WorkoutCheckInState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_CHECK_IN_STATE, activeInjuries: [] };
  }
  const obj = raw as Record<string, unknown>;
  const spaceTier = VALID_SPACES.has(obj.spaceTier as SpaceTier)
    ? (obj.spaceTier as SpaceTier)
    : DEFAULT_CHECK_IN_STATE.spaceTier;
  const hasPartner = typeof obj.hasPartner === 'boolean' ? obj.hasPartner : false;
  const hasHeavyBag = typeof obj.hasHeavyBag === 'boolean' ? obj.hasHeavyBag : false;
  const sleepNum = typeof obj.sleepHours === 'number' && Number.isFinite(obj.sleepHours)
    ? Math.min(24, Math.max(0, obj.sleepHours))
    : DEFAULT_CHECK_IN_STATE.sleepHours;
  const activeInjuries = Array.isArray(obj.activeInjuries)
    ? Array.from(
        new Set(
          obj.activeInjuries.filter((z): z is InjuryZone =>
            VALID_INJURIES.has(z as InjuryZone)
          )
        )
      )
    : [];
  const readinessTier = VALID_READINESS.has(obj.readinessTier as ActiveReadinessTier)
    ? (obj.readinessTier as ActiveReadinessTier)
    : DEFAULT_CHECK_IN_STATE.readinessTier;

  return {
    spaceTier,
    hasPartner,
    hasHeavyBag,
    sleepHours: sleepNum,
    activeInjuries,
    readinessTier,
  };
}

export function loadSavedCheckIn(): WorkoutCheckInState {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_CHECK_IN_STATE, activeInjuries: [] };
  }
  try {
    const raw = window.localStorage.getItem(CHECK_IN_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_CHECK_IN_STATE, activeInjuries: [] };
    }
    return normalizeCheckInState(JSON.parse(raw));
  } catch {
    return { ...DEFAULT_CHECK_IN_STATE, activeInjuries: [] };
  }
}

export function saveCheckIn(state: WorkoutCheckInState): WorkoutCheckInState {
  const normalized = normalizeCheckInState(state);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(CHECK_IN_STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Non-fatal storage error
    }
  }
  return normalized;
}

export function toAvailableGear(
  state: Pick<WorkoutCheckInState, 'hasPartner' | 'hasHeavyBag'>
): GearItem[] {
  const gear: GearItem[] = ['NONE', 'WALL', 'TIMER_ONLY'];
  if (state.hasPartner) gear.push('PARTNER');
  if (state.hasHeavyBag) gear.push('HEAVY_BAG');
  return gear;
}
