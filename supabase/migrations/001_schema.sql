-- ==============================================================================
-- QMMA Interactive Hung Gar Learning Center — Migration 001: Core Schema
-- Target: Supabase PostgreSQL 15+
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS vector;

-- Enum Types
CREATE TYPE user_role AS ENUM ('ADMIN_SHIFU', 'STUDENT');
CREATE TYPE account_status AS ENUM (
  'INVITED',
  'ONBOARDING_PENDING',
  'GUARDIAN_PENDING',
  'ACTIVE',
  'PAUSED',
  'SUSPENDED'
);
CREATE TYPE workout_mode AS ENUM ('MODE_A', 'MODE_B');
CREATE TYPE publish_status AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');
CREATE TYPE script_prod_status AS ENUM ('UNSCRIPTED', 'SCRIPT_READY', 'RECORDED', 'PUBLISHED');
CREATE TYPE track_role AS ENUM ('PRIMARY_ADVANCE', 'SPIRAL_LOOP');
CREATE TYPE cns_engine AS ENUM ('NEURAL_SKILL', 'STRUCTURAL_TENDON', 'METABOLIC_CONDITIONING');
CREATE TYPE gate_status AS ENUM ('PENDING_REVIEW', 'PASS', 'RETRY', 'SUPERSEDED');
CREATE TYPE upload_visibility AS ENUM ('PRIVATE_1_TO_1', 'SHARED_COHORT');
CREATE TYPE session_credit_status AS ENUM ('IN_PROGRESS', 'STREAK_ELIGIBLE', 'PARTIAL_LOGGED', 'ABANDONED');

-- 1. Users & Preferences
CREATE TABLE public.users (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL UNIQUE,
  display_name text NOT NULL,
  role user_role NOT NULL DEFAULT 'STUDENT',
  account_status account_status NOT NULL DEFAULT 'INVITED',
  date_of_birth date, -- Editable post-onboarding ONLY by ADMIN_SHIFU
  is_minor boolean NOT NULL DEFAULT true,
  blue_sash_locked boolean NOT NULL DEFAULT true,
  cohort_feed_allowed boolean NOT NULL DEFAULT false,
  challenge_mode_allowed boolean NOT NULL DEFAULT false,
  default_upload_visibility upload_visibility NOT NULL DEFAULT 'PRIVATE_1_TO_1',
  signed_waiver_version text,
  age_18_transition_notified_at timestamptz,
  age_18_student_confirmed_at timestamptz,
  age_18_shifu_confirmed_at timestamptz,
  timezone_iana text NOT NULL DEFAULT 'America/Chicago',
  preferred_workout_mode workout_mode NOT NULL DEFAULT 'MODE_A',
  weekly_target_sessions smallint NOT NULL DEFAULT 3 CHECK (weekly_target_sessions BETWEEN 1 AND 7),
  pending_weekly_target smallint CHECK (pending_weekly_target BETWEEN 1 AND 7),
  weekly_streak_count integer NOT NULL DEFAULT 0 CHECK (weekly_streak_count >= 0),
  no_sash_loop_cursor integer NOT NULL DEFAULT 0 CHECK (no_sash_loop_cursor >= 0),
  last_da_sam_sing_at timestamptz,
  last_rollover_week_key text, -- e.g. '2026-W48' for idempotent Monday rollovers
  paused_at timestamptz,
  paused_by uuid REFERENCES public.users(id),
  notify_email boolean NOT NULL DEFAULT true,
  notify_web_push boolean NOT NULL DEFAULT false,
  push_subscription_json jsonb,
  -- PRD-BILL-01: Decoupled P2 commercial billing hooks
  billing_tier text NOT NULL DEFAULT 'FREE_FOUNDING_COHORT',
  billing_subscription_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Invites (10-User Cohort Allowlist)
CREATE TABLE public.invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  display_name text,
  token_hash text NOT NULL UNIQUE,
  invited_by uuid REFERENCES public.users(id),
  expires_at timestamptz NOT NULL,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_invites_email ON public.invites(lower(email));

-- 3. Guardian Consents (<18 Minor Protection)
CREATE TABLE public.guardian_consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  minor_user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  guardian_name text NOT NULL,
  guardian_email text NOT NULL,
  portal_token_hash text NOT NULL UNIQUE,
  token_expires_at timestamptz NOT NULL,
  allow_cohort_feed boolean NOT NULL DEFAULT false,
  allow_challenge_mode boolean NOT NULL DEFAULT false,
  waiver_bundle_version text,
  typed_legal_name text,
  signed_at timestamptz,
  shifu_override_verified boolean NOT NULL DEFAULT false,
  shifu_override_note text,
  shifu_override_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_guardian_minor ON public.guardian_consents(minor_user_id);

-- 4. Legal & Etiquette Waiver Acceptances
CREATE TABLE public.waiver_acceptances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  signer_role text NOT NULL CHECK (signer_role IN ('STUDENT', 'GUARDIAN')),
  guardian_consent_id uuid REFERENCES public.guardian_consents(id),
  waiver_bundle_version text NOT NULL,
  accepted_checkbox_mask smallint NOT NULL CHECK (accepted_checkbox_mask = 31),
  typed_legal_name text NOT NULL,
  ip_hash text NOT NULL,
  user_agent text,
  signed_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_waiver_user_ver ON public.waiver_acceptances(user_id, waiver_bundle_version);

-- 5. Sash Tracks (No Sash Day-1, White+ Locked Roadmap)
CREATE TABLE public.sash_tracks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  sort_order smallint NOT NULL UNIQUE,
  roadmap_summary text NOT NULL,
  requires_adult_age boolean NOT NULL DEFAULT false,
  status publish_status NOT NULL DEFAULT 'DRAFT',
  published_at timestamptz
);

-- 6. Progression Gates (Gates 1-5 in No Sash)
CREATE TABLE public.gates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES public.sash_tracks(id) ON DELETE CASCADE,
  gate_number smallint NOT NULL CHECK (gate_number BETWEEN 1 AND 10),
  title text NOT NULL,
  unlock_after_lesson_number smallint NOT NULL,
  status publish_status NOT NULL DEFAULT 'DRAFT',
  UNIQUE (track_id, gate_number)
);

-- 7. Lessons (Non-Destructive CMS Versioning)
CREATE TABLE public.lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  track_id uuid NOT NULL REFERENCES public.sash_tracks(id) ON DELETE CASCADE,
  gate_id uuid NOT NULL REFERENCES public.gates(id) ON DELETE CASCADE,
  lesson_number smallint NOT NULL,
  title text NOT NULL,
  curriculum_version_id integer NOT NULL DEFAULT 1,
  status publish_status NOT NULL DEFAULT 'DRAFT',
  philosophy_note text,
  scientist_tribute text,
  audio_overview_key text,
  audio_timestamp_hint_sec integer NOT NULL DEFAULT 0,
  printable_pdf_key text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (track_id, lesson_number, curriculum_version_id)
);

-- 8. Techniques / Drills (NS-01..NS-36+)
CREATE TABLE public.techniques (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_id uuid NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
  code text NOT NULL,
  title text NOT NULL,
  curriculum_version_id integer NOT NULL DEFAULT 1,
  status publish_status NOT NULL DEFAULT 'DRAFT',
  cns_phase smallint NOT NULL CHECK (cns_phase BETWEEN 1 AND 7),
  primary_engine cns_engine NOT NULL,
  engine_role text NOT NULL DEFAULT 'lower_footwork',
  core_engine_group smallint NOT NULL DEFAULT 1,
  tissue_group text NOT NULL DEFAULT 'general',
  is_da_sam_sing boolean NOT NULL DEFAULT false,
  da_sam_sing_cycles smallint NOT NULL DEFAULT 0 CHECK (da_sam_sing_cycles <= 48),
  isometric_seconds_cap integer NOT NULL DEFAULT 0 CHECK (isometric_seconds_cap <= 600),
  base_duration_seconds integer NOT NULL DEFAULT 180,
  has_spinal_flexion_crunch boolean NOT NULL DEFAULT false CHECK (has_spinal_flexion_crunch = false),
  requires_gear text[] NOT NULL DEFAULT ARRAY['NONE'],
  min_space_tier text NOT NULL DEFAULT 'TIGHT' CHECK (min_space_tier IN ('TIGHT', 'STANDARD', 'OPEN')),
  injury_contraindications text[] NOT NULL DEFAULT '{}',
  cantonese_term text,
  cantonese_phonetic text,
  hanzi text,
  authorities text[] NOT NULL DEFAULT '{}',
  step_by_step_cues jsonb NOT NULL DEFAULT '[]'::jsonb,
  illustration_key text,
  script_status script_prod_status NOT NULL DEFAULT 'UNSCRIPTED',
  reference_video_key text,
  UNIQUE (code, curriculum_version_id)
);

-- 9. Student Multi-Track Enrollments
CREATE TABLE public.student_track_enrollments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  track_id uuid NOT NULL REFERENCES public.sash_tracks(id),
  track_role track_role NOT NULL DEFAULT 'PRIMARY_ADVANCE',
  current_gate_number smallint NOT NULL DEFAULT 1,
  current_lesson_number smallint NOT NULL DEFAULT 1,
  loop_count integer NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED_READY_FOR_LOOP')),
  assigned_by uuid REFERENCES public.users(id),
  assigned_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, track_id)
);

-- 9b. Merzenich 21-Day Spiral State per Technique
CREATE TABLE public.student_technique_progress (
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  technique_code text NOT NULL,
  track_id uuid NOT NULL REFERENCES public.sash_tracks(id) ON DELETE CASCADE,
  last_practiced_at timestamptz,
  exposures_21d integer NOT NULL DEFAULT 0,
  mastery_tier smallint NOT NULL DEFAULT 1 CHECK (mastery_tier BETWEEN 1 AND 5),
  PRIMARY KEY (user_id, technique_code)
);

-- 10. Workout Sessions (Generated Immutable Plans)
CREATE TABLE public.workout_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  duration_minutes smallint NOT NULL CHECK (duration_minutes IN (30, 60, 90)),
  track_mode text NOT NULL,
  chosen_mode workout_mode NOT NULL,
  fallback_mode text NOT NULL DEFAULT 'NONE',
  sleep_hours_input numeric(3,1),
  active_injury_flags text[] NOT NULL DEFAULT '{}',
  generated_blocks_json jsonb NOT NULL,
  total_isometric_seconds integer NOT NULL CHECK (total_isometric_seconds <= 600),
  total_da_sam_sing_cycles smallint NOT NULL CHECK (total_da_sam_sing_cycles <= 48),
  credit_status session_credit_status NOT NULL DEFAULT 'IN_PROGRESS',
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX idx_ws_user_started ON public.workout_sessions(user_id, started_at DESC);

-- 11. Workout Logs (Non-Destructive Completion Records)
CREATE TABLE public.workout_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL UNIQUE REFERENCES public.workout_sessions(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  week_start_local date NOT NULL,
  completed_phases_count smallint NOT NULL,
  total_phases_count smallint NOT NULL,
  completion_pct numeric(5,2) NOT NULL,
  streak_eligible boolean NOT NULL,
  actual_duration_seconds integer NOT NULL DEFAULT 0,
  safety_override_logged boolean NOT NULL DEFAULT false,
  safety_override_reason text,
  technique_snapshot_json jsonb NOT NULL,
  logged_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_wl_user_week ON public.workout_logs(user_id, week_start_local);

-- 12. Gate Submissions (3m / 250MB Video Proof + 90-Day Purge)
CREATE TABLE public.gate_submissions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  track_id uuid NOT NULL REFERENCES public.sash_tracks(id),
  gate_id uuid NOT NULL REFERENCES public.gates(id),
  attempt_number smallint NOT NULL DEFAULT 1,
  status gate_status NOT NULL DEFAULT 'PENDING_REVIEW',
  visibility upload_visibility NOT NULL DEFAULT 'PRIVATE_1_TO_1',
  storage_key text,
  video_duration_sec smallint NOT NULL CHECK (video_duration_sec <= 180),
  video_size_bytes bigint NOT NULL CHECK (video_size_bytes <= 262144000),
  mime_type text NOT NULL,
  student_note text,
  shifu_feedback_note text,
  reviewed_by uuid REFERENCES public.users(id),
  reviewed_at timestamptz,
  submitted_at timestamptz NOT NULL DEFAULT now(),
  warned_83d_at timestamptz,
  purged_90d_at timestamptz
);
CREATE INDEX idx_gs_queue ON public.gate_submissions(status, submitted_at ASC) WHERE status = 'PENDING_REVIEW';
CREATE INDEX idx_gs_purge ON public.gate_submissions(submitted_at) WHERE storage_key IS NOT NULL;
CREATE INDEX idx_gs_user_gate ON public.gate_submissions(user_id, gate_id, submitted_at DESC);

-- 13. Challenge Groups (P1 Peer Accountability)
CREATE TABLE public.challenge_groups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  created_by uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  ends_on date,
  archived_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 14. Challenge Members
CREATE TABLE public.challenge_members (
  group_id uuid NOT NULL REFERENCES public.challenge_groups(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  joined_at timestamptz NOT NULL DEFAULT now(),
  left_at timestamptz,
  PRIMARY KEY (group_id, user_id)
);

-- 15. Challenge Invites
CREATE TABLE public.challenge_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  group_id uuid NOT NULL REFERENCES public.challenge_groups(id) ON DELETE CASCADE,
  inviter_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  invitee_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz
);

-- 16. Periodic Content Understanding & Question Check-Ins (P1)
CREATE TABLE public.check_in_responses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  track_id uuid NOT NULL REFERENCES public.sash_tracks(id),
  gate_id uuid NOT NULL REFERENCES public.gates(id),
  lesson_id uuid REFERENCES public.lessons(id),
  trigger_reason text NOT NULL CHECK (trigger_reason IN ('GATE_MIDPOINT', 'ACTIVE_14_DAY')),
  confidence_rating smallint NOT NULL CHECK (confidence_rating BETWEEN 1 AND 5),
  student_question text CHECK (char_length(student_question) <= 1000),
  shifu_status text NOT NULL DEFAULT 'UNANSWERED' CHECK (shifu_status IN ('NO_QUESTION', 'UNANSWERED', 'ADDRESSED')),
  shifu_reply text,
  replied_at timestamptz,
  submitted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_checkin_inbox ON public.check_in_responses(shifu_status, submitted_at DESC);

-- 17. Nudge Logs (P1 Duolingo & Challenge Nudges)
CREATE TABLE public.nudge_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  nudge_mode text NOT NULL CHECK (nudge_mode IN ('SOLO_MODE', 'CHALLENGE_MODE')),
  template_id text NOT NULL,
  channel text NOT NULL CHECK (channel IN ('EMAIL', 'WEB_PUSH')),
  week_start_local date NOT NULL,
  sent_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_nudge_user_week ON public.nudge_logs(user_id, week_start_local);

-- 18. Append-Only Audit Logs
CREATE TABLE public.audit_logs (
  id bigserial PRIMARY KEY,
  actor_id uuid REFERENCES public.users(id),
  action text NOT NULL,
  target_table text NOT NULL,
  target_id uuid,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_action_created ON public.audit_logs(action, created_at DESC);

-- Trigger to keep users.updated_at fresh
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
