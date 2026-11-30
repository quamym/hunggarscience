import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auditLog, calculateAgeFromDob, requireShifu } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

const verifySchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('GUARDIAN_OVERRIDE'),
    note: z.string().trim().min(3).max(500),
    allowCohortFeed: z.boolean().default(false),
    allowChallengeMode: z.boolean().default(false),
  }),
  z.object({
    action: z.literal('CONFIRM_AGE_18_UNLOCK'),
    note: z.string().trim().max(500).optional(),
  }),
]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await requireShifu();
    if (!guard.ok) return guard.response;
    const { user: shifu } = guard;
    const { id: studentId } = await context.params;

    const body = await req.json();
    const parsed = verifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();
    const { data: student } = await admin
      .from('users')
      .select('*')
      .eq('id', studentId)
      .maybeSingle();

    if (!student) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();

    if (parsed.data.action === 'GUARDIAN_OVERRIDE') {
      const { data: consent } = await admin
        .from('guardian_consents')
        .select('id')
        .eq('minor_user_id', student.id)
        .maybeSingle();

      if (consent) {
        await admin
          .from('guardian_consents')
          .update({
            shifu_override_verified: true,
            shifu_override_note: parsed.data.note,
            shifu_override_at: nowIso,
            allow_cohort_feed: parsed.data.allowCohortFeed,
            allow_challenge_mode: parsed.data.allowChallengeMode,
          })
          .eq('id', consent.id);
      } else {
        await admin.from('guardian_consents').insert({
          minor_user_id: student.id,
          guardian_name: 'Verified Offline by Shifu',
          guardian_email: student.email,
          portal_token_hash: `shifu-override-${student.id}-${Date.now()}`,
          token_expires_at: nowIso,
          shifu_override_verified: true,
          shifu_override_note: parsed.data.note,
          shifu_override_at: nowIso,
          allow_cohort_feed: parsed.data.allowCohortFeed,
          allow_challenge_mode: parsed.data.allowChallengeMode,
        });
      }

      await admin
        .from('users')
        .update({
          account_status: student.account_status === 'GUARDIAN_PENDING' ? 'ACTIVE' : student.account_status,
          cohort_feed_allowed: parsed.data.allowCohortFeed,
          challenge_mode_allowed: parsed.data.allowChallengeMode,
        })
        .eq('id', student.id);

      await auditLog({
        actorId: shifu.id,
        action: 'SHIFU_GUARDIAN_OVERRIDE',
        targetTable: 'users',
        targetId: student.id,
        metadata: { note: parsed.data.note },
      });

      return NextResponse.json({ ok: true, action: 'GUARDIAN_OVERRIDE' });
    }

    // CONFIRM_AGE_18_UNLOCK
    if (!student.date_of_birth || calculateAgeFromDob(student.date_of_birth) < 18) {
      return NextResponse.json(
        { error: 'Student DOB has not yet reached age 18' },
        { status: 400 }
      );
    }

    await admin
      .from('users')
      .update({
        is_minor: false,
        blue_sash_locked: false,
        cohort_feed_allowed: true,
        challenge_mode_allowed: true,
        age_18_shifu_confirmed_at: nowIso,
      })
      .eq('id', student.id);

    await auditLog({
      actorId: shifu.id,
      action: 'AGE_18_SHIFU_UNLOCK_CONFIRMED',
      targetTable: 'users',
      targetId: student.id,
      metadata: { note: parsed.data.note ?? null },
    });

    return NextResponse.json({ ok: true, action: 'CONFIRM_AGE_18_UNLOCK' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
