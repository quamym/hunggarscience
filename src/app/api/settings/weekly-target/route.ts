import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auditLog, requireActiveStudent } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  isAtGateBoundaryForWeeklyTarget,
  type GateBoundaryInfo,
} from '@/lib/weeklyTargetCore';

const targetSchema = z.object({
  weeklyTargetSessions: z.number().int().min(1).max(7),
});

/**
 * BR-3.2: Weekly commitment Xx/wk is locked during active Gates and
 * editable ONLY between a Gate PASS and starting the next Gate.
 */
export async function PATCH(req: NextRequest) {
  try {
    const guard = await requireActiveStudent();
    if (!guard.ok) return guard.response;
    const { user } = guard;

    const body = await req.json();
    const parsed = targetSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Weekly target must be 1–7' }, { status: 400 });
    }

    const admin = getSupabaseAdmin();
    const { data: enrollment } = await admin
      .from('student_track_enrollments')
      .select('track_id, current_gate_number, current_lesson_number')
      .eq('user_id', user.id)
      .eq('track_role', 'PRIMARY_ADVANCE')
      .maybeSingle();

    let atGateBoundary = false;
    if (enrollment) {
      if (enrollment.current_gate_number === 1) {
        const { data: currentGate } = await admin
          .from('gates')
          .select('id, gate_number, unlock_after_lesson_number')
          .eq('track_id', enrollment.track_id)
          .eq('gate_number', 1)
          .maybeSingle<GateBoundaryInfo>();

        atGateBoundary = isAtGateBoundaryForWeeklyTarget({
          enrollment,
          currentGate,
          prevGate: null,
          hasPrevGatePass: false,
        });
      } else {
        const [{ data: currentGate }, { data: prevGate }] = await Promise.all([
          admin
            .from('gates')
            .select('id, gate_number, unlock_after_lesson_number')
            .eq('track_id', enrollment.track_id)
            .eq('gate_number', enrollment.current_gate_number)
            .maybeSingle<GateBoundaryInfo>(),
          admin
            .from('gates')
            .select('id, gate_number, unlock_after_lesson_number')
            .eq('track_id', enrollment.track_id)
            .eq('gate_number', enrollment.current_gate_number - 1)
            .maybeSingle<GateBoundaryInfo>(),
        ]);

        let hasPrevGatePass = false;
        if (prevGate) {
          const { data: passRow } = await admin
            .from('gate_submissions')
            .select('id')
            .eq('user_id', user.id)
            .eq('gate_id', prevGate.id)
            .eq('status', 'PASS')
            .order('submitted_at', { ascending: false })
            .limit(1)
            .maybeSingle();
          hasPrevGatePass = Boolean(passRow);
        }

        atGateBoundary = isAtGateBoundaryForWeeklyTarget({
          enrollment,
          currentGate,
          prevGate,
          hasPrevGatePass,
        });
      }
    }

    if (!atGateBoundary) {
      return NextResponse.json(
        {
          error: 'Weekly goal is locked during active Gates. Adjust it right after passing a Gate.',
          code: 'GATE_LOCKED_GOAL',
        },
        { status: 403 }
      );
    }

    const { error: targetUpdateErr } = await admin
      .from('users')
      .update({ pending_weekly_target: parsed.data.weeklyTargetSessions })
      .eq('id', user.id);

    if (targetUpdateErr) {
      return NextResponse.json({ error: targetUpdateErr.message }, { status: 500 });
    }

    await auditLog({
      actorId: user.id,
      action: 'WEEKLY_TARGET_QUEUED',
      targetTable: 'users',
      targetId: user.id,
      metadata: { pending_weekly_target: parsed.data.weeklyTargetSessions },
    });

    return NextResponse.json({
      ok: true,
      pendingWeeklyTarget: parsed.data.weeklyTargetSessions,
      appliesAt: 'Next Monday 00:00 local time',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
