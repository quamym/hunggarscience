import { redirect } from 'next/navigation';
import NavShell from '@/components/NavShell';
import Vol1BookReaderClient from '@/components/Vol1BookReaderClient';
import { getAuthenticatedProfile } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CURRENT_WAIVER_VERSION } from '@/lib/waivers';
import { shouldRedirectToWelcome } from '@/lib/welcomeRouting';

export const dynamic = 'force-dynamic';

export default async function Vol1BookPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) {
    redirect('/login?next=/app/book');
  }

  if (user.account_status === 'ONBOARDING_PENDING' || user.account_status === 'GUARDIAN_PENDING') {
    redirect('/onboarding/waivers');
  }

  if (user.signed_waiver_version !== CURRENT_WAIVER_VERSION) {
    redirect('/onboarding/waivers');
  }

  if (shouldRedirectToWelcome(user)) {
    redirect('/app/welcome');
  }

  const admin = getSupabaseAdmin();
  const { data: enrollments } = await admin
    .from('student_track_enrollments')
    .select('track_role, sash_tracks!inner(title)')
    .eq('user_id', user.id);

  const primaryEnrollment =
    (enrollments ?? []).find((e) => e.track_role === 'PRIMARY_ADVANCE') ?? enrollments?.[0];
  const primarySashTitle =
    (primaryEnrollment as unknown as { sash_tracks?: { title?: string } })?.sash_tracks?.title ??
    'No Sash';

  const resolvedParams = searchParams ? await searchParams : undefined;

  return (
    <NavShell displayName={user.display_name} role={user.role} sashLabel={primarySashTitle}>
      <Vol1BookReaderClient initialTabId={resolvedParams?.tab} />
    </NavShell>
  );
}
