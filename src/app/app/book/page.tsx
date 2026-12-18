import NavShell from '@/components/NavShell';
import Vol1BookReaderClient from '@/components/Vol1BookReaderClient';
import { requireStudentPageAccess } from '@/lib/studentPageGuard';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export default async function Vol1BookPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>;
}) {
  const user = await requireStudentPageAccess({
    currentPath: '/app/book',
    allowPaused: true,
    checkWelcome: true,
  });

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
