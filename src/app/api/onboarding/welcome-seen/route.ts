import { NextResponse } from 'next/server';
import { auditLog, getAuthenticatedProfile } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export async function POST() {
  try {
    const { user, authId } = await getAuthenticatedProfile();
    if (!authId || !user) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    if (user.account_status !== 'ACTIVE' && user.account_status !== 'PAUSED') {
      return NextResponse.json({ error: 'Onboarding waivers required' }, { status: 403 });
    }

    const admin = getSupabaseAdmin();
    const seenAt = new Date().toISOString();

    const { error } = await admin
      .from('users')
      .update({
        has_seen_welcome_video: true,
        welcome_video_seen_at: seenAt,
      })
      .eq('id', user.id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    await auditLog({
      actorId: user.id,
      action: 'WELCOME_VIDEO_COMPLETED',
      targetTable: 'users',
      targetId: user.id,
      metadata: { account_status: user.account_status, scope: 'PRIVATE_1_TO_1' },
    });

    return NextResponse.json({ ok: true, welcome_video_seen_at: seenAt });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
