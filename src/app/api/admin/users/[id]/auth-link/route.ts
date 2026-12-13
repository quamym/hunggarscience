import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  buildFirstPartyAuthCallbackUrl,
  normalizeEmail,
  resolveCallbackOtpType,
} from '@/lib/authFlowCore';
import { sendMagicLinkEmail, sendPasswordResetEmail } from '@/lib/email';
import { normalizeAppUrl } from '@/lib/emailTemplates';
import { auditLog, requireShifu } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

const adminAuthLinkSchema = z.object({
  mode: z.enum(['magiclink', 'recovery']),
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
    const parsed = adminAuthLinkSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid auth link payload' }, { status: 400 });
    }

    const admin = getSupabaseAdmin();
    const { data: targetUser } = await admin
      .from('users')
      .select('id, email, display_name, account_status')
      .eq('id', studentId)
      .maybeSingle();

    if (!targetUser) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (targetUser.account_status === 'SUSPENDED') {
      return NextResponse.json(
        { error: 'Cannot send auth links to a suspended account' },
        { status: 403 }
      );
    }

    const normalizedEmail = normalizeEmail(targetUser.email);
    const mode = parsed.data.mode;

    const linkResult =
      mode === 'recovery'
        ? await admin.auth.admin.generateLink({
            type: 'recovery',
            email: normalizedEmail,
          })
        : await admin.auth.admin.generateLink({
            type: 'magiclink',
            email: normalizedEmail,
          });

    if (linkResult.error || !linkResult.data?.properties?.hashed_token) {
      return NextResponse.json(
        { error: linkResult.error?.message ?? 'Failed to generate sign-in link' },
        { status: 500 }
      );
    }

    const otpType = resolveCallbackOtpType(linkResult.data.properties.verification_type, mode);
    const appUrl = normalizeAppUrl(process.env.NEXT_PUBLIC_APP_URL);
    const actionUrl = buildFirstPartyAuthCallbackUrl(appUrl, {
      tokenHash: linkResult.data.properties.hashed_token,
      type: otpType,
      next: mode === 'recovery' ? '/auth/update-password' : '/app/today',
    });

    if (mode === 'recovery') {
      await sendPasswordResetEmail({
        to: normalizedEmail,
        displayName: targetUser.display_name,
        actionUrl,
      });
    } else {
      await sendMagicLinkEmail({
        to: normalizedEmail,
        displayName: targetUser.display_name,
        actionUrl,
      });
    }

    await auditLog({
      actorId: shifu.id,
      action: mode === 'recovery' ? 'SHIFU_SENT_RECOVERY_LINK' : 'SHIFU_SENT_MAGIC_LINK',
      targetTable: 'users',
      targetId: targetUser.id,
      metadata: {
        email: normalizedEmail,
        source: 'shifu_admin',
      },
    });

    return NextResponse.json({
      ok: true,
      email: normalizedEmail,
      mode,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
