import { NextResponse } from 'next/server';
import { auditLog, requireActiveStudent } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { validateStudentAge18Confirmation } from '@/lib/compliance/age18';

/**
 * Step 1 of Age-18 Dual Confirmation:
 * Allows an authenticated minor student who has reached age 18 to confirm
 * their transition to adult protections. Shifu must still confirm step 2 via
 * `/api/admin/users/[id]/guardian-verify` before `is_minor` is lifted.
 */
export async function POST() {
  try {
    const guard = await requireActiveStudent();
    if (!guard.ok) return guard.response;
    const { user } = guard;

    const admin = getSupabaseAdmin();
    const { data: student, error: fetchErr } = await admin
      .from('users')
      .select(
        'id, date_of_birth, is_minor, age_18_student_confirmed_at, age_18_shifu_confirmed_at'
      )
      .eq('id', user.id)
      .maybeSingle();

    if (fetchErr) {
      return NextResponse.json({ error: fetchErr.message }, { status: 500 });
    }
    if (!student) {
      return NextResponse.json({ error: 'Student account not found' }, { status: 404 });
    }

    const now = new Date();
    const validation = validateStudentAge18Confirmation(
      {
        date_of_birth: student.date_of_birth,
        is_minor: student.is_minor,
        age_18_student_confirmed_at: student.age_18_student_confirmed_at,
      },
      now
    );

    if (!validation.ok) {
      return NextResponse.json(
        { error: validation.error, code: validation.code },
        { status: validation.status }
      );
    }

    if (!validation.alreadyConfirmed) {
      const { error: updateErr } = await admin
        .from('users')
        .update({ age_18_student_confirmed_at: validation.effectiveConfirmedAt })
        .eq('id', user.id)
        .is('age_18_student_confirmed_at', null);

      if (updateErr) {
        return NextResponse.json({ error: updateErr.message }, { status: 500 });
      }

      await auditLog({
        actorId: user.id,
        action: 'AGE_18_STUDENT_CONFIRMED',
        targetTable: 'users',
        targetId: user.id,
        metadata: {
          confirmed_at: validation.effectiveConfirmedAt,
          verified_age: validation.age,
        },
      });
    }

    return NextResponse.json({
      ok: true,
      alreadyConfirmed: validation.alreadyConfirmed,
      age18StudentConfirmedAt: validation.effectiveConfirmedAt,
      awaitingShifuConfirmation: !student.age_18_shifu_confirmed_at,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
