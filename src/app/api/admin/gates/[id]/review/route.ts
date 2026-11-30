import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auditLog, requireShifu } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { sendGateReviewEmail } from '@/lib/email';

const reviewSchema = z
  .object({
    outcome: z.enum(['PASS', 'RETRY']),
    feedbackNote: z.string().trim().max(2000).optional(),
  })
  .refine(
    (data) => data.outcome !== 'RETRY' || Boolean(data.feedbackNote && data.feedbackNote.length > 0),
    { message: 'A coaching feedback note is required when requesting a Retry.' }
  );

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await requireShifu();
    if (!guard.ok) return guard.response;
    const { user: shifu } = guard;
    const { id: submissionId } = await context.params;

    const body = await req.json();
    const parsed = reviewSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();
    const { data: submission } = await admin
      .from('gate_submissions')
      .select(
        `
        *,
        users!gate_submissions_user_id_fkey (id, email, display_name, is_minor),
        gates!inner (id, gate_number, unlock_after_lesson_number),
        sash_tracks!inner (id, title)
      `
      )
      .eq('id', submissionId)
      .maybeSingle();

    if (!submission) {
      return NextResponse.json({ error: 'Gate submission not found' }, { status: 404 });
    }

    const nowIso = new Date().toISOString();
    await admin
      .from('gate_submissions')
      .update({
        status: parsed.data.outcome,
        shifu_feedback_note: parsed.data.feedbackNote ?? null,
        reviewed_by: shifu.id,
        reviewed_at: nowIso,
      })
      .eq('id', submissionId);

    const gateInfo = submission.gates as unknown as {
      gate_number: number;
      unlock_after_lesson_number: number;
    };
    const trackInfo = submission.sash_tracks as unknown as { id: string; title: string };
    const studentInfo = submission.users as unknown as {
      id: string;
      email: string;
      display_name: string;
      is_minor: boolean;
    };

    if (parsed.data.outcome === 'PASS') {
      const { data: enrollment } = await admin
        .from('student_track_enrollments')
        .select('*')
        .eq('user_id', studentInfo.id)
        .eq('track_id', trackInfo.id)
        .maybeSingle();

      if (enrollment) {
        const { data: nextGate } = await admin
          .from('gates')
          .select('gate_number, unlock_after_lesson_number')
          .eq('track_id', trackInfo.id)
          .eq('gate_number', gateInfo.gate_number + 1)
          .maybeSingle();

        if (nextGate) {
          await admin
            .from('student_track_enrollments')
            .update({
              current_gate_number: nextGate.gate_number,
              current_lesson_number: nextGate.unlock_after_lesson_number + 1,
            })
            .eq('id', enrollment.id);
        } else if (enrollment.track_role === 'SPIRAL_LOOP') {
          // Multi-track continuous front-to-back looping without erasing logs
          await admin
            .from('student_track_enrollments')
            .update({
              current_gate_number: 1,
              current_lesson_number: 1,
              loop_count: enrollment.loop_count + 1,
            })
            .eq('id', enrollment.id);
        } else {
          await admin
            .from('student_track_enrollments')
            .update({ status: 'COMPLETED_READY_FOR_LOOP' })
            .eq('id', enrollment.id);
        }
      }
    }

    await auditLog({
      actorId: shifu.id,
      action: `GATE_REVIEW_${parsed.data.outcome}`,
      targetTable: 'gate_submissions',
      targetId: submissionId,
      metadata: {
        student_id: studentInfo.id,
        gate_number: gateInfo.gate_number,
        track_title: trackInfo.title,
      },
    });

    // Notify student (and guardian if <18)
    const recipients = [studentInfo.email];
    if (studentInfo.is_minor) {
      const { data: guardian } = await admin
        .from('guardian_consents')
        .select('guardian_email')
        .eq('minor_user_id', studentInfo.id)
        .maybeSingle();
      if (guardian?.guardian_email) {
        recipients.push(guardian.guardian_email);
      }
    }

    try {
      await sendGateReviewEmail({
        to: recipients,
        studentName: studentInfo.display_name,
        trackTitle: trackInfo.title,
        gateNumber: gateInfo.gate_number,
        outcome: parsed.data.outcome,
        feedbackNote: parsed.data.feedbackNote,
      });
    } catch {
      // Non-blocking email failure
    }

    return NextResponse.json({
      ok: true,
      outcome: parsed.data.outcome,
      reviewedAt: nowIso,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
