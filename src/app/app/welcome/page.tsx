import { redirect } from 'next/navigation';
import NavShell from '@/components/NavShell';
import WelcomeClient from '@/components/WelcomeClient';
import { getAuthenticatedProfile } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CURRENT_WAIVER_VERSION } from '@/lib/waivers';
import { resolveWelcomeMedia, type WelcomeMediaPayload } from '@/lib/welcomeMedia';

export const dynamic = 'force-dynamic';

export default async function WelcomePage({
  searchParams,
}: {
  searchParams: Promise<{ replay?: string }>;
}) {
  const sp = await searchParams;
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) {
    const nextTarget = sp.replay === '1' ? '/app/welcome?replay=1' : '/app/welcome';
    redirect('/login?next=' + encodeURIComponent(nextTarget));
  }

  if (user.account_status === 'ONBOARDING_PENDING' || user.account_status === 'GUARDIAN_PENDING') {
    redirect('/onboarding/waivers');
  }

  if (user.signed_waiver_version !== CURRENT_WAIVER_VERSION) {
    redirect('/onboarding/waivers');
  }

  if (user.account_status !== 'ACTIVE' && user.account_status !== 'PAUSED') {
    redirect('/onboarding/waivers');
  }

  const admin = getSupabaseAdmin();
  const [{ data: enrollments }, initialMedia] = await Promise.all([
    admin
      .from('student_track_enrollments')
      .select('track_role, sash_tracks!inner(title)')
      .eq('user_id', user.id),
    resolveWelcomeMedia().catch(
      (): WelcomeMediaPayload => ({ mediaType: 'none', signedUrl: null })
    ),
  ]);

  const primaryEnrollment =
    (enrollments ?? []).find((e) => e.track_role === 'PRIMARY_ADVANCE') ?? enrollments?.[0];
  const primarySashTitle =
    (primaryEnrollment as unknown as { sash_tracks?: { title?: string } })?.sash_tracks?.title ??
    'No Sash';

  return (
    <NavShell displayName={user.display_name} role={user.role} sashLabel={primarySashTitle}>
      <WelcomeClient
        displayName={user.display_name}
        initialMedia={initialMedia}
        isReplay={sp.replay === '1'}
      />
    </NavShell>
  );
}
