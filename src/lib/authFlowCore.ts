/**
 * Pure, dependency-free authentication flow helpers for QMMA Hung Gar Learning Center.
 * Shared across `/login`, `/auth/callback`, `/auth/update-password`, `/api/auth/request-link`,
 * `/admin/users`, and native unit tests.
 */

export type AuthLinkMode = 'magiclink' | 'recovery';

export type AllowedAuthOtpType = 'magiclink' | 'recovery' | 'email' | 'invite' | 'signup';

export type AuthProviderKind =
  | 'GOOGLE_ONLY'
  | 'PASSWORD_ONLY'
  | 'GOOGLE_AND_PASSWORD'
  | 'NONE';

export const ALLOWED_AUTH_OTP_TYPES: readonly AllowedAuthOtpType[] = [
  'magiclink',
  'recovery',
  'email',
  'invite',
  'signup',
] as const;

const DEFAULT_APP_ORIGIN = 'https://hunggarscience.com';

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/**
 * Strictly validates that a post-auth redirect path stays on our own origin.
 * Rejects protocol-relative URLs (`//evil.com`), backslashes (`/\evil.com`),
 * full external URLs, and control characters.
 */
export function sanitizeNextPath(
  raw: string | null | undefined,
  fallback = '/app/today'
): string {
  const safeFallback =
    fallback.startsWith('/') && !fallback.startsWith('//') && !fallback.includes('\\')
      ? fallback
      : '/app/today';

  if (!raw) return safeFallback;
  const trimmed = raw.trim();
  if (
    !trimmed ||
    !trimmed.startsWith('/') ||
    trimmed.startsWith('//') ||
    trimmed.includes('\\') ||
    /[\u0000-\u001f\u007f]/.test(trimmed)
  ) {
    return safeFallback;
  }

  try {
    const parsed = new URL(trimmed, DEFAULT_APP_ORIGIN);
    if (parsed.origin !== DEFAULT_APP_ORIGIN) {
      return safeFallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return safeFallback;
  }
}

export function isAllowedAuthOtpType(
  value: string | null | undefined
): value is AllowedAuthOtpType {
  if (!value) return false;
  return (ALLOWED_AUTH_OTP_TYPES as readonly string[]).includes(value);
}

export function resolveCallbackOtpType(
  verificationType: string | null | undefined,
  requestedMode: AuthLinkMode
): 'magiclink' | 'recovery' | 'signup' {
  if (
    verificationType === 'magiclink' ||
    verificationType === 'recovery' ||
    verificationType === 'signup'
  ) {
    return verificationType;
  }
  return requestedMode;
}

/**
 * Translates raw Supabase Auth errors into actionable, plain-English guidance
 * tailored for students switching between phone and laptop.
 */
export function mapAuthErrorMessage(rawMessage: string | null | undefined): string {
  const trimmed = (rawMessage ?? '').trim();
  if (!trimmed) {
    return 'Sign-in could not be completed. Please try again.';
  }

  if (/invalid login credentials|invalid_credentials/i.test(trimmed)) {
    return (
      'Invalid email or password. If you signed in with Google on your phone or another device, ' +
      'your account does not have a separate portal password — click "Continue with Personal Google" ' +
      'above, use "Email Me a 1-Click Sign-In Link", or choose "Forgot or need to set a password?" below.'
    );
  }

  if (/email not confirmed/i.test(trimmed)) {
    return (
      'Your email address has not been confirmed yet. Check your inbox for the confirmation email, ' +
      'or use "Email Me a 1-Click Sign-In Link" above.'
    );
  }

  if (
    /otp_expired|token has expired|link is invalid or has expired|expired|access_denied/i.test(
      trimmed
    )
  ) {
    return (
      'That sign-in or password link has expired or was already used. ' +
      'Request a fresh link below — links are valid for 1 hour.'
    );
  }

  if (/rate limit|too many requests|over_email_send_rate_limit/i.test(trimmed)) {
    return 'Too many sign-in attempts in a short window. Please wait a minute and try again.';
  }

  return trimmed;
}

/**
 * Detects Supabase's anti-enumeration response when `signUp()` is called for an
 * email that already exists (e.g., an account previously created via Google OAuth):
 * Supabase returns `error: null` with `user.identities = []` and sends no email.
 */
export function isDuplicateSignUpWithoutIdentity(
  user: { identities?: unknown[] | null } | null | undefined
): boolean {
  return Boolean(user && Array.isArray(user.identities) && user.identities.length === 0);
}

/**
 * Builds a first-party `/auth/callback` verification URL using Supabase's
 * `hashed_token` so 1-click sign-in and password-setup emails work across
 * any browser or device without PKCE cookie mismatches.
 */
export function buildFirstPartyAuthCallbackUrl(
  appUrl: string,
  params: {
    tokenHash: string;
    type: 'magiclink' | 'recovery' | 'signup';
    next?: string;
  }
): string {
  const candidate = (appUrl ?? '').trim();
  const base = (candidate.length > 0 ? candidate : DEFAULT_APP_ORIGIN).replace(/\/+$/, '');
  const url = new URL('/auth/callback', `${base}/`);
  url.searchParams.set('token_hash', params.tokenHash);
  url.searchParams.set('type', params.type);
  const safeNext =
    params.type === 'recovery'
      ? '/auth/update-password'
      : sanitizeNextPath(params.next, '/app/today');
  url.searchParams.set('next', safeNext);
  return url.toString();
}

export function extractSupabaseUserProviders(
  authUser:
    | {
        app_metadata?: { provider?: unknown; providers?: unknown } | null;
        identities?: Array<{ provider?: unknown }> | null;
      }
    | null
    | undefined
): string[] {
  if (!authUser) return [];
  const seen = new Set<string>();
  const out: string[] = [];

  const push = (val: unknown) => {
    if (typeof val !== 'string') return;
    const clean = val.trim().toLowerCase();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  };

  if (Array.isArray(authUser.app_metadata?.providers)) {
    for (const p of authUser.app_metadata.providers) {
      push(p);
    }
  }
  push(authUser.app_metadata?.provider);
  if (Array.isArray(authUser.identities)) {
    for (const id of authUser.identities) {
      push(id?.provider);
    }
  }

  return out;
}

export function classifyAuthProviders(
  providers: readonly (string | null | undefined)[]
): AuthProviderKind {
  const normalized = new Set(
    providers
      .filter((p): p is string => typeof p === 'string')
      .map((p) => p.trim().toLowerCase())
      .filter(Boolean)
  );

  const hasGoogle = normalized.has('google');
  const hasPassword = normalized.has('email') || normalized.has('password');

  if (hasGoogle && hasPassword) return 'GOOGLE_AND_PASSWORD';
  if (hasGoogle) return 'GOOGLE_ONLY';
  if (hasPassword) return 'PASSWORD_ONLY';
  return 'NONE';
}

export function formatAuthProviderLabel(kind: AuthProviderKind): string {
  switch (kind) {
    case 'GOOGLE_AND_PASSWORD':
      return 'Google + Password';
    case 'GOOGLE_ONLY':
      return 'Google';
    case 'PASSWORD_ONLY':
      return 'Password';
    case 'NONE':
    default:
      return 'Pending Auth';
  }
}
