-- ==============================================================================
-- QMMA Interactive Hung Gar Learning Center — Migration 003: Ask the Tabletop
-- Target: Supabase PostgreSQL 15+
-- ==============================================================================

CREATE TABLE public.student_questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  topic text NOT NULL CHECK (
    topic IN (
      'TECHNIQUE_FORM',
      'WORKOUT_INJURY',
      'SCIENCE_PHYSIOLOGY',
      'CURRICULUM_GATE',
      'SCHOOL_TRAINING'
    )
  ),
  question_text text NOT NULL CHECK (
    char_length(question_text) BETWEEN 10 AND 1000
    AND char_length(btrim(question_text)) >= 10
  ),
  sash_label text NOT NULL DEFAULT 'No Sash',
  is_minor boolean NOT NULL DEFAULT true,
  status text NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'DRAFTED', 'ANSWERED')),
  shifu_answer text,
  answered_by uuid REFERENCES public.users(id),
  answered_at timestamptz,
  email_dispatched boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT student_questions_user_id_fkey
    FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE
);

CREATE INDEX idx_student_questions_user_created
  ON public.student_questions(user_id, created_at DESC);

CREATE INDEX idx_student_questions_status_created
  ON public.student_questions(status, created_at DESC);

ALTER TABLE public.student_questions ENABLE ROW LEVEL SECURITY;

CREATE POLICY student_questions_select_self_or_shifu ON public.student_questions
  FOR SELECT USING (user_id = auth.uid() OR public.is_shifu());

CREATE POLICY student_questions_insert_self_or_shifu ON public.student_questions
  FOR INSERT WITH CHECK (user_id = auth.uid() OR public.is_shifu());

CREATE POLICY student_questions_shifu_all ON public.student_questions
  FOR ALL USING (public.is_shifu()) WITH CHECK (public.is_shifu());
