import { notFound } from 'next/navigation';
import NavShell from '@/components/NavShell';
import WorkoutPlayerClient from '@/components/WorkoutPlayerClient';
import { requireStudentPageAccess } from '@/lib/studentPageGuard';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import type { GeneratedWorkout } from '@/engine/types';

export const dynamic = 'force-dynamic';

export default async function WorkoutSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;
  const user = await requireStudentPageAccess({
    currentPath: `/app/workout/${sessionId}`,
    allowPaused: false,
    pausedRedirectTo: '/app/today',
    checkWelcome: false,
  });
  const admin = getSupabaseAdmin();

  const [{ data: session }, { data: enrollments }] = await Promise.all([
    admin
      .from('workout_sessions')
      .select('*')
      .eq('id', sessionId)
      .eq('user_id', user.id)
      .maybeSingle(),
    admin
      .from('student_track_enrollments')
      .select('track_role, sash_tracks!inner(title)')
      .eq('user_id', user.id),
  ]);

  if (!session) {
    notFound();
  }

  const primaryEnrollment =
    (enrollments ?? []).find((e) => e.track_role === 'PRIMARY_ADVANCE') ?? enrollments?.[0];
  const primarySashTitle =
    (primaryEnrollment as unknown as { sash_tracks?: { title?: string } })?.sash_tracks?.title ??
    'No Sash';

  const workout = session.generated_blocks_json as GeneratedWorkout;

  return (
    <NavShell displayName={user.display_name} role={user.role} sashLabel={primarySashTitle}>
      <WorkoutPlayerClient
        sessionId={session.id}
        initialMode={session.chosen_mode}
        initialCreditStatus={session.credit_status}
        initialWorkout={workout}
        isMinor={user.is_minor}
      />
    </NavShell>
  );
}
