import { redirect } from 'next/navigation';
import NavShell from '@/components/NavShell';
import TodayDashboardClient from '@/components/TodayDashboardClient';
import { getAuthenticatedProfile } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CURRENT_WAIVER_VERSION } from '@/lib/waivers';
import { shouldRedirectToWelcome } from '@/lib/welcomeRouting';
import { getLocalWeekStartIso } from '@/engine/streakRules';

export const dynamic = 'force-dynamic';

export default async function TodayPage() {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) {
    redirect('/login?next=/app/today');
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
  const weekStartLocal = getLocalWeekStartIso(new Date().toISOString(), user.timezone_iana);

  const [{ count: weekCompletedCount }, { data: enrollments }] = await Promise.all([
    admin
      .from('workout_logs')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id)
      .eq('week_start_local', weekStartLocal)
      .eq('streak_eligible', true),
    admin
      .from('student_track_enrollments')
      .select(
        `
        track_id,
        track_role,
        current_gate_number,
        current_lesson_number,
        loop_count,
        sash_tracks!inner (id, slug, title)
      `
      )
      .eq('user_id', user.id),
  ]);

  const primaryEnrollment =
    (enrollments ?? []).find((e) => e.track_role === 'PRIMARY_ADVANCE') ?? enrollments?.[0];

  const hasWhiteSash = (enrollments ?? []).some(
    (e) => (e as unknown as { sash_tracks?: { slug?: string } }).sash_tracks?.slug === 'white-sash'
  );

  let activeGateInfo: {
    gateId: string;
    gateNumber: number;
    gateTitle: string;
    unlockAfterLesson: number;
    latestSubmissionStatus: string | null;
    latestShifuNote: string | null;
    atGateBoundaryForGoalEdit: boolean;
  } | null = null;

  if (primaryEnrollment) {
    const { data: gateRow } = await admin
      .from('gates')
      .select('id, gate_number, title, unlock_after_lesson_number')
      .eq('track_id', primaryEnrollment.track_id)
      .eq('gate_number', primaryEnrollment.current_gate_number)
      .maybeSingle();

    if (gateRow) {
      const [{ data: latestSub }, { data: lastGateLesson }] = await Promise.all([
        admin
          .from('gate_submissions')
          .select('status, shifu_feedback_note')
          .eq('user_id', user.id)
          .eq('gate_id', gateRow.id)
          .order('submitted_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        admin
          .from('lessons')
          .select('lesson_number')
          .eq('gate_id', gateRow.id)
          .order('lesson_number', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      const atStart =
        primaryEnrollment.current_lesson_number === gateRow.unlock_after_lesson_number + 1;

      activeGateInfo = {
        gateId: gateRow.id,
        gateNumber: gateRow.gate_number,
        gateTitle: gateRow.title,
        unlockAfterLesson: lastGateLesson?.lesson_number ?? 30,
        latestSubmissionStatus: latestSub?.status ?? null,
        latestShifuNote: latestSub?.shifu_feedback_note ?? null,
        atGateBoundaryForGoalEdit: atStart,
      };
    }
  }

  const primarySashTitle =
    (primaryEnrollment as unknown as { sash_tracks?: { title?: string } })?.sash_tracks?.title ??
    'No Sash';

  return (
    <NavShell displayName={user.display_name} role={user.role} sashLabel={primarySashTitle}>
      <TodayDashboardClient
        displayName={user.display_name}
        accountStatus={user.account_status}
        preferredMode={user.preferred_workout_mode}
        weeklyTarget={user.weekly_target_sessions}
        pendingWeeklyTarget={user.pending_weekly_target}
        weeklyCompleted={weekCompletedCount ?? 0}
        weeklyStreak={user.weekly_streak_count}
        timezoneIana={user.timezone_iana}
        hasWhiteSash={hasWhiteSash}
        currentLessonNumber={primaryEnrollment?.current_lesson_number ?? 1}
        activeGate={activeGateInfo}
      />
    </NavShell>
  );
}
