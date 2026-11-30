import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { requireActiveStudent } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  ALLOWED_GATE_MIME_TYPES,
  createPresignedPutUrl,
  MAX_GATE_VIDEO_BYTES,
  MAX_GATE_VIDEO_SECONDS,
} from '@/lib/r2';

const presignSchema = z.object({
  durationSec: z.number().int().min(1).max(MAX_GATE_VIDEO_SECONDS),
  sizeBytes: z.number().int().min(1).max(MAX_GATE_VIDEO_BYTES),
  mimeType: z.enum(ALLOWED_GATE_MIME_TYPES),
  visibility: z.enum(['PRIVATE_1_TO_1', 'SHARED_COHORT']).default('PRIVATE_1_TO_1'),
});

const MIME_TO_EXT: Record<string, string> = {
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
  'video/webm': 'webm',
};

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
    const parsed = presignSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Video exceeds 3 min / 250 MB limit or unsupported format', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    if (
      parsed.data.visibility === 'SHARED_COHORT' &&
      user.is_minor &&
      !user.cohort_feed_allowed
    ) {
      return NextResponse.json(
        {
          error: 'Under-18 accounts require guardian opt-in before posting to Shared Cohort Feed.',
          code: 'MINOR_COHORT_LOCK',
        },
        { status: 403 }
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

    // Verify student enrollment in this track
    const { data: enrollment } = await admin
      .from('student_track_enrollments')
      .select('id, current_gate_number')
      .eq('user_id', user.id)
      .eq('track_id', gate.track_id)
      .maybeSingle();

    if (!enrollment) {
      return NextResponse.json({ error: 'Not enrolled in this sash track' }, { status: 403 });
    }

    // Enforce prior Gate PASS before submitting Gate n+1
    if (gate.gate_number > 1) {
      const { data: prevGate } = await admin
        .from('gates')
        .select('id')
        .eq('track_id', gate.track_id)
        .eq('gate_number', gate.gate_number - 1)
        .maybeSingle();

      if (prevGate) {
        const { data: prevPass } = await admin
          .from('gate_submissions')
          .select('id')
          .eq('user_id', user.id)
          .eq('gate_id', prevGate.id)
          .eq('status', 'PASS')
          .maybeSingle();

        if (!prevPass) {
          return NextResponse.json(
            { error: `Gate ${gate.gate_number - 1} must be marked PASS before submitting Gate ${gate.gate_number}.` },
            { status: 403 }
          );
        }
      }
    }

    const ext = MIME_TO_EXT[parsed.data.mimeType] || 'mp4';
    const storageKey = `gates/${user.id}/${gate.id}/${crypto.randomUUID()}.${ext}`;

    const presignedPutUrl = await createPresignedPutUrl({
      key: storageKey,
      contentType: parsed.data.mimeType,
      contentLength: parsed.data.sizeBytes,
      expiresInSeconds: 300,
    });

    return NextResponse.json({
      presignedPutUrl,
      storageKey,
      expiresInSeconds: 300,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
