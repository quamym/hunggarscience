-- ==============================================================================
-- QMMA Interactive Hung Gar Learning Center — Migration 002: RLS & Safe Views
-- Target: Supabase PostgreSQL 15+
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.is_shifu()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.users
    WHERE id = auth.uid() AND role = 'ADMIN_SHIFU'
  );
$$;

-- Enable RLS across all tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guardian_consents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.waiver_acceptances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sash_tracks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.techniques ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_track_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_technique_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.workout_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.gate_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.challenge_invites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.check_in_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.nudge_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- 1. USERS: Students read ONLY their own row (DOBs/medical isolated); Shifu reads/writes all
CREATE POLICY users_select_self_or_shifu ON public.users
  FOR SELECT USING (id = auth.uid() OR public.is_shifu());
CREATE POLICY users_shifu_all ON public.users
  FOR ALL USING (public.is_shifu());

-- 2. INVITES & GUARDIAN CONSENTS & WAIVERS
CREATE POLICY invites_shifu_only ON public.invites
  FOR ALL USING (public.is_shifu());

CREATE POLICY guardian_self_or_shifu ON public.guardian_consents
  FOR SELECT USING (minor_user_id = auth.uid() OR public.is_shifu());
CREATE POLICY guardian_shifu_all ON public.guardian_consents
  FOR ALL USING (public.is_shifu());

CREATE POLICY waivers_self_or_shifu ON public.waiver_acceptances
  FOR SELECT USING (user_id = auth.uid() OR public.is_shifu());
CREATE POLICY waivers_shifu_all ON public.waiver_acceptances
  FOR ALL USING (public.is_shifu());

-- 3. CURRICULUM:
-- Sash tracks roadmap (titles & summaries only) visible to authenticated users;
-- unpublished Vol 2+ lessons/techniques strictly invisible unless enrolled & PUBLISHED.
CREATE POLICY sash_tracks_select_auth ON public.sash_tracks
  FOR SELECT USING (auth.uid() IS NOT NULL);
CREATE POLICY sash_tracks_shifu_all ON public.sash_tracks
  FOR ALL USING (public.is_shifu());

CREATE POLICY gates_published_or_shifu ON public.gates
  FOR SELECT USING (
    public.is_shifu() OR (
      status = 'PUBLISHED' AND EXISTS (
        SELECT 1 FROM public.student_track_enrollments ste
        WHERE ste.user_id = auth.uid() AND ste.track_id = gates.track_id
      )
    )
  );
CREATE POLICY gates_shifu_all ON public.gates
  FOR ALL USING (public.is_shifu());

CREATE POLICY lessons_published_enrolled ON public.lessons
  FOR SELECT USING (
    public.is_shifu() OR (
      status = 'PUBLISHED' AND EXISTS (
        SELECT 1 FROM public.student_track_enrollments ste
        WHERE ste.user_id = auth.uid() AND ste.track_id = lessons.track_id
      )
    )
  );
CREATE POLICY lessons_shifu_all ON public.lessons
  FOR ALL USING (public.is_shifu());

CREATE POLICY techniques_published_enrolled ON public.techniques
  FOR SELECT USING (
    public.is_shifu() OR (
      status = 'PUBLISHED' AND EXISTS (
        SELECT 1 FROM public.lessons l
        JOIN public.student_track_enrollments ste ON ste.track_id = l.track_id
        WHERE l.id = techniques.lesson_id AND ste.user_id = auth.uid()
      )
    )
  );
CREATE POLICY techniques_shifu_all ON public.techniques
  FOR ALL USING (public.is_shifu());

CREATE POLICY enrollments_self_or_shifu ON public.student_track_enrollments
  FOR SELECT USING (user_id = auth.uid() OR public.is_shifu());
CREATE POLICY enrollments_shifu_all ON public.student_track_enrollments
  FOR ALL USING (public.is_shifu());

CREATE POLICY technique_progress_self_or_shifu ON public.student_technique_progress
  FOR ALL USING (user_id = auth.uid() OR public.is_shifu());

-- 4. WORKOUTS & LOGS: Strictly Student <-> Shifu private
CREATE POLICY workout_sessions_private ON public.workout_sessions
  FOR ALL USING (user_id = auth.uid() OR public.is_shifu());

CREATE POLICY workout_logs_private ON public.workout_logs
  FOR ALL USING (user_id = auth.uid() OR public.is_shifu());

-- 5. GATE VIDEOS: Private 1:1 isolated; Shared Cohort Feed excludes unconsented minors
CREATE POLICY gate_video_select ON public.gate_submissions
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.is_shifu()
    OR (
      visibility = 'SHARED_COHORT'
      AND storage_key IS NOT NULL
      AND purged_90d_at IS NULL
      AND EXISTS (
        SELECT 1 FROM public.users u
        WHERE u.id = gate_submissions.user_id
          AND (u.is_minor = false OR u.cohort_feed_allowed = true)
      )
    )
  );
CREATE POLICY gate_video_insert_self ON public.gate_submissions
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_shifu());
CREATE POLICY gate_video_shifu_update ON public.gate_submissions
  FOR UPDATE USING (public.is_shifu());

-- 6. CHECK-INS, NUDGES & AUDIT LOGS
CREATE POLICY checkins_private ON public.check_in_responses
  FOR ALL USING (user_id = auth.uid() OR public.is_shifu());

CREATE POLICY nudge_logs_self_or_shifu ON public.nudge_logs
  FOR SELECT USING (user_id = auth.uid() OR public.is_shifu());

CREATE POLICY audit_shifu_only ON public.audit_logs
  FOR SELECT USING (public.is_shifu());

-- 7. CHALLENGE GROUPS & INVITES (Strict member isolation)
CREATE POLICY challenge_groups_member_select ON public.challenge_groups
  FOR SELECT USING (
    public.is_shifu() OR EXISTS (
      SELECT 1 FROM public.challenge_members cm
      WHERE cm.group_id = challenge_groups.id AND cm.user_id = auth.uid() AND cm.left_at IS NULL
    )
  );

CREATE POLICY challenge_members_member_select ON public.challenge_members
  FOR SELECT USING (
    public.is_shifu() OR EXISTS (
      SELECT 1 FROM public.challenge_members self_cm
      WHERE self_cm.group_id = challenge_members.group_id
        AND self_cm.user_id = auth.uid()
        AND self_cm.left_at IS NULL
    )
  );

CREATE POLICY challenge_invites_participant_select ON public.challenge_invites
  FOR SELECT USING (
    inviter_id = auth.uid() OR invitee_id = auth.uid() OR public.is_shifu()
  );

-- 8. SAFE CHALLENGE LEADERBOARD VIEW (Zero DOB, Video, or Injury Exposure)
CREATE OR REPLACE VIEW public.challenge_leaderboard_safe
WITH (security_invoker = false) AS
SELECT
  cm.group_id,
  u.id AS user_id,
  u.display_name,
  COALESCE(st.title, 'No Sash') AS current_sash_label,
  u.account_status,
  u.weekly_streak_count,
  LEAST(
    100,
    ROUND((COUNT(wl.id)::numeric / NULLIF(u.weekly_target_sessions, 0)) * 100)
  )::integer AS weekly_progress_pct
FROM public.challenge_members cm
JOIN public.users u ON u.id = cm.user_id
LEFT JOIN public.student_track_enrollments ste
  ON ste.user_id = u.id AND ste.track_role = 'PRIMARY_ADVANCE'
LEFT JOIN public.sash_tracks st ON st.id = ste.track_id
LEFT JOIN public.workout_logs wl
  ON wl.user_id = u.id
  AND wl.streak_eligible = true
  AND wl.week_start_local = date_trunc('week', (now() AT TIME ZONE u.timezone_iana))::date
WHERE cm.left_at IS NULL
  AND (u.is_minor = false OR u.challenge_mode_allowed = true)
GROUP BY
  cm.group_id,
  u.id,
  u.display_name,
  st.title,
  u.account_status,
  u.weekly_streak_count,
  u.weekly_target_sessions;

REVOKE ALL ON public.challenge_leaderboard_safe FROM PUBLIC;
GRANT SELECT ON public.challenge_leaderboard_safe TO authenticated;
