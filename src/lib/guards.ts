import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { CURRENT_WAIVER_VERSION } from '@/lib/waivers';
import { runWithTimeout, SERVER_AUTH_TIMEOUT_MS } from '@/lib/supabaseFetch';
export { calculateAgeFromDob } from '@/lib/compliance/age18';

export type AccountStatus =
  | 'INVITED'
  | 'ONBOARDING_PENDING'
  | 'GUARDIAN_PENDING'
  | 'ACTIVE'
  | 'PAUSED'
  | 'SUSPENDED';

export interface UserProfile {
  id: string;
  email: string;
  display_name: string;
  role: 'ADMIN_SHIFU' | 'STUDENT';
  account_status: AccountStatus;
  date_of_birth: string | null;
  is_minor: boolean;
  blue_sash_locked: boolean;
  cohort_feed_allowed: boolean;
  challenge_mode_allowed: boolean;
  default_upload_visibility: 'PRIVATE_1_TO_1' | 'SHARED_COHORT';
  signed_waiver_version: string | null;
  age_18_transition_notified_at?: string | null;
  age_18_student_confirmed_at?: string | null;
  age_18_shifu_confirmed_at?: string | null;
  timezone_iana: string;
  preferred_workout_mode: 'MODE_A' | 'MODE_B';
  weekly_target_sessions: number;
  pending_weekly_target: number | null;
  weekly_streak_count: number;
  no_sash_loop_cursor: number;
  last_da_sam_sing_at: string | null;
  last_rollover_week_key: string | null;
  paused_at: string | null;
  has_seen_welcome_video?: boolean;
  welcome_video_seen_at?: string | null;
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hashClientIp(ip: string): string {
  const salt = process.env.WAIVER_IP_SALT || 'qmma-default-salt';
  return sha256Hex(`${salt}:${ip}`);
}

export async function getAuthenticatedProfile(): Promise<{
  user: UserProfile | null;
  authId: string | null;
  authEmail: string | null;
}> {
  try {
    const supabase = await createSupabaseServerClient();
    const authResult = await runWithTimeout(
      () => supabase.auth.getUser(),
      SERVER_AUTH_TIMEOUT_MS
    );

    if (authResult.timedOut) {
      return { user: null, authId: null, authEmail: null };
    }

    const authUser = authResult.value.data?.user;
    if (!authUser) {
      return { user: null, authId: null, authEmail: null };
    }

    const { data: profile } = await supabase
      .from('users')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle<UserProfile>();

    return {
      user: profile ?? null,
      authId: authUser.id,
      authEmail: authUser.email ?? null,
    };
  } catch {
    return { user: null, authId: null, authEmail: null };
  }
}

export async function requireActiveStudent(): Promise<
  { ok: true; user: UserProfile } | { ok: false; response: NextResponse }
> {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }

  if (user.account_status === 'SUSPENDED') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Account suspended', code: 'SUSPENDED' }, { status: 403 }),
    };
  }

  if (user.account_status === 'PAUSED') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Membership is paused', code: 'PAUSED' }, { status: 403 }),
    };
  }

  if (user.account_status !== 'ACTIVE') {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Onboarding or guardian consent incomplete', code: user.account_status },
        { status: 403 }
      ),
    };
  }

  if (user.signed_waiver_version !== CURRENT_WAIVER_VERSION) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: 'Updated legal waiver acceptance required', code: 'WAIVER_REQUIRED' },
        { status: 403 }
      ),
    };
  }

  return { ok: true, user };
}

export async function requireShifu(): Promise<
  { ok: true; user: UserProfile } | { ok: false; response: NextResponse }
> {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Authentication required' }, { status: 401 }),
    };
  }

  if (user.role !== 'ADMIN_SHIFU') {
    return {
      ok: false,
      response: NextResponse.json({ error: 'Shifu admin access required' }, { status: 403 }),
    };
  }

  return { ok: true, user };
}

export async function auditLog(params: {
  actorId?: string | null;
  action: string;
  targetTable: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  const admin = getSupabaseAdmin();
  await admin.from('audit_logs').insert({
    actor_id: params.actorId ?? null,
    action: params.action,
    target_table: params.targetTable,
    target_id: params.targetId ?? null,
    metadata: params.metadata ?? {},
  });
}
