import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { calculateAgeFromDob, requireActiveStudent } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { loadPublishedCatalog } from '@/lib/catalog';
import { buildLessonWorkout, buildWorkout } from '@/engine/workoutBuilder';
import { getGateCapLesson, getLessonWorkout } from '@/data/lessonWorkouts';
import type { GeneratedWorkout, TrackId, WorkoutRequest } from '@/engine/types';
import {
  hydrateSpiralStateFromRows,
  type SpiralProgressRow,
} from '@/lib/workouts/technique-progress';

const generateWorkoutSchema = z.object({
  durationMinutes: z.union([z.literal(30), z.literal(60), z.literal(90)]),
  workoutType: z.enum(['LESSON', 'DYNAMIC_SPIRAL']).default('LESSON'),
  lessonNumber: z.number().int().min(1).max(30).optional(),
  trackMode: z
    .enum(['SINGLE_NO_SASH', 'CONCURRENT_30_70', 'CONCURRENT_50_50', 'SINGLE_WHITE_SASH'])
    .default('SINGLE_NO_SASH'),
  chosenMode: z.enum(['MODE_A', 'MODE_B']).default('MODE_A'),
  spaceTier: z.enum(['TIGHT', 'STANDARD', 'OPEN']).default('STANDARD'),
  availableGear: z
    .array(z.enum(['NONE', 'WALL', 'HEAVY_BAG', 'WOODEN_DUMMY', 'PARTNER', 'TIMER_ONLY']))
    .default(['NONE', 'WALL', 'TIMER_ONLY']),
  audioOnly: z.boolean().default(false),
  sleepHours: z.number().min(0).max(24),
  activeInjuries: z.array(
    z.enum(['KNEE', 'SHOULDER', 'WRIST', 'LOWER_BACK', 'ANKLE', 'ELBOW'])
  ),
  readinessTier: z.enum(['GREEN', 'AMBER', 'RED', 'UNSET']),
  reviewTechniqueCodes: z.array(z.string().min(1).max(32)).max(60).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const guard = await requireActiveStudent();
    if (!guard.ok) return guard.response;
    const { user } = guard;

    const body = await req.json();
    const parsed = generateWorkoutSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid workout request', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();

    // Load student's unlocked tracks & current progress tracker position
    const { data: enrollments } = await admin
      .from('student_track_enrollments')
      .select('track_id, track_role, current_gate_number, current_lesson_number, sash_tracks!inner(slug)')
      .eq('user_id', user.id);

    const unlockedTracks: TrackId[] = [];
    for (const row of enrollments ?? []) {
      const slug = (row as unknown as { sash_tracks?: { slug?: string } }).sash_tracks?.slug;
      if (slug === 'white-sash') unlockedTracks.push('VOL_2_WHITE_SASH');
      else unlockedTracks.push('VOL_1_NO_SASH');
    }
    if (unlockedTracks.length === 0) {
      unlockedTracks.push('VOL_1_NO_SASH');
    }

    const primaryEnrollment =
      (enrollments ?? []).find((e) => e.track_role === 'PRIMARY_ADVANCE') ?? enrollments?.[0];
    const currentGateNumber = primaryEnrollment?.current_gate_number ?? 1;
    const currentLessonNumber = primaryEnrollment?.current_lesson_number ?? 1;
    const gateCapLesson =
      user.role === 'ADMIN_SHIFU' ? 30 : getGateCapLesson(currentGateNumber);

    // Clamp trackMode if student only has No Sash unlocked
    const effectiveTrackMode =
      unlockedTracks.includes('VOL_2_WHITE_SASH') ? parsed.data.trackMode : 'SINGLE_NO_SASH';

    // Load Merzenich spiral state
    const { data: spiralRows } = await admin
      .from('student_technique_progress')
      .select('technique_code, last_practiced_at, exposures_21d, mastery_tier, sash_tracks!inner(slug)')
      .eq('user_id', user.id);

    const spiralState = hydrateSpiralStateFromRows(
      (spiralRows ?? []) as unknown as SpiralProgressRow[]
    );

    const catalog = await loadPublishedCatalog(admin, unlockedTracks);
    const nowUtc = new Date().toISOString();

    let studentAgeYears: number | undefined;
    if (user.date_of_birth) {
      try {
        studentAgeYears = calculateAgeFromDob(user.date_of_birth);
      } catch {
        studentAgeYears = undefined;
      }
    }

    const reviewTechniqueCodes = parsed.data.reviewTechniqueCodes
      ?.map((c) => c.trim().toUpperCase())
      .filter(Boolean);

    const workoutReq: WorkoutRequest = {
      studentId: user.id,
      durationMinutes: parsed.data.durationMinutes,
      trackMode: effectiveTrackMode,
      unlockedTracks,
      workoutType: parsed.data.workoutType,
      lessonNumber: parsed.data.lessonNumber,
      isMinorStudent: user.is_minor,
      studentAgeYears,
      reviewTechniqueCodes:
        parsed.data.workoutType === 'DYNAMIC_SPIRAL' && reviewTechniqueCodes?.length
          ? reviewTechniqueCodes
          : undefined,
      environment: {
        spaceTier: parsed.data.spaceTier,
        availableGear: parsed.data.availableGear,
        audioOnly: parsed.data.audioOnly,
      },
      dailyCheckIn: {
        sleepHours: parsed.data.sleepHours,
        activeInjuries: parsed.data.activeInjuries,
        readinessTier: parsed.data.readinessTier,
      },
      historyContext: {
        lastDaSamSingAtUtc: user.last_da_sam_sing_at,
        noSashLoopCursor: user.no_sash_loop_cursor ?? 0,
        spiralState,
      },
    };

    let generated: GeneratedWorkout;
    if (parsed.data.workoutType === 'LESSON') {
      const targetLessonNumber = parsed.data.lessonNumber ?? currentLessonNumber;
      if (user.role !== 'ADMIN_SHIFU' && targetLessonNumber > gateCapLesson) {
        return NextResponse.json(
          { error: 'Complete and pass your current Gate before unlocking this workout.' },
          { status: 403 }
        );
      }
      const lessonPlan = getLessonWorkout(targetLessonNumber);
      if (!lessonPlan) {
        return NextResponse.json(
          { error: `Workout #${targetLessonNumber} not found` },
          { status: 404 }
        );
      }
      workoutReq.lessonNumber = targetLessonNumber;
      generated = buildLessonWorkout(workoutReq, lessonPlan, catalog, nowUtc);
      if (generated.briefing) {
        generated.briefing.isUpNextLesson = targetLessonNumber === currentLessonNumber;
      }
    } else {
      generated = buildWorkout(workoutReq, catalog, nowUtc);
    }

    const { data: sessionRow, error: insertErr } = await admin
      .from('workout_sessions')
      .insert({
        user_id: user.id,
        duration_minutes: generated.effectiveDurationMinutes,
        track_mode: effectiveTrackMode,
        chosen_mode: parsed.data.chosenMode,
        fallback_mode: generated.fallbackMode,
        sleep_hours_input: parsed.data.sleepHours,
        active_injury_flags: parsed.data.activeInjuries,
        generated_blocks_json: {
          ...generated,
          requestContext: {
            spaceTier: parsed.data.spaceTier,
            availableGear: parsed.data.availableGear,
            audioOnly: parsed.data.audioOnly,
            readinessTier: parsed.data.readinessTier,
            unlockedTracks,
            isMinorStudent: user.is_minor,
            studentAgeYears,
            reviewTechniqueCodes: workoutReq.reviewTechniqueCodes,
            workoutType: parsed.data.workoutType,
            lessonNumber: generated.briefing?.lessonNumber,
          },
        },
        total_isometric_seconds: generated.totalIsometricSeconds,
        total_da_sam_sing_cycles: generated.totalDaSamSingCycles,
        credit_status: 'IN_PROGRESS',
      })
      .select('id')
      .single();

    if (insertErr || !sessionRow) {
      return NextResponse.json(
        { error: insertErr?.message ?? 'Failed to save workout session' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      sessionId: sessionRow.id,
      workout: generated,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
