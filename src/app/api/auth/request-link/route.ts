import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  AUTH_LINK_AUDIT_ACTIONS,
  AUTH_LINK_WINDOW_MS,
  buildFirstPartyAuthCallbackUrl,
  evaluateAuthLinkRateLimit,
  normalizeEmail,
  resolveCallbackOtpType,
  sanitizeNextPath,
  type AuthLinkAuditEvent,
} from '@/lib/authFlowCore';
import { sendMagicLinkEmail, sendPasswordResetEmail } from '@/lib/email';
import { normalizeAppUrl } from '@/lib/emailTemplates';
import { auditLog, hashClientIp, sha256Hex } from '@/lib/guards';
import { isPendingInviteRow, type PendingInviteCandidate } from '@/lib/inviteBatchCore';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

const requestLinkSchema = z.object({
  email: z.string().trim().email(),
  mode: z.enum(['magiclink', 'recovery']),
  next: z.string().optional(),
});

function buildGenericSuccessMessage(mode: 'magiclink' | 'recovery'): string {
  return mode === 'recovery'
    ? 'If this email is in the QMMA cohort, check your inbox for your password setup / reset link (valid for 1 hour).'
    : 'If this email is in the QMMA cohort, check your inbox for your 1-click sign-in link (valid for 1 hour).';
}

export async function POST(req: NextRequest) {
  try {
    let rawBody: unknown;
    try {
      rawBody = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid request payload.' }, { status: 400 });
    }

    const parsed = requestLinkSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Please enter a valid personal email address.' },
        { status: 400 }
      );
    }

    const normalizedEmail = normalizeEmail(parsed.data.email);
    const mode = parsed.data.mode;
    const genericMessage = buildGenericSuccessMessage(mode);
    const safeNext =
      mode === 'recovery'
        ? '/auth/update-password'
        : sanitizeNextPath(parsed.data.next, '/app/today');

    const admin = getSupabaseAdmin();
    const clientIp =
      req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      req.headers.get('x-real-ip')?.trim() ||
      'unknown';
    const ipHash = hashClientIp(clientIp);
    const emailHash = sha256Hex(normalizedEmail);

    const windowStartIso = new Date(Date.now() - AUTH_LINK_WINDOW_MS).toISOString();
    const { data: recentEvents, error: rateQueryError } = await admin
      .from('audit_logs')
      .select('action, created_at, metadata')
      .in('action', [...AUTH_LINK_AUDIT_ACTIONS])
      .gte('created_at', windowStartIso)
      .order('created_at', { ascending: false })
      .limit(250);

    if (rateQueryError) {
      console.error('[auth/request-link] rate-limit audit query failed:', rateQueryError.message);
    }

    const rateLimit = evaluateAuthLinkRateLimit({
      events: (recentEvents ?? []) as AuthLinkAuditEvent[],
      ipHash,
      emailHash,
    });

    if (!rateLimit.allowed) {
      if (rateLimit.kind === 'ip_burst') {
        return NextResponse.json(
          {
            error:
              'Too many sign-in link requests from this network. Please wait a few minutes and try again.',
          },
          {
            status: 429,
            headers: {
              'Retry-After': String(rateLimit.retryAfterSeconds),
            },
          }
        );
      }
      return NextResponse.json({ ok: true, message: genericMessage });
    }

    await auditLog({
      actorId: null,
      action: 'AUTH_LINK_ATTEMPT',
      targetTable: 'auth_links',
      targetId: null,
      metadata: {
        ip_hash: ipHash,
        email_hash: emailHash,
        mode,
      },
    });

    const { data: existingUser } = await admin
      .from('users')
      .select('id, email, display_name, account_status')
      .eq('email', normalizedEmail)
      .maybeSingle();

    let allowed = false;
    let displayName: string | null = null;
    let targetUserId: string | null = null;
    let pendingInviteId: string | null = null;

    if (existingUser) {
      if (existingUser.account_status === 'SUSPENDED') {
        return NextResponse.json({ ok: true, message: genericMessage });
      }
      allowed = true;
      displayName = existingUser.display_name ?? null;
      targetUserId = existingUser.id;
    } else if (mode === 'magiclink' && safeNext.startsWith('/invite/')) {
      const { data: inviteRows } = await admin
        .from('invites')
        .select('id, email, display_name, expires_at, accepted_at, revoked_at')
        .eq('email', normalizedEmail)
        .order('created_at', { ascending: false })
        .limit(10);

      const pendingInvite = ((inviteRows ?? []) as PendingInviteCandidate[]).find((inv) =>
        isPendingInviteRow(inv)
      );
      if (pendingInvite) {
        allowed = true;
        displayName = pendingInvite.display_name ?? null;
        pendingInviteId = pendingInvite.id;
      }
    }

    if (!allowed) {
      // Return generic 200 to prevent cohort email enumeration.
      return NextResponse.json({ ok: true, message: genericMessage });
    }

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
      console.error(
        '[auth/request-link] generateLink failed:',
        linkResult.error?.message ?? 'missing verification token'
      );
      return NextResponse.json({ ok: true, message: genericMessage });
    }

    const otpType = resolveCallbackOtpType(linkResult.data.properties.verification_type, mode);
    const appUrl = normalizeAppUrl(process.env.NEXT_PUBLIC_APP_URL);
    const actionUrl = buildFirstPartyAuthCallbackUrl(appUrl, {
      tokenHash: linkResult.data.properties.hashed_token,
      type: otpType,
      next: safeNext,
    });

    if (mode === 'recovery') {
      await sendPasswordResetEmail({
        to: normalizedEmail,
        displayName,
        actionUrl,
      });
    } else {
      await sendMagicLinkEmail({
        to: normalizedEmail,
        displayName,
        actionUrl,
      });
    }

    await auditLog({
      actorId: targetUserId,
      action: mode === 'recovery' ? 'AUTH_RECOVERY_LINK_SENT' : 'AUTH_MAGIC_LINK_SENT',
      targetTable: targetUserId ? 'users' : 'invites',
      targetId: targetUserId ?? pendingInviteId,
      metadata: {
        email: normalizedEmail,
        email_hash: emailHash,
        ip_hash: ipHash,
        source: 'self_service',
      },
    });

    return NextResponse.json({ ok: true, message: genericMessage });
  } catch (err) {
    console.error(
      '[auth/request-link] unexpected error:',
      err instanceof Error ? err.message : 'unknown'
    );
    return NextResponse.json(
      {
        error:
          'Unable to send the sign-in email right now. Please try again in a moment or use Continue with Personal Google.',
      },
      { status: 500 }
    );
  }
}
