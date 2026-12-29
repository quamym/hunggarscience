import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { auditLog, calculateAgeFromDob } from '@/lib/guards';
import { createPresignedGetUrl, deleteObject } from '@/lib/r2';
import { sendAge18TransitionAlertEmail, sendDay83PurgeWarningEmail } from '@/lib/email';
import { evaluateWeeklyRollover, getLocalWeekStartIso, getWeekKey } from '@/engine/streakRules';

function isAuthorizedCron(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const authHeader = req.headers.get('authorization');
  return authHeader === `Bearer ${secret}`;
}

function getPreviousWeekLocalMonday(nowIso: string, timezoneIana: string): string {
  const currentMondayIso = getLocalWeekStartIso(nowIso, timezoneIana);
  const currentMondayMs = Date.parse(`${currentMondayIso}T00:00:00Z`);
  const prevMonday = new Date(currentMondayMs - 7 * 86_400_000);
  return prevMonday.toISOString().slice(0, 10);
}

function getLocalHourAndDay(now: Date, timezoneIana: string): { weekday: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezoneIana,
    weekday: 'short',
    hour: 'numeric',
    hour12: false,
  }).formatToParts(now);

  const map: Record<string, string> = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  return {
    weekday: map.weekday ?? 'Mon',
    hour: Number(map.hour ?? 0),
  };
}

export async function POST(req: NextRequest) {
  if (!isAuthorizedCron(req)) {
    return NextResponse.json({ error: 'Unauthorized cron request' }, { status: 401 });
  }

  const admin = getSupabaseAdmin();
  const now = new Date();
  const nowIso = now.toISOString();
  const summary = {
    rolloversProcessed: 0,
    day83WarningsSent: 0,
    day90Purged: 0,
    age18AlertsSent: 0,
  };

  // 1. Monday 00:00 Local-TZ Streak Rollovers & Age-18 Detection
  const { data: students } = await admin
    .from('users')
    .select(
      'id, email, display_name, account_status, date_of_birth, is_minor, age_18_transition_notified_at, timezone_iana, weekly_target_sessions, pending_weekly_target, weekly_streak_count, last_rollover_week_key, paused_at'
    )
    .in('account_status', ['ACTIVE', 'PAUSED']);

  const { data: shifuUser } = await admin
    .from('users')
    .select('email')
    .eq('role', 'ADMIN_SHIFU')
    .limit(1)
    .maybeSingle();

  for (const s of students ?? []) {
    // 1a. Idempotent Weekly Streak Rollover
    const currentWeekStart = getLocalWeekStartIso(nowIso, s.timezone_iana);
    const currentWeekKey = getWeekKey(currentWeekStart);

    if (s.last_rollover_week_key && s.last_rollover_week_key !== currentWeekKey) {
      const prevMondayIso = getPreviousWeekLocalMonday(nowIso, s.timezone_iana);
      const { count } = await admin
        .from('workout_logs')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', s.id)
        .eq('week_start_local', prevMondayIso)
        .eq('streak_eligible', true);

      const rollover = evaluateWeeklyRollover({
        currentStreak: s.weekly_streak_count,
        weeklyTarget: s.weekly_target_sessions,
        eligibleSessionsCount: count ?? 0,
        hadPausedDayInWeek: s.account_status === 'PAUSED' || Boolean(s.paused_at),
      });

      await admin
        .from('users')
        .update({
          weekly_streak_count: rollover.nextStreak,
          weekly_target_sessions: s.pending_weekly_target ?? s.weekly_target_sessions,
          pending_weekly_target: null,
          last_rollover_week_key: currentWeekKey,
        })
        .eq('id', s.id);

      summary.rolloversProcessed += 1;
    } else if (!s.last_rollover_week_key) {
      await admin
        .from('users')
        .update({ last_rollover_week_key: currentWeekKey })
        .eq('id', s.id);
    }

    // 1b. Age-18 Milestone Alert (does NOT auto-lift protections without dual confirmation)
    if (
      s.is_minor &&
      s.date_of_birth &&
      !s.age_18_transition_notified_at &&
      calculateAgeFromDob(s.date_of_birth, now) >= 18
    ) {
      await admin
        .from('users')
        .update({ age_18_transition_notified_at: nowIso })
        .eq('id', s.id);

      if (shifuUser?.email) {
        try {
          await sendAge18TransitionAlertEmail({
            shifuEmail: shifuUser.email,
            studentName: s.display_name,
            studentEmail: s.email,
          });
          summary.age18AlertsSent += 1;
        } catch {
          // Non-fatal
        }
      }
    }
  }

  // 2. Day 83 Export Warning & Day 90 Binary Auto-Purge
  const day83Cutoff = new Date(now.getTime() - 83 * 86_400_000).toISOString();
  const day90Cutoff = new Date(now.getTime() - 90 * 86_400_000).toISOString();

  const { data: warnRows } = await admin
    .from('gate_submissions')
    .select(
      `
      id,
      storage_key,
      users!gate_submissions_user_id_fkey (email, display_name),
      gates!inner (gate_number)
    `
    )
    .not('storage_key', 'is', null)
    .is('warned_83d_at', null)
    .is('purged_90d_at', null)
    .lte('submitted_at', day83Cutoff);

  for (const row of warnRows ?? []) {
    if (!row.storage_key) continue;
    const student = row.users as unknown as { email: string; display_name: string };
    const gate = row.gates as unknown as { gate_number: number };
    try {
      const downloadUrl = await createPresignedGetUrl({
        key: row.storage_key,
        expiresInSeconds: 7 * 86400,
        downloadFilename: `qmma-gate-${gate.gate_number}.mp4`,
      });
      await sendDay83PurgeWarningEmail({
        to: student.email,
        studentName: student.display_name,
        gateNumber: gate.gate_number,
        downloadUrl,
      });
      await admin
        .from('gate_submissions')
        .update({ warned_83d_at: nowIso })
        .eq('id', row.id);
      summary.day83WarningsSent += 1;
    } catch {
      // Retry next hourly sweep
    }
  }

  const { data: purgeRows } = await admin
    .from('gate_submissions')
    .select('id, storage_key')
    .not('storage_key', 'is', null)
    .is('purged_90d_at', null)
    .lte('submitted_at', day90Cutoff);

  for (const row of purgeRows ?? []) {
    if (!row.storage_key) continue;
    try {
      await deleteObject(row.storage_key);
      await admin
        .from('gate_submissions')
        .update({ storage_key: null, purged_90d_at: nowIso })
        .eq('id', row.id);
      await auditLog({
        action: 'GATE_VIDEO_PURGED_90D',
        targetTable: 'gate_submissions',
        targetId: row.id,
        metadata: { old_storage_key: row.storage_key },
      });
      summary.day90Purged += 1;
    } catch {
      // Retry next hourly sweep
    }
  }

  const chicagoNow = getLocalHourAndDay(now, 'America/Chicago');

  return NextResponse.json({
    ok: true,
    ranAt: nowIso,
    chicagoWindow: chicagoNow,
    summary,
  });
}

export async function GET(req: NextRequest) {
  return POST(req);
}
