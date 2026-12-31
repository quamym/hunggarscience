import { redirect } from 'next/navigation';
import NavShell from '@/components/NavShell';
import TodayDashboardClient from '@/components/TodayDashboardClient';
import { requireStudentPageAccess } from '@/lib/studentPageGuard';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CURRENT_WAIVER_VERSION } from '@/lib/waivers';
import { shouldRedirectToWelcome } from '@/lib/welcomeRouting';
import { getLocalWeekStartIso } from '@/engine/streakRules';
import { getGateCapLesson } from '@/data/lessonWorkouts';
import type { GeneratedWorkout } from '@/engine/types';

export const dynamic = 'force-dynamic';

export default async function TodayPage() {
  const user = await requireStudentPageAccess({
    currentPath: '/app/today',
    allowPaused: true,
    checkWelcome: true,
  });

  if (user.signed_waiver_version !== CURRENT_WAIVER_VERSION) {
    redirect('/onboarding/waivers');
  }

  if (shouldRedirectToWelcome(user)) {
    redirect('/app/welcome');
  }

  const admin = getSupabaseAdmin();
  const weekStartLocal = getLocalWeekStartIso(new Date().toISOString(), user.timezone_iana);

  const twelveHoursAgoIso = new Date(Date.now() - 12 * 3_600_000).toISOString();

  const [
    { count: weekCompletedCount },
    { data: enrollments },
    { data: inProgressRow },
    { data: completedLessonRows },
  ] = await Promise.all([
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
    admin
      .from('workout_sessions')
      .select('id, duration_minutes, chosen_mode, started_at, generated_blocks_json')
      .eq('user_id', user.id)
      .eq('credit_status', 'IN_PROGRESS')
      .gte('started_at', twelveHoursAgoIso)
      .order('started_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from('workout_sessions')
      .select('generated_blocks_json')
      .eq('user_id', user.id)
      .eq('credit_status', 'STREAK_ELIGIBLE')
      .order('completed_at', { ascending: false })
      .limit(60),
  ]);

  const primaryEnrollment =
    (enrollments ?? []).find((e) => e.track_role === 'PRIMARY_ADVANCE') ?? enrollments?.[0];
  const currentGateNumber = primaryEnrollment?.current_gate_number ?? 1;
  const currentLessonNumber = primaryEnrollment?.current_lesson_number ?? 1;
  const gateCapLesson =
    user.role === 'ADMIN_SHIFU' ? 30 : getGateCapLesson(currentGateNumber);

  const completedLessonSet = new Set<number>();
  for (let n = 1; n < currentLessonNumber; n += 1) {
    completedLessonSet.add(n);
  }
  for (const row of completedLessonRows ?? []) {
    const payload = row.generated_blocks_json as GeneratedWorkout | null;
    if (payload?.briefing?.workoutType === 'LESSON' && payload.briefing.lessonNumber) {
      completedLessonSet.add(payload.briefing.lessonNumber);
    }
  }

  let inProgressSession: {
    id: string;
    title: string;
    durationMinutes: number;
    chosenMode: string;
  } | null = null;
  if (inProgressRow) {
    const payload = inProgressRow.generated_blocks_json as GeneratedWorkout | null;
    const lessonNum = payload?.briefing?.lessonNumber;
    const title = payload?.briefing?.workoutTitle
      ? lessonNum
        ? `Workout #${lessonNum}: ${payload.briefing.workoutTitle}`
        : payload.briefing.workoutTitle
      : `Hung Gar Workout (${inProgressRow.duration_minutes}m)`;
    inProgressSession = {
      id: inProgressRow.id,
      title,
      durationMinutes: inProgressRow.duration_minutes,
      chosenMode: inProgressRow.chosen_mode,
    };
  }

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
        currentGateNumber={currentGateNumber}
        currentLessonNumber={currentLessonNumber}
        gateCapLesson={gateCapLesson}
        completedLessonNumbers={Array.from(completedLessonSet).sort((a, b) => a - b)}
        isMinor={user.is_minor}
        isAdminShifu={user.role === 'ADMIN_SHIFU'}
        inProgressSession={inProgressSession}
        activeGate={activeGateInfo}
      />
    </NavShell>
  );
}
