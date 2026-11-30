import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auditLog, requireActiveStudent } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  ALLOWED_GATE_MIME_TYPES,
  deleteObject,
  headObject,
  MAX_GATE_VIDEO_BYTES,
  MAX_GATE_VIDEO_SECONDS,
} from '@/lib/r2';
import { sendShifuNewGateSubmissionEmail } from '@/lib/email';

const confirmSchema = z.object({
  storageKey: z.string().min(10),
  durationSec: z.number().int().min(1).max(MAX_GATE_VIDEO_SECONDS),
  sizeBytes: z.number().int().min(1).max(MAX_GATE_VIDEO_BYTES),
  mimeType: z.enum(ALLOWED_GATE_MIME_TYPES),
  visibility: z.enum(['PRIVATE_1_TO_1', 'SHARED_COHORT']).default('PRIVATE_1_TO_1'),
  studentNote: z.string().max(1000).optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ gateId: string }> }
) {
  try {
    const guard = await requireActiveStudent();
    if (!guard.ok) return guard.response;
    const { user } = guard;
    const { gateId } = await context.params;

    const body = await req.json();
    const parsed = confirmSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid gate confirmation payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (!parsed.data.storageKey.startsWith(`gates/${user.id}/${gateId}/`)) {
      return NextResponse.json({ error: 'Storage key ownership mismatch' }, { status: 403 });
    }

    const effectiveVisibility =
      user.is_minor && !user.cohort_feed_allowed ? 'PRIVATE_1_TO_1' : parsed.data.visibility;

    // Verify object was uploaded directly to R2 and adheres to 250 MB cap
    const objHead = await headObject(parsed.data.storageKey);
    if (!objHead.exists || objHead.contentLength <= 0 || objHead.contentLength > MAX_GATE_VIDEO_BYTES) {
      return NextResponse.json(
        { error: 'Uploaded video missing or exceeds 250 MB R2 limit' },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();
    const { data: gate } = await admin
      .from('gates')
      .select('id, track_id, gate_number')
      .eq('id', gateId)
      .maybeSingle();

    if (!gate) {
      return NextResponse.json({ error: 'Gate not found' }, { status: 404 });
    }

    // Load existing attempts for this (user, gate)
    const { data: priorAttempts } = await admin
      .from('gate_submissions')
      .select('id, attempt_number, status, storage_key')
      .eq('user_id', user.id)
      .eq('gate_id', gate.id)
      .order('attempt_number', { ascending: true });

    const attempts = priorAttempts ?? [];
    const nextAttemptNumber =
      attempts.length > 0 ? attempts[attempts.length - 1].attempt_number + 1 : 1;

    // Supersede open attempts
    const openIds = attempts
      .filter((a) => a.status === 'PENDING_REVIEW' || a.status === 'RETRY')
      .map((a) => a.id);

    if (openIds.length > 0) {
      await admin
        .from('gate_submissions')
        .update({ status: 'SUPERSEDED' })
        .in('id', openIds);
    }

    // Enforce retention cap: retain at most last 2 attempts (current + 1 prior)
    if (attempts.length >= 2) {
      const toTrim = attempts.slice(0, attempts.length - 1);
      for (const old of toTrim) {
        if (old.storage_key) {
          try {
            await deleteObject(old.storage_key);
          } catch {
            // Non-fatal if already purged
          }
          await admin
            .from('gate_submissions')
            .update({ storage_key: null, purged_90d_at: new Date().toISOString() })
            .eq('id', old.id);
        }
      }
    }

    const { data: created, error: insertErr } = await admin
      .from('gate_submissions')
      .insert({
        user_id: user.id,
        track_id: gate.track_id,
        gate_id: gate.id,
        attempt_number: nextAttemptNumber,
        status: 'PENDING_REVIEW',
        visibility: effectiveVisibility,
        storage_key: parsed.data.storageKey,
        video_duration_sec: parsed.data.durationSec,
        video_size_bytes: objHead.contentLength,
        mime_type: parsed.data.mimeType,
        student_note: parsed.data.studentNote ?? null,
      })
      .select('id')
      .single();

    if (insertErr || !created) {
      return NextResponse.json(
        { error: insertErr?.message ?? 'Failed to record submission' },
        { status: 500 }
      );
    }

    await auditLog({
      actorId: user.id,
      action: 'GATE_VIDEO_SUBMITTED',
      targetTable: 'gate_submissions',
      targetId: created.id,
      metadata: {
        gate_number: gate.gate_number,
        attempt_number: nextAttemptNumber,
        visibility: effectiveVisibility,
      },
    });

    // Notify Shifu admin
    const { data: shifu } = await admin
      .from('users')
      .select('email')
      .eq('role', 'ADMIN_SHIFU')
      .limit(1)
      .maybeSingle();

    if (shifu?.email) {
      try {
        await sendShifuNewGateSubmissionEmail({
          shifuEmail: shifu.email,
          studentName: user.display_name,
          gateNumber: gate.gate_number,
          visibility: effectiveVisibility,
        });
      } catch {
        // Email failure should not fail the student's uploaded submission
      }
    }

    return NextResponse.json({
      ok: true,
      submissionId: created.id,
      attemptNumber: nextAttemptNumber,
      visibility: effectiveVisibility,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
