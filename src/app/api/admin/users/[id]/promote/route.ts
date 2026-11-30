import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auditLog, requireShifu } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

const promoteSchema = z.object({
  trackSlug: z.enum(['no-sash', 'white-sash', 'blue-sash', 'red-sash', 'black-sash']),
  convertExistingToSpiralLoop: z.boolean().default(true),
});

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
    const parsed = promoteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid promotion payload' }, { status: 400 });
    }

    const admin = getSupabaseAdmin();
    const { data: student } = await admin
      .from('users')
      .select('id, display_name, is_minor, blue_sash_locked')
      .eq('id', studentId)
      .maybeSingle();

    if (!student) {
      return NextResponse.json({ error: 'Student not found' }, { status: 404 });
    }

    const { data: targetTrack } = await admin
      .from('sash_tracks')
      .select('*')
      .eq('slug', parsed.data.trackSlug)
      .maybeSingle();

    if (!targetTrack) {
      return NextResponse.json({ error: 'Sash track not found' }, { status: 404 });
    }

    // Hard server-side <18 Blue Sash lock (BR-2.1)
    if (
      (targetTrack.requires_adult_age ||
        ['blue-sash', 'red-sash', 'black-sash'].includes(targetTrack.slug)) &&
      (student.is_minor || student.blue_sash_locked)
    ) {
      return NextResponse.json(
        {
          error: 'Blue Sash and higher tracks remain hard-locked until age 18 and dual confirmation.',
          code: 'MINOR_BLUE_SASH_LOCK',
        },
        { status: 403 }
      );
    }

    if (parsed.data.convertExistingToSpiralLoop) {
      await admin
        .from('student_track_enrollments')
        .update({ track_role: 'SPIRAL_LOOP' })
        .eq('user_id', student.id)
        .neq('track_id', targetTrack.id);
    }

    await admin.from('student_track_enrollments').upsert(
      {
        user_id: student.id,
        track_id: targetTrack.id,
        track_role: 'PRIMARY_ADVANCE',
        current_gate_number: 1,
        current_lesson_number: 1,
        loop_count: 1,
        status: 'ACTIVE',
        assigned_by: shifu.id,
      },
      { onConflict: 'user_id,track_id' }
    );

    await auditLog({
      actorId: shifu.id,
      action: 'TRACK_PROMOTION_ASSIGNED',
      targetTable: 'student_track_enrollments',
      targetId: student.id,
      metadata: { track_slug: targetTrack.slug },
    });

    return NextResponse.json({
      ok: true,
      studentId: student.id,
      assignedTrack: targetTrack.slug,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
