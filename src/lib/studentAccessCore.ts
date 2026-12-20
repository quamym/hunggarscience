import { CURRENT_WAIVER_VERSION } from './waivers.ts';
import { shouldRedirectToWelcome } from './welcomeRouting.ts';

export const SUSPENDED_ACCOUNT_LOGIN_ERROR =
  'Your QMMA account is suspended. Please contact Shifu for assistance.';

export interface StudentAccessUser {
  role: 'ADMIN_SHIFU' | 'STUDENT';
  account_status: string;
  signed_waiver_version: string | null;
  has_seen_welcome_video?: boolean | null;
  welcome_video_seen_at?: string | null;
}

export interface StudentAccessPolicy {
  currentPath: string;
  allowPaused?: boolean;
  pausedRedirectTo?: string;
  checkWelcome?: boolean;
}

export function buildSuspendedLoginRedirectPath(): string {
  return `/login?error=${encodeURIComponent(SUSPENDED_ACCOUNT_LOGIN_ERROR)}`;
}

/**
 * Resolves the deterministic redirect path for an authenticated or anonymous
 * visitor accessing a protected `/app/*` student SSR route, returning `null`
 * when access is permitted.
 */
export function resolveStudentPageRedirect(
  user: StudentAccessUser | null | undefined,
  policy: StudentAccessPolicy
): string | null {
  if (!user) {
    return `/login?next=${encodeURIComponent(policy.currentPath)}`;
  }

  if (user.account_status === 'SUSPENDED') {
    return buildSuspendedLoginRedirectPath();
  }

  if (
    user.account_status === 'INVITED' ||
    user.account_status === 'ONBOARDING_PENDING' ||
    user.account_status === 'GUARDIAN_PENDING'
  ) {
    return '/onboarding/waivers';
  }

  if (user.signed_waiver_version !== CURRENT_WAIVER_VERSION) {
    return '/onboarding/waivers';
  }

  if (user.account_status === 'PAUSED') {
    if (policy.allowPaused === false) {
      return policy.pausedRedirectTo ?? '/app/today';
    }
  } else if (user.account_status !== 'ACTIVE') {
    return '/onboarding/waivers';
  }

  if (policy.checkWelcome && shouldRedirectToWelcome(user)) {
    return '/app/welcome';
  }

  return null;
}

export type AuthCallbackDecision =
  | { action: 'signout_suspended'; redirectPath: string }
  | { action: 'redirect'; redirectPath: string };

/**
 * Resolves post-auth callback routing after Supabase OTP/OAuth verification.
 * Always signs out and blocks SUSPENDED accounts regardless of `safeNext`.
 */
export function resolveAuthCallbackDecision(
  user: StudentAccessUser,
  safeNext: string
): AuthCallbackDecision {
  if (user.account_status === 'SUSPENDED') {
    return {
      action: 'signout_suspended',
      redirectPath: buildSuspendedLoginRedirectPath(),
    };
  }

  if (user.role === 'ADMIN_SHIFU') {
    if (safeNext === '/app/today' || safeNext === '/') {
      return { action: 'redirect', redirectPath: '/admin/queue' };
    }
    return { action: 'redirect', redirectPath: safeNext };
  }

  if (
    !safeNext.startsWith('/invite/') &&
    (user.account_status === 'INVITED' ||
      user.account_status === 'ONBOARDING_PENDING' ||
      user.account_status === 'GUARDIAN_PENDING' ||
      user.signed_waiver_version !== CURRENT_WAIVER_VERSION)
  ) {
    return { action: 'redirect', redirectPath: '/onboarding/waivers' };
  }

  if ((safeNext === '/app/today' || safeNext === '/') && shouldRedirectToWelcome(user)) {
    return { action: 'redirect', redirectPath: '/app/welcome' };
  }

  return { action: 'redirect', redirectPath: safeNext };
}

export function validateOnboardingSubmitAccountStatus(
  accountStatus: string
): { ok: true } | { ok: false; status: 403; code: string; error: string } {
  if (accountStatus === 'SUSPENDED') {
    return {
      ok: false,
      status: 403,
      code: 'SUSPENDED',
      error: 'Account suspended. Contact Shifu for assistance.',
    };
  }
  if (accountStatus === 'PAUSED') {
    return {
      ok: false,
      status: 403,
      code: 'PAUSED',
      error: 'Account is paused. Contact Shifu to resume membership.',
    };
  }
  if (accountStatus === 'ACTIVE') {
    return {
      ok: false,
      status: 403,
      code: 'ACTIVE',
      error: 'Onboarding waivers have already been completed for this account.',
    };
  }
  return { ok: true };
}

export interface GuardianConsentAccessRecord {
  token_expires_at: string;
  signed_at: string | null;
  shifu_override_verified: boolean;
}

export function evaluateGuardianTokenAccess(
  consent: GuardianConsentAccessRecord,
  mode: 'GET' | 'POST',
  nowMs: number = Date.now()
): { ok: true } | { ok: false; status: 403 | 409; code: string; error: string } {
  const expiresAtMs = new Date(consent.token_expires_at).getTime();
  if (!Number.isFinite(expiresAtMs) || expiresAtMs < nowMs) {
    return {
      ok: false,
      status: 403,
      code: 'GUARDIAN_TOKEN_EXPIRED',
      error:
        mode === 'GET' ? 'Guardian token expired' : 'Guardian portal link expired',
    };
  }

  if (mode === 'POST' && (consent.signed_at || consent.shifu_override_verified)) {
    return {
      ok: false,
      status: 409,
      code: 'CONSENT_ALREADY_RECORDED',
      error: 'Guardian consent has already been verified for this portal link.',
    };
  }

  return { ok: true };
}

export interface GuardianTargetUserRecord {
  account_status: string;
  is_minor: boolean;
  blue_sash_locked: boolean;
  default_upload_visibility: 'PRIVATE_1_TO_1' | 'SHARED_COHORT';
  cohort_feed_allowed: boolean;
  challenge_mode_allowed: boolean;
}

/**
 * Computes safe user profile fields when a guardian signs consent.
 * Transitions `account_status` to `'ACTIVE'` ONLY from `'GUARDIAN_PENDING'`,
 * and preserves adult protections (`blue_sash_locked`, visibility) when `!is_minor`.
 */
export function buildGuardianConsentUserUpdate(
  minorUser: GuardianTargetUserRecord,
  prefs: { allowCohortFeed: boolean; allowChallengeMode: boolean }
): {
  account_status: string;
  cohort_feed_allowed: boolean;
  challenge_mode_allowed: boolean;
  default_upload_visibility: 'PRIVATE_1_TO_1' | 'SHARED_COHORT';
  blue_sash_locked: boolean;
} {
  return {
    account_status:
      minorUser.account_status === 'GUARDIAN_PENDING'
        ? 'ACTIVE'
        : minorUser.account_status,
    cohort_feed_allowed: minorUser.is_minor
      ? prefs.allowCohortFeed
      : minorUser.cohort_feed_allowed,
    challenge_mode_allowed: minorUser.is_minor
      ? prefs.allowChallengeMode
      : minorUser.challenge_mode_allowed,
    default_upload_visibility: minorUser.is_minor
      ? 'PRIVATE_1_TO_1'
      : minorUser.default_upload_visibility,
    blue_sash_locked: minorUser.is_minor ? true : minorUser.blue_sash_locked,
  };
}

export interface GuardianConsentMinorSummary {
  display_name?: string | null;
  weekly_streak_count?: number | null;
  weekly_target_sessions?: number | null;
  account_status: string;
}

export interface GuardianConsentPublicInput {
  guardian_name?: string | null;
  guardian_email?: string | null;
  allow_cohort_feed: boolean;
  allow_challenge_mode: boolean;
  signed_at: string | null;
  shifu_override_verified: boolean;
  users?: GuardianConsentMinorSummary | GuardianConsentMinorSummary[] | null;
}

export interface GuardianConsentPublicPayload {
  guardian_name?: string | null;
  guardian_email?: string | null;
  allow_cohort_feed: boolean;
  allow_challenge_mode: boolean;
  signed_at: string | null;
  shifu_override_verified: boolean;
  minor: {
    display_name?: string | null;
    weekly_streak_count?: number;
    weekly_target_sessions?: number;
    account_status: string;
  } | null;
}

/**
 * Builds the public guardian portal GET payload without internal UUIDs (`id`).
 * Once signed or verified by Shifu override, PII (`guardian_name`, `guardian_email`,
 * `minor.display_name`) and streak/goal metadata are withheld, leaving verification
 * status and `minor.account_status` only.
 */
export function buildGuardianConsentPublicPayload(
  consent: GuardianConsentPublicInput
): GuardianConsentPublicPayload {
  const minor = Array.isArray(consent.users)
    ? consent.users[0] ?? null
    : consent.users ?? null;

  if (consent.signed_at || consent.shifu_override_verified) {
    return {
      allow_cohort_feed: Boolean(consent.allow_cohort_feed),
      allow_challenge_mode: Boolean(consent.allow_challenge_mode),
      signed_at: consent.signed_at,
      shifu_override_verified: Boolean(consent.shifu_override_verified),
      minor: minor ? { account_status: minor.account_status } : null,
    };
  }

  return {
    guardian_name: consent.guardian_name ?? null,
    guardian_email: consent.guardian_email ?? null,
    allow_cohort_feed: Boolean(consent.allow_cohort_feed),
    allow_challenge_mode: Boolean(consent.allow_challenge_mode),
    signed_at: null,
    shifu_override_verified: false,
    minor: minor
      ? {
          display_name: minor.display_name ?? null,
          weekly_streak_count: minor.weekly_streak_count ?? 0,
          weekly_target_sessions: minor.weekly_target_sessions ?? 3,
          account_status: minor.account_status,
        }
      : null,
  };
}
