import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { calculateAgeFromDob, requireActiveStudent } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { loadPublishedCatalog } from '@/lib/catalog';
import { resolveDrillSwap } from '@/engine/workoutBuilder';
import { getLocalWeekStartIso, isSessionStreakEligible } from '@/engine/streakRules';
import {
  buildTechniqueProgressUpserts,
  deriveCompletedPhaseIndices,
  hydrateSpiralStateFromRows,
  shouldAdvanceLessonPointer,
  trackIdToSlug,
  type ExistingTechniqueProgress,
  type SpiralProgressRow,
} from '@/lib/workouts/technique-progress';
import { buildCoachingForBlock } from '@/lib/workouts/workoutEnricher';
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
  completedPhaseIndices: z.array(z.number().int().min(1).max(7)).default([]),
  completedBlockIds: z.array(z.string().min(1)).optional(),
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
        isMinorStudent?: boolean;
        studentAgeYears?: number;
        reviewTechniqueCodes?: string[];
        workoutType?: 'LESSON' | 'DYNAMIC_SPIRAL';
        lessonNumber?: number;
      };
    };

    if (parsed.data.action === 'swap') {
      const { targetBlockId } = parsed.data;
      if (session.credit_status !== 'IN_PROGRESS') {
        return NextResponse.json({ error: 'Cannot swap drill after workout completion' }, { status: 400 });
      }

      const unlockedTracks = storedPayload.requestContext?.unlockedTracks ?? ['VOL_1_NO_SASH'];
      const [catalog, spiralRes] = await Promise.all([
        loadPublishedCatalog(admin, unlockedTracks),
        admin
          .from('student_technique_progress')
          .select('technique_code, last_practiced_at, exposures_21d, mastery_tier, sash_tracks!inner(slug)')
          .eq('user_id', user.id),
      ]);

      if (spiralRes.error) {
        return NextResponse.json({ error: spiralRes.error.message }, { status: 500 });
      }

      const spiralState = hydrateSpiralStateFromRows(
        (spiralRes.data ?? []) as unknown as SpiralProgressRow[]
      );

      let studentAgeYears = storedPayload.requestContext?.studentAgeYears;
      if (studentAgeYears === undefined && user.date_of_birth) {
        try {
          studentAgeYears = calculateAgeFromDob(user.date_of_birth);
        } catch {
          studentAgeYears = undefined;
        }
      }

      const swapReq: WorkoutRequest = {
        studentId: user.id,
        durationMinutes: session.duration_minutes as 30 | 60 | 90,
        trackMode: session.track_mode as TrackMode,
        unlockedTracks,
        isMinorStudent: storedPayload.requestContext?.isMinorStudent ?? user.is_minor,
        studentAgeYears,
        reviewTechniqueCodes: storedPayload.requestContext?.reviewTechniqueCodes,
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
          spiralState,
        },
      };

      const replacement = resolveDrillSwap(
        storedPayload,
        targetBlockId,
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

      if (!replacement.coaching) {
        const availableGear = storedPayload.requestContext?.availableGear ?? ['NONE', 'WALL', 'TIMER_ONLY'];
        replacement.coaching = buildCoachingForBlock(replacement, {
          durationMinutes: session.duration_minutes as 30 | 60 | 90,
          hasPartner: availableGear.includes('PARTNER'),
          hasHeavyBag: availableGear.includes('HEAVY_BAG'),
          isMinor: storedPayload.requestContext?.isMinorStudent ?? user.is_minor,
        });
      }

      const updatedBlocks = storedPayload.blocks.map((b) =>
        b.blockId === targetBlockId ? replacement : b
      );
      const updatedIso = updatedBlocks.reduce(
        (sum, b) => sum + (b.prescription.isometricHoldSec ?? 0),
        0
      );
      const updatedDss = updatedBlocks.reduce(
        (sum, b) => sum + (b.prescription.daSamSingCycles ?? 0),
        0
      );
      const updatedWorkout: GeneratedWorkout = {
        ...storedPayload,
        blocks: updatedBlocks,
        totalIsometricSeconds: updatedIso,
        totalDaSamSingCycles: updatedDss,
      };

      const { data: swappedSession, error: swapUpdateErr } = await admin
        .from('workout_sessions')
        .update({
          generated_blocks_json: {
            ...updatedWorkout,
            requestContext: storedPayload.requestContext,
          },
          total_isometric_seconds: updatedIso,
          total_da_sam_sing_cycles: updatedDss,
        })
        .eq('id', sessionId)
        .eq('user_id', user.id)
        .eq('credit_status', 'IN_PROGRESS')
        .is('completed_at', null)
        .select('id')
        .maybeSingle();

      if (swapUpdateErr) {
        return NextResponse.json({ error: swapUpdateErr.message }, { status: 500 });
      }
      if (!swappedSession) {
        return NextResponse.json(
          { error: 'Cannot swap drill after workout completion' },
          { status: 409 }
        );
      }

      return NextResponse.json({ ok: true, replacement, workout: updatedWorkout });
    }

    // Complete workout flow (idempotent guard against double-counting)
    if (session.credit_status !== 'IN_PROGRESS' || session.completed_at !== null) {
      return NextResponse.json({ error: 'Workout already logged' }, { status: 409 });
    }

    const blocks = storedPayload.blocks ?? [];
    const scheduledPhases = Array.from(new Set(blocks.map((b) => b.phaseIndex)));
    const totalPhasesCount = Math.max(1, scheduledPhases.length);
    const effectiveCompletedPhases =
      parsed.data.completedBlockIds !== undefined
        ? deriveCompletedPhaseIndices(blocks, parsed.data.completedBlockIds)
        : parsed.data.completedPhaseIndices;
    const completedSet = new Set(effectiveCompletedPhases);
    const completedPhasesCount = scheduledPhases.filter((p) => completedSet.has(p)).length;
    const completionPct = Number(((completedPhasesCount / totalPhasesCount) * 100).toFixed(2));
    const streakEligible = isSessionStreakEligible(completedPhasesCount, totalPhasesCount);
    const creditStatus = streakEligible ? 'STREAK_ELIGIBLE' : 'PARTIAL_LOGGED';

    const nowIso = new Date().toISOString();
    const weekStartLocal = getLocalWeekStartIso(nowIso, user.timezone_iana);

    // Atomic transition ensures concurrent duplicate completion requests cannot double-count
    const { data: claimedSession, error: claimErr } = await admin
      .from('workout_sessions')
      .update({
        credit_status: creditStatus,
        completed_at: nowIso,
      })
      .eq('id', sessionId)
      .eq('user_id', user.id)
      .eq('credit_status', 'IN_PROGRESS')
      .is('completed_at', null)
      .select('id')
      .maybeSingle();

    if (claimErr) {
      return NextResponse.json({ error: claimErr.message }, { status: 500 });
    }
    if (!claimedSession) {
      return NextResponse.json({ error: 'Workout already logged' }, { status: 409 });
    }

    const { error: logErr } = await admin.from('workout_logs').insert({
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
      technique_snapshot_json: blocks,
      logged_at: nowIso,
    });

    if (logErr) {
      await admin
        .from('workout_sessions')
        .update({ credit_status: 'IN_PROGRESS', completed_at: null })
        .eq('id', sessionId)
        .eq('user_id', user.id);
      return NextResponse.json({ error: logErr.message }, { status: 500 });
    }

    let techniquesUpdated = 0;
    let nextLessonNumber: number | null = null;
    let reachedGateBoundary = false;
    let activeGateId: string | null = null;

    if (streakEligible) {
      const userUpdates: Record<string, unknown> = {
        no_sash_loop_cursor: storedPayload.nextNoSashLoopCursor ?? user.no_sash_loop_cursor,
      };
      if ((storedPayload.totalDaSamSingCycles ?? 0) > 0) {
        userUpdates.last_da_sam_sing_at = nowIso;
      }
      const { error: userUpdateErr } = await admin
        .from('users')
        .update(userUpdates)
        .eq('id', user.id);
      if (userUpdateErr) {
        return NextResponse.json({ error: userUpdateErr.message }, { status: 500 });
      }

      // Upsert Merzenich 21-day spiral state in public.student_technique_progress
      const neededSlugs = Array.from(
        new Set(['no-sash', ...blocks.map((b) => trackIdToSlug(b.trackId))])
      );
      const candidateCodes = Array.from(
        new Set(blocks.map((b) => b.techniqueId.trim()).filter(Boolean))
      );

      if (candidateCodes.length > 0) {
        const [tracksRes, progressRes] = await Promise.all([
          admin.from('sash_tracks').select('id, slug').in('slug', neededSlugs),
          admin
            .from('student_technique_progress')
            .select('technique_code, track_id, last_practiced_at, exposures_21d, mastery_tier')
            .eq('user_id', user.id)
            .in('technique_code', candidateCodes),
        ]);

        if (tracksRes.error) {
          return NextResponse.json({ error: tracksRes.error.message }, { status: 500 });
        }
        if (progressRes.error) {
          return NextResponse.json({ error: progressRes.error.message }, { status: 500 });
        }

        const trackIdBySlug: Record<string, string> = {};
        for (const row of tracksRes.data ?? []) {
          trackIdBySlug[row.slug] = row.id;
        }

        const existingByCode: Record<string, ExistingTechniqueProgress> = {};
        for (const row of progressRes.data ?? []) {
          existingByCode[row.technique_code] = row as ExistingTechniqueProgress;
        }

        const progressUpserts = buildTechniqueProgressUpserts({
          userId: user.id,
          blocks,
          completedBlockIds: parsed.data.completedBlockIds,
          completedPhaseIndices: effectiveCompletedPhases,
          trackIdBySlug,
          existingByCode,
          completedAtIso: nowIso,
          sessionCompletedAt: session.completed_at,
          streakEligible,
        });

        if (progressUpserts.length > 0) {
          const { error: progressUpsertErr } = await admin
            .from('student_technique_progress')
            .upsert(progressUpserts, { onConflict: 'user_id,technique_code' });
          if (progressUpsertErr) {
            return NextResponse.json({ error: progressUpsertErr.message }, { status: 500 });
          }
          techniquesUpdated = progressUpserts.length;
        }
      }

      // Auto-advance within-Gate lesson pointer if not yet at Gate boundary
      const { data: enrollment, error: enrollmentFetchErr } = await admin
        .from('student_track_enrollments')
        .select('id, track_id, current_gate_number, current_lesson_number')
        .eq('user_id', user.id)
        .eq('track_role', 'PRIMARY_ADVANCE')
        .maybeSingle();

      if (enrollmentFetchErr) {
        return NextResponse.json({ error: enrollmentFetchErr.message }, { status: 500 });
      }

      if (enrollment) {
        const { data: currentGate } = await admin
          .from('gates')
          .select('id')
          .eq('track_id', enrollment.track_id)
          .eq('gate_number', enrollment.current_gate_number)
          .maybeSingle();

        let gateCapLesson = 30;
        if (currentGate) {
          activeGateId = currentGate.id;
          const { data: lastGateLesson } = await admin
            .from('lessons')
            .select('lesson_number')
            .eq('gate_id', currentGate.id)
            .order('lesson_number', { ascending: false })
            .limit(1)
            .maybeSingle();
          gateCapLesson = lastGateLesson?.lesson_number ?? 30;
        }

        const currentLessonNum = Number(enrollment.current_lesson_number ?? 1);
        const completedLessonNum =
          storedPayload.briefing?.workoutType === 'LESSON'
            ? storedPayload.briefing?.lessonNumber
            : undefined;
        const shouldAdvanceLesson = shouldAdvanceLessonPointer({
          workoutType: storedPayload.briefing?.workoutType,
          completedLessonNum,
          currentLessonNum,
          gateCapLesson,
        });

        const resolvedNextLesson = shouldAdvanceLesson
          ? currentLessonNum + 1
          : currentLessonNum;

        if (shouldAdvanceLesson) {
          const { error: enrollmentUpdateErr } = await admin
            .from('student_track_enrollments')
            .update({ current_lesson_number: resolvedNextLesson })
            .eq('id', enrollment.id)
            .eq('current_lesson_number', currentLessonNum)
            .select('id')
            .maybeSingle();
          if (enrollmentUpdateErr) {
            return NextResponse.json({ error: enrollmentUpdateErr.message }, { status: 500 });
          }
        }
        nextLessonNumber = resolvedNextLesson;
        reachedGateBoundary = resolvedNextLesson >= gateCapLesson;
      }
    }

    return NextResponse.json({
      ok: true,
      creditStatus,
      streakEligible,
      completionPct,
      weekStartLocal,
      techniquesUpdated,
      nextLessonNumber,
      reachedGateBoundary,
      activeGateId,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
