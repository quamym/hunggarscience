-- 004_welcome_video_seen.sql
ALTER TABLE public.users
  ADD COLUMN IF NOT EXISTS has_seen_welcome_video boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS welcome_video_seen_at timestamptz;
