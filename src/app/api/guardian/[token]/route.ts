import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { auditLog, hashClientIp, sha256Hex } from '@/lib/guards';
import { ALL_WAIVERS_MASK, CURRENT_WAIVER_VERSION } from '@/lib/waivers';

const guardianSignSchema = z.object({
  typed_legal_name: z.string().trim().min(2).max(120),
  accepted_checkbox_mask: z.number().int().refine((m) => m === ALL_WAIVERS_MASK, {
    message: 'All 5 legal & safety acknowledgments are required.',
  }),
  allow_cohort_feed: z.boolean().default(false),
  allow_challenge_mode: z.boolean().default(false),
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const admin = getSupabaseAdmin();
  const tokenHash = sha256Hex(token);

  const { data: consent } = await admin
    .from('guardian_consents')
    .select(
      `
      id,
      guardian_name,
      guardian_email,
      token_expires_at,
      allow_cohort_feed,
      allow_challenge_mode,
      signed_at,
      shifu_override_verified,
      users!guardian_consents_minor_user_id_fkey (
        id,
        display_name,
        weekly_streak_count,
        weekly_target_sessions,
        account_status
      )
    `
    )
    .eq('portal_token_hash', tokenHash)
    .maybeSingle();

  if (!consent) {
    return NextResponse.json({ error: 'Invalid guardian portal token' }, { status: 404 });
  }

  if (!consent.signed_at && new Date(consent.token_expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: 'Guardian token expired' }, { status: 403 });
  }

  return NextResponse.json({
    consent: {
      id: consent.id,
      guardian_name: consent.guardian_name,
      guardian_email: consent.guardian_email,
      allow_cohort_feed: consent.allow_cohort_feed,
      allow_challenge_mode: consent.allow_challenge_mode,
      signed_at: consent.signed_at,
      shifu_override_verified: consent.shifu_override_verified,
      minor: consent.users,
    },
  });
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ token: string }> }
) {
  try {
    const { token } = await context.params;
    const body = await req.json();
    const parsed = guardianSignSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const admin = getSupabaseAdmin();
    const tokenHash = sha256Hex(token);

    const { data: consent } = await admin
      .from('guardian_consents')
      .select('*')
      .eq('portal_token_hash', tokenHash)
      .maybeSingle();

    if (!consent) {
      return NextResponse.json({ error: 'Invalid guardian portal token' }, { status: 404 });
    }

    if (new Date(consent.token_expires_at).getTime() < Date.now() && !consent.signed_at) {
      return NextResponse.json({ error: 'Guardian portal link expired' }, { status: 403 });
    }

    const nowIso = new Date().toISOString();
    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '0.0.0.0';
    const userAgent = req.headers.get('user-agent') || 'unknown';

    await admin
      .from('guardian_consents')
      .update({
        allow_cohort_feed: parsed.data.allow_cohort_feed,
        allow_challenge_mode: parsed.data.allow_challenge_mode,
        waiver_bundle_version: CURRENT_WAIVER_VERSION,
        typed_legal_name: parsed.data.typed_legal_name,
        signed_at: nowIso,
      })
      .eq('id', consent.id);

    await admin.from('waiver_acceptances').insert({
      user_id: consent.minor_user_id,
      signer_role: 'GUARDIAN',
      guardian_consent_id: consent.id,
      waiver_bundle_version: CURRENT_WAIVER_VERSION,
      accepted_checkbox_mask: parsed.data.accepted_checkbox_mask,
      typed_legal_name: parsed.data.typed_legal_name,
      ip_hash: hashClientIp(clientIp),
      user_agent: userAgent,
    });

    await admin
      .from('users')
      .update({
        account_status: 'ACTIVE',
        cohort_feed_allowed: parsed.data.allow_cohort_feed,
        challenge_mode_allowed: parsed.data.allow_challenge_mode,
        default_upload_visibility: 'PRIVATE_1_TO_1',
        blue_sash_locked: true,
      })
      .eq('id', consent.minor_user_id);

    await auditLog({
      actorId: consent.minor_user_id,
      action: 'GUARDIAN_CONSENT_SIGNED',
      targetTable: 'guardian_consents',
      targetId: consent.id,
      metadata: {
        allow_cohort_feed: parsed.data.allow_cohort_feed,
        allow_challenge_mode: parsed.data.allow_challenge_mode,
        guardian_email: consent.guardian_email,
      },
    });

    return NextResponse.json({
      ok: true,
      signedAt: nowIso,
      allowCohortFeed: parsed.data.allow_cohort_feed,
      allowChallengeMode: parsed.data.allow_challenge_mode,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
