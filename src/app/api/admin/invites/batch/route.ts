import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { auditLog, requireShifu, sha256Hex } from '@/lib/guards';
import { sendInviteEmail, sendWelcomeVideoLinkEmail } from '@/lib/email';
import { normalizeAppUrl } from '@/lib/emailTemplates';
import {
  dedupeNormalizedEmails,
  isPendingInviteRow,
  normalizeEmail,
  type BatchDispatchResultItem,
} from '@/lib/inviteBatchCore';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

const batchDispatchSchema = z.object({
  inviteEmails: z.array(z.string().trim().email()).default([]),
  activeStudentEmails: z.array(z.string().trim().email()).default([]),
});

interface BatchUserRow {
  id: string;
  email: string;
  display_name: string;
  role: 'ADMIN_SHIFU' | 'STUDENT';
  account_status: string;
}

interface BatchInviteRow {
  id: string;
  email: string;
  display_name: string | null;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

export async function POST(req: NextRequest) {
  try {
    const guard = await requireShifu();
    if (!guard.ok) return guard.response;
    const { user: shifu } = guard;

    const body = await req.json();
    const parsed = batchDispatchSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid batch dispatch payload', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const inviteEmails = dedupeNormalizedEmails(parsed.data.inviteEmails);
    const activeStudentEmails = dedupeNormalizedEmails(parsed.data.activeStudentEmails);

    if (inviteEmails.length === 0 && activeStudentEmails.length === 0) {
      return NextResponse.json({ ok: true, results: [] satisfies BatchDispatchResultItem[] });
    }

    const admin = getSupabaseAdmin();
    const [{ data: usersData, error: usersErr }, { data: invitesData, error: invitesErr }] =
      await Promise.all([
        admin
          .from('users')
          .select('id, email, display_name, role, account_status'),
        admin
          .from('invites')
          .select('id, email, display_name, expires_at, accepted_at, revoked_at, created_at')
          .order('created_at', { ascending: false }),
      ]);

    if (usersErr) {
      return NextResponse.json({ error: usersErr.message }, { status: 500 });
    }
    if (invitesErr) {
      return NextResponse.json({ error: invitesErr.message }, { status: 500 });
    }

    const userByEmail = new Map<string, BatchUserRow>();
    for (const u of (usersData ?? []) as BatchUserRow[]) {
      userByEmail.set(normalizeEmail(u.email), u);
    }

    const pendingInvitesByEmail = new Map<string, BatchInviteRow[]>();
    const nowMs = Date.now();
    for (const inv of (invitesData ?? []) as BatchInviteRow[]) {
      if (!isPendingInviteRow(inv, nowMs)) continue;
      const cleanEmail = normalizeEmail(inv.email);
      const list = pendingInvitesByEmail.get(cleanEmail) ?? [];
      list.push(inv);
      pendingInvitesByEmail.set(cleanEmail, list);
    }

    const appUrl = normalizeAppUrl(process.env.NEXT_PUBLIC_APP_URL);
    const results: BatchDispatchResultItem[] = [];

    for (const email of inviteEmails) {
      const existingUser = userByEmail.get(email);
      if (
        existingUser &&
        (existingUser.account_status === 'ACTIVE' || existingUser.account_status === 'PAUSED')
      ) {
        results.push({
          email,
          kind: 'invite',
          status: 'SKIPPED_ALREADY_USER',
        });
        continue;
      }

      try {
        const pendingRows = pendingInvitesByEmail.get(email) ?? [];
        const latestDisplayName =
          pendingRows.find((row) => row.display_name && row.display_name.trim().length > 0)
            ?.display_name?.trim() ?? null;

        if (pendingRows.length > 0) {
          const pendingIds = pendingRows.map((row) => row.id);
          const { error: revokeErr } = await admin
            .from('invites')
            .update({ revoked_at: new Date().toISOString() })
            .in('id', pendingIds);
          if (revokeErr) {
            throw new Error(revokeErr.message);
          }
        }

        const rawToken = crypto.randomBytes(24).toString('hex');
        const tokenHash = sha256Hex(rawToken);
        const expiresAt = new Date(Date.now() + 14 * 86_400_000).toISOString();

        const { data: inviteRow, error: insertErr } = await admin
          .from('invites')
          .insert({
            email,
            display_name: latestDisplayName,
            token_hash: tokenHash,
            invited_by: shifu.id,
            expires_at: expiresAt,
          })
          .select('id')
          .single();

        if (insertErr || !inviteRow) {
          throw new Error(insertErr?.message ?? 'Failed to create invite');
        }

        const inviteUrl = `${appUrl}/invite/${rawToken}`;
        await sendInviteEmail({
          to: email,
          displayName: latestDisplayName,
          inviteUrl,
          expiresAtIso: expiresAt,
        });

        await auditLog({
          actorId: shifu.id,
          action: 'INVITE_CREATED',
          targetTable: 'invites',
          targetId: inviteRow.id,
          metadata: { email, emailed: true, source: 'admin_batch' },
        });

        results.push({
          email,
          kind: 'invite',
          status: 'SENT',
        });
      } catch (err) {
        results.push({
          email,
          kind: 'invite',
          status: 'FAILED',
          error: err instanceof Error ? err.message : 'Failed to send invite',
        });
      }
    }

    for (const email of activeStudentEmails) {
      const student = userByEmail.get(email);
      if (!student || student.role !== 'STUDENT') {
        results.push({
          email,
          kind: 'welcome',
          status: 'SKIPPED_NOT_STUDENT',
          error: 'Active student record not found',
        });
        continue;
      }

      try {
        await sendWelcomeVideoLinkEmail({
          to: email,
          displayName: student.display_name,
        });

        await auditLog({
          actorId: shifu.id,
          action: 'WELCOME_LINK_EMAILED',
          targetTable: 'users',
          targetId: student.id,
          metadata: { email },
        });

        results.push({
          email,
          kind: 'welcome',
          status: 'SENT',
        });
      } catch (err) {
        results.push({
          email,
          kind: 'welcome',
          status: 'FAILED',
          error: err instanceof Error ? err.message : 'Failed to send welcome video link',
        });
      }
    }

    return NextResponse.json({ ok: true, results });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
