import { redirect } from 'next/navigation';
import OnboardingWaiversClient from '@/components/OnboardingWaiversClient';
import { getAuthenticatedProfile } from '@/lib/guards';
import { buildSuspendedLoginRedirectPath } from '@/lib/studentAccessCore';
import { CURRENT_WAIVER_VERSION } from '@/lib/waivers';

export const dynamic = 'force-dynamic';

export default async function OnboardingWaiversPage() {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) {
    redirect('/login?next=/onboarding/waivers');
  }

  if (user.account_status === 'SUSPENDED') {
    redirect(buildSuspendedLoginRedirectPath());
  }

  if (
    (user.account_status === 'ACTIVE' || user.account_status === 'PAUSED') &&
    user.signed_waiver_version === CURRENT_WAIVER_VERSION
  ) {
    redirect('/app/today');
  }

  return (
    <OnboardingWaiversClient
      initialWaitingGuardian={user.account_status === 'GUARDIAN_PENDING'}
    />
  );
}
