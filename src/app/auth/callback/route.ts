import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedProfile } from '@/lib/guards';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { CURRENT_WAIVER_VERSION } from '@/lib/waivers';
import { shouldRedirectToWelcome } from '@/lib/welcomeRouting';

export async function GET(req: NextRequest) {
  const { searchParams, origin } = new URL(req.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next') || '/app/today';
  let safeNext = next.startsWith('/') ? next : '/app/today';

  if (code) {
    const supabase = await createSupabaseServerClient();
    await supabase.auth.exchangeCodeForSession(code);

    const { user } = await getAuthenticatedProfile();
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
    }
  }

  return NextResponse.redirect(`${origin}${safeNext}`);
}
