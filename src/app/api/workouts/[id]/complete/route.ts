import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireActiveStudent } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { loadPublishedCatalog } from '@/lib/catalog';
import { resolveDrillSwap } from '@/engine/workoutBuilder';
import { getLocalWeekStartIso, isSessionStreakEligible } from '@/engine/streakRules';
import type {
  GeneratedWorkout,
  GearItem,
  InjuryZone,
  ReadinessTier,
  SpaceTier,
  TrackId,
  TrackMode,
  WorkoutRequest,
} from '@/engine/types';

const swapSchema = z.object({
  action: z.literal('swap'),
  targetBlockId: z.string().min(1),
});

const completeSchema = z.object({
  action: z.literal('complete').default('complete'),
  completedPhaseIndices: z.array(z.number().int().min(1).max(7)),
  actualDurationSeconds: z.number().int().min(0).max(14400).default(0),
  safetyOverrideLogged: z.boolean().default(false),
  safetyOverrideReason: z.string().max(400).optional(),
});

const patchSchema = z.union([swapSchema, completeSchema]);

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const guard = await requireActiveStudent();
    if (!guard.ok) return guard.response;
    const { user } = guard;
    const { id: sessionId } = await context.params;

    const body = await req.json();
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid workout update payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();
    const { data: session } = await admin
      .from('workout_sessions')
      .select('*')
      .eq('id', sessionId)
      .eq('user_id', user.id)
      .maybeSingle();

    if (!session) {
      return NextResponse.json({ error: 'Workout session not found' }, { status: 404 });
    }

    const storedPayload = session.generated_blocks_json as GeneratedWorkout & {
      requestContext?: {
        spaceTier?: SpaceTier;
        availableGear?: GearItem[];
        audioOnly?: boolean;
        readinessTier?: ReadinessTier;
        unlockedTracks?: TrackId[];
      };
    };

    if (parsed.data.action === 'swap') {
      if (session.credit_status !== 'IN_PROGRESS') {
        return NextResponse.json({ error: 'Cannot swap drill after workout completion' }, { status: 400 });
      }

      const unlockedTracks = storedPayload.requestContext?.unlockedTracks ?? ['VOL_1_NO_SASH'];
      const catalog = await loadPublishedCatalog(admin, unlockedTracks);
      const swapReq: WorkoutRequest = {
        studentId: user.id,
        durationMinutes: session.duration_minutes as 30 | 60 | 90,
        trackMode: session.track_mode as TrackMode,
        unlockedTracks,
        environment: {
          spaceTier: storedPayload.requestContext?.spaceTier ?? 'STANDARD',
          availableGear: storedPayload.requestContext?.availableGear ?? ['NONE', 'WALL', 'TIMER_ONLY'],
          audioOnly: storedPayload.requestContext?.audioOnly ?? false,
        },
        dailyCheckIn: {
          sleepHours: Number(session.sleep_hours_input ?? 7.5),
          activeInjuries: (session.active_injury_flags ?? []) as InjuryZone[],
          readinessTier: storedPayload.requestContext?.readinessTier ?? 'UNSET',
        },
        historyContext: {
          lastDaSamSingAtUtc: user.last_da_sam_sing_at,
          noSashLoopCursor: user.no_sash_loop_cursor ?? 0,
          spiralState: {},
        },
      };

      const replacement = resolveDrillSwap(
        storedPayload,
        parsed.data.targetBlockId,
        swapReq,
        catalog,
        new Date().toISOString()
      );

      if (!replacement) {
        return NextResponse.json(
          { error: 'No eligible safe swap candidate found for this phase' },
          { status: 409 }
        );
      }

      const updatedBlocks = storedPayload.blocks.map((b) =>
        b.blockId === parsed.data.targetBlockId ? replacement : b
      );
      const updatedWorkout: GeneratedWorkout = { ...storedPayload, blocks: updatedBlocks };

      await admin
        .from('workout_sessions')
        .update({
          generated_blocks_json: {
            ...updatedWorkout,
            requestContext: storedPayload.requestContext,
          },
        })
        .eq('id', sessionId);

      return NextResponse.json({ ok: true, replacement, workout: updatedWorkout });
    }

    // Complete workout flow
    if (session.credit_status !== 'IN_PROGRESS') {
      return NextResponse.json({ error: 'Workout already logged' }, { status: 409 });
    }

    const scheduledPhases = Array.from(
      new Set((storedPayload.blocks ?? []).map((b) => b.phaseIndex))
    );
    const totalPhasesCount = Math.max(1, scheduledPhases.length);
    const completedSet = new Set(parsed.data.completedPhaseIndices);
    const completedPhasesCount = scheduledPhases.filter((p) => completedSet.has(p)).length;
    const completionPct = Number(((completedPhasesCount / totalPhasesCount) * 100).toFixed(2));
    const streakEligible = isSessionStreakEligible(completedPhasesCount, totalPhasesCount);
    const creditStatus = streakEligible ? 'STREAK_ELIGIBLE' : 'PARTIAL_LOGGED';

    const nowIso = new Date().toISOString();
    const weekStartLocal = getLocalWeekStartIso(nowIso, user.timezone_iana);

    await admin
      .from('workout_sessions')
      .update({
        credit_status: creditStatus,
        completed_at: nowIso,
      })
      .eq('id', sessionId);

    await admin.from('workout_logs').insert({
      session_id: sessionId,
      user_id: user.id,
      week_start_local: weekStartLocal,
      completed_phases_count: completedPhasesCount,
      total_phases_count: totalPhasesCount,
      completion_pct: completionPct,
      streak_eligible: streakEligible,
      actual_duration_seconds: parsed.data.actualDurationSeconds,
      safety_override_logged: parsed.data.safetyOverrideLogged,
      safety_override_reason: parsed.data.safetyOverrideReason ?? null,
      technique_snapshot_json: storedPayload.blocks ?? [],
      logged_at: nowIso,
    });

    if (streakEligible) {
      const userUpdates: Record<string, unknown> = {
        no_sash_loop_cursor: storedPayload.nextNoSashLoopCursor ?? user.no_sash_loop_cursor,
      };
      if ((storedPayload.totalDaSamSingCycles ?? 0) > 0) {
        userUpdates.last_da_sam_sing_at = nowIso;
      }
      await admin.from('users').update(userUpdates).eq('id', user.id);

      // Auto-advance within-Gate lesson pointer if not yet at Gate boundary
      const { data: enrollment } = await admin
        .from('student_track_enrollments')
        .select('id, track_id, current_gate_number, current_lesson_number')
        .eq('user_id', user.id)
        .eq('track_role', 'PRIMARY_ADVANCE')
        .maybeSingle();

      if (enrollment) {
        const { data: currentGate } = await admin
          .from('gates')
          .select('id')
          .eq('track_id', enrollment.track_id)
          .eq('gate_number', enrollment.current_gate_number)
          .maybeSingle();

        let gateCapLesson = 30;
        if (currentGate) {
          const { data: lastGateLesson } = await admin
            .from('lessons')
            .select('lesson_number')
            .eq('gate_id', currentGate.id)
            .order('lesson_number', { ascending: false })
            .limit(1)
            .maybeSingle();
          gateCapLesson = lastGateLesson?.lesson_number ?? 30;
        }

        if (enrollment.current_lesson_number < gateCapLesson) {
          await admin
            .from('student_track_enrollments')
            .update({ current_lesson_number: enrollment.current_lesson_number + 1 })
            .eq('id', enrollment.id);
        }
      }
    }

    return NextResponse.json({
      ok: true,
      creditStatus,
      streakEligible,
      completionPct,
      weekStartLocal,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
