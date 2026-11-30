import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { auditLog, sha256Hex } from '@/lib/guards';

const acceptInviteSchema = z.object({
  token: z.string().min(16),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = acceptInviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid invite token payload' }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();

    if (!authUser || !authUser.email) {
      return NextResponse.json({ error: 'Sign in required before accepting invite' }, { status: 401 });
    }

    const admin = getSupabaseAdmin();
    const tokenHash = sha256Hex(parsed.data.token);
    const { data: invite } = await admin
      .from('invites')
      .select('*')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (!invite || invite.revoked_at) {
      return NextResponse.json({ error: 'Invite is invalid or revoked' }, { status: 403 });
    }

    if (new Date(invite.expires_at).getTime() < Date.now()) {
      return NextResponse.json({ error: 'Invite has expired' }, { status: 403 });
    }

    if (invite.accepted_at && invite.email.toLowerCase() !== authUser.email.toLowerCase()) {
      return NextResponse.json({ error: 'Invite already claimed' }, { status: 403 });
    }

    if (invite.email.toLowerCase() !== authUser.email.toLowerCase()) {
      return NextResponse.json(
        {
          error: `Signed-in email (${authUser.email}) does not match invited email (${invite.email}).`,
        },
        { status: 403 }
      );
    }

    const displayName =
      invite.display_name ||
      (typeof authUser.user_metadata?.full_name === 'string'
        ? authUser.user_metadata.full_name
        : authUser.email.split('@')[0]);

    const { data: existingUser } = await admin
      .from('users')
      .select('id, account_status')
      .eq('id', authUser.id)
      .maybeSingle();

    if (!existingUser) {
      const { error: insertErr } = await admin.from('users').insert({
        id: authUser.id,
        email: authUser.email.toLowerCase(),
        display_name: displayName,
        role: 'STUDENT',
        account_status: 'ONBOARDING_PENDING',
        is_minor: true,
        blue_sash_locked: true,
      });

      if (insertErr) {
        return NextResponse.json({ error: insertErr.message }, { status: 500 });
      }
    } else if (existingUser.account_status === 'INVITED') {
      await admin
        .from('users')
        .update({ account_status: 'ONBOARDING_PENDING' })
        .eq('id', authUser.id);
    }

    if (!invite.accepted_at) {
      await admin
        .from('invites')
        .update({ accepted_at: new Date().toISOString() })
        .eq('id', invite.id);

      await auditLog({
        actorId: authUser.id,
        action: 'INVITE_ACCEPTED',
        targetTable: 'invites',
        targetId: invite.id,
        metadata: { email: authUser.email.toLowerCase() },
      });
    }

    return NextResponse.json({ ok: true, nextStep: '/onboarding/waivers' });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
