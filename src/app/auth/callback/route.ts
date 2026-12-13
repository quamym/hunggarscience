import { NextRequest, NextResponse } from 'next/server';
import {
  isAllowedAuthOtpType,
  mapAuthErrorMessage,
  sanitizeNextPath,
} from '@/lib/authFlowCore';
import { getAuthenticatedProfile } from '@/lib/guards';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { CURRENT_WAIVER_VERSION } from '@/lib/waivers';
import { shouldRedirectToWelcome } from '@/lib/welcomeRouting';

function redirectToLoginWithError(
  origin: string,
  rawError: string,
  nextPath?: string
): NextResponse {
  const loginUrl = new URL('/login', origin);
  loginUrl.searchParams.set('error', mapAuthErrorMessage(rawError));
  if (nextPath && nextPath !== '/app/today') {
    loginUrl.searchParams.set('next', nextPath);
  }
  return NextResponse.redirect(loginUrl);
}

export async function GET(req: NextRequest) {
  const { searchParams, origin } = new URL(req.url);
  const oauthError = searchParams.get('error');
  const oauthErrorDesc = searchParams.get('error_description');
  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const rawType = searchParams.get('type');
  let safeNext = sanitizeNextPath(searchParams.get('next'), '/app/today');

  if (oauthError || oauthErrorDesc) {
    return redirectToLoginWithError(
      origin,
      oauthErrorDesc || oauthError || 'Sign-in was cancelled or failed.',
      safeNext
    );
  }

  const supabase = await createSupabaseServerClient();
  let isRecovery = false;

  if (tokenHash && rawType) {
    if (!isAllowedAuthOtpType(rawType)) {
      return redirectToLoginWithError(
        origin,
        'That sign-in link type is invalid. Request a fresh link below.',
        safeNext
      );
    }

    const { error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: rawType,
    });
    if (error) {
      return redirectToLoginWithError(origin, error.message, safeNext);
    }

    if (rawType === 'recovery') {
      isRecovery = true;
      safeNext = '/auth/update-password';
    }
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      return redirectToLoginWithError(origin, error.message, safeNext);
    }

    if (rawType === 'recovery' || safeNext === '/auth/update-password') {
      isRecovery = true;
      safeNext = '/auth/update-password';
    }
  } else {
    return redirectToLoginWithError(
      origin,
      'That sign-in link was incomplete or expired. Please request a fresh link.',
      safeNext
    );
  }

  if (isRecovery) {
    return NextResponse.redirect(`${origin}/auth/update-password`);
  }

  const { user, authEmail } = await getAuthenticatedProfile();

  if (user && (safeNext === '/app/today' || safeNext === '/')) {
    if (user.role === 'ADMIN_SHIFU') {
      safeNext = '/admin/queue';
    } else if (
      user.account_status === 'ONBOARDING_PENDING' ||
      user.account_status === 'GUARDIAN_PENDING' ||
      user.signed_waiver_version !== CURRENT_WAIVER_VERSION
    ) {
      safeNext = '/onboarding/waivers';
    } else if (shouldRedirectToWelcome(user)) {
      safeNext = '/app/welcome';
    }
  } else if (!user && !safeNext.startsWith('/invite/')) {
    await supabase.auth.signOut();
    const emailNote = authEmail ? ` (${authEmail})` : '';
    return redirectToLoginWithError(
      origin,
      `No active QMMA cohort profile was found for this email${emailNote}. Make sure you chose the personal email your Shifu invite was sent to, or open your invite link first.`,
      safeNext
    );
  }

  return NextResponse.redirect(`${origin}${safeNext}`);
}
