import { redirect } from 'next/navigation';
import NavShell from '@/components/NavShell';
import AskTabletopClient from '@/components/AskTabletopClient';
import type { StudentQuestionRecord } from '@/lib/askTabletopCore';
import { getAuthenticatedProfile } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CURRENT_WAIVER_VERSION } from '@/lib/waivers';

export const dynamic = 'force-dynamic';

export default async function AskTabletopPage() {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) {
    redirect('/login?next=/app/ask');
  }

  if (user.account_status === 'ONBOARDING_PENDING' || user.account_status === 'GUARDIAN_PENDING') {
    redirect('/onboarding/waivers');
  }

  if (user.signed_waiver_version !== CURRENT_WAIVER_VERSION) {
    redirect('/onboarding/waivers');
  }

  const admin = getSupabaseAdmin();

  const [{ data: enrollments }, questionsRes] = await Promise.all([
    admin
      .from('student_track_enrollments')
      .select('track_role, sash_tracks!inner(title)')
      .eq('user_id', user.id),
    user.role === 'ADMIN_SHIFU'
      ? admin
          .from('student_questions')
          .select('*, users!student_questions_user_id_fkey(display_name, email)')
          .order('created_at', { ascending: false })
      : admin
          .from('student_questions')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
  ]);

  const primaryEnrollment =
    (enrollments ?? []).find((e) => e.track_role === 'PRIMARY_ADVANCE') ?? enrollments?.[0];

  const primarySashTitle =
    (primaryEnrollment as unknown as { sash_tracks?: { title?: string } })?.sash_tracks?.title ??
    'No Sash';

  const initialQuestions: StudentQuestionRecord[] = (questionsRes.data ?? []).map((row) => {
    const studentInfo = (
      row as unknown as { users?: { display_name?: string; email?: string } | null }
    ).users;
    const { users: _users, ...rest } = row as Record<string, unknown>;
    return {
      ...(rest as unknown as StudentQuestionRecord),
      student_name: studentInfo?.display_name ?? undefined,
      student_email: studentInfo?.email ?? undefined,
    };
  });

  return (
    <NavShell displayName={user.display_name} role={user.role} sashLabel={primarySashTitle}>
      <AskTabletopClient
        displayName={user.display_name}
        role={user.role}
        accountStatus={user.account_status}
        sashLabel={primarySashTitle}
        isMinor={user.is_minor}
        initialQuestions={initialQuestions}
      />
    </NavShell>
  );
}
