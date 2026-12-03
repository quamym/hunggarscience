import { NextRequest, NextResponse } from 'next/server';
import {
  askTabletopAnswerSchema,
  askTabletopCreateSchema,
} from '@/lib/askTabletop';
import { sendAskTabletopEmail } from '@/lib/email';
import {
  auditLog,
  getAuthenticatedProfile,
  requireActiveStudent,
  requireShifu,
} from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

async function resolveStudentSashLabel(userId: string): Promise<string> {
  const admin = getSupabaseAdmin();
  const { data: enrollments } = await admin
    .from('student_track_enrollments')
    .select('track_role, sash_tracks!inner(title)')
    .eq('user_id', userId);

  const primary =
    (enrollments ?? []).find((row) => row.track_role === 'PRIMARY_ADVANCE') ??
    enrollments?.[0];

  const title = (primary as unknown as { sash_tracks?: { title?: string } })?.sash_tracks
    ?.title;
  return title || 'No Sash';
}

export async function GET() {
  try {
    const { user, authId } = await getAuthenticatedProfile();
    if (!authId || !user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const admin = getSupabaseAdmin();

    if (user.role === 'ADMIN_SHIFU') {
      const { data, error } = await admin
        .from('student_questions')
        .select('*, users!student_questions_user_id_fkey(display_name, email)')
        .order('created_at', { ascending: false });

      if (error) {
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      const questions = (data ?? []).map((row) => {
        const studentInfo = (
          row as unknown as { users?: { display_name?: string; email?: string } | null }
        ).users;
        const { users: _users, ...rest } = row as Record<string, unknown>;
        return {
          ...rest,
          student_name: studentInfo?.display_name ?? undefined,
          student_email: studentInfo?.email ?? undefined,
        };
      });

      return NextResponse.json({ questions });
    }

    const { data, error } = await admin
      .from('student_questions')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    return NextResponse.json({ questions: data ?? [] });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireActiveStudent();
    if (!guard.ok) return guard.response;
    const { user } = guard;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = askTabletopCreateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();
    const sashLabel = await resolveStudentSashLabel(user.id);

    const { data: created, error: insertErr } = await admin
      .from('student_questions')
      .insert({
        user_id: user.id,
        topic: parsed.data.topic,
        question_text: parsed.data.questionText,
        sash_label: sashLabel,
        is_minor: user.is_minor,
        status: 'OPEN',
        email_dispatched: false,
      })
      .select('*')
      .single();

    if (insertErr || !created) {
      return NextResponse.json(
        { error: insertErr?.message ?? 'Failed to save question' },
        { status: 500 }
      );
    }

    let emailDispatched = false;
    if (process.env.RESEND_API_KEY) {
      try {
        await sendAskTabletopEmail({
          questionId: created.id,
          topic: parsed.data.topic,
          questionText: parsed.data.questionText,
          studentName: user.display_name,
          studentEmail: user.email,
          sashLabel,
          isMinor: user.is_minor,
          createdAtIso: created.created_at,
        });
        emailDispatched = true;
        await admin
          .from('student_questions')
          .update({ email_dispatched: true })
          .eq('id', created.id);
      } catch (emailErr) {
        console.error('[ask-tabletop] email dispatch failed:', emailErr);
        emailDispatched = false;
      }
    }

    await auditLog({
      actorId: user.id,
      action: 'ASK_TABLETOP_SUBMITTED',
      targetTable: 'student_questions',
      targetId: created.id,
      metadata: {
        topic: parsed.data.topic,
        sash_label: sashLabel,
        is_minor: user.is_minor,
        email_dispatched: emailDispatched,
      },
    });

    return NextResponse.json(
      {
        ok: true,
        question: { ...created, email_dispatched: emailDispatched },
        emailDispatched,
      },
      { status: 201 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const guard = await requireShifu();
    if (!guard.ok) return guard.response;
    const { user: shifu } = guard;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON request body' }, { status: 400 });
    }

    const parsed = askTabletopAnswerSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();
    const nowIso = new Date().toISOString();

    const { data: updated, error: updateErr } = await admin
      .from('student_questions')
      .update({
        shifu_answer: parsed.data.shifuAnswer,
        status: 'ANSWERED',
        answered_by: shifu.id,
        answered_at: nowIso,
      })
      .eq('id', parsed.data.questionId)
      .select('*')
      .maybeSingle();

    if (updateErr) {
      return NextResponse.json({ error: updateErr.message }, { status: 500 });
    }

    if (!updated) {
      return NextResponse.json({ error: 'Question not found' }, { status: 404 });
    }

    await auditLog({
      actorId: shifu.id,
      action: 'ASK_TABLETOP_ANSWERED',
      targetTable: 'student_questions',
      targetId: updated.id,
      metadata: {
        student_id: updated.user_id,
        topic: updated.topic,
      },
    });

    return NextResponse.json({ ok: true, question: updated });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
