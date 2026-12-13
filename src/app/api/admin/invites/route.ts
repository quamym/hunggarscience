import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auditLog, requireShifu, sha256Hex } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { sendInviteEmail } from '@/lib/email';

const createInviteSchema = z.object({
  email: z.string().trim().email(),
  displayName: z.string().trim().min(1).max(120).optional(),
  sendEmail: z.boolean().default(true),
});

export async function GET() {
  const guard = await requireShifu();
  if (!guard.ok) return guard.response;

  const admin = getSupabaseAdmin();
  const { data: invites, error } = await admin
    .from('invites')
    .select('id, email, display_name, expires_at, accepted_at, revoked_at, created_at')
    .order('created_at', { ascending: false });

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ invites: invites ?? [] });
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireShifu();
    if (!guard.ok) return guard.response;
    const { user: shifu } = guard;

    const body = await req.json();
    const parsed = createInviteSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid invite payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();
    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(Date.now() + 14 * 86_400_000).toISOString();
    const normalizedEmail = parsed.data.email.toLowerCase();

    const { data: inviteRow, error: insertErr } = await admin
      .from('invites')
      .insert({
        email: normalizedEmail,
        display_name: parsed.data.displayName ?? null,
        token_hash: tokenHash,
        invited_by: shifu.id,
        expires_at: expiresAt,
      })
      .select('id')
      .single();

    if (insertErr || !inviteRow) {
      return NextResponse.json(
        { error: insertErr?.message ?? 'Failed to create invite' },
        { status: 500 }
      );
    }

    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://hunggarscience.com').replace(
      /\/$/,
      ''
    );
    const inviteUrl = `${appUrl}/invite/${rawToken}`;

    if (parsed.data.sendEmail) {
      await sendInviteEmail({
        to: normalizedEmail,
        displayName: parsed.data.displayName,
        inviteUrl,
        expiresAtIso: expiresAt,
      });
    }

    await auditLog({
      actorId: shifu.id,
      action: 'INVITE_CREATED',
      targetTable: 'invites',
      targetId: inviteRow.id,
      metadata: { email: normalizedEmail, emailed: parsed.data.sendEmail },
    });

    return NextResponse.json({
      ok: true,
      inviteId: inviteRow.id,
      inviteUrl,
      expiresAt,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
