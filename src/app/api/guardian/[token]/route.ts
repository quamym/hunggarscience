import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import { auditLog, hashClientIp, sha256Hex } from '@/lib/guards';
import {
  buildGuardianConsentPublicPayload,
  buildGuardianConsentUserUpdate,
  evaluateGuardianTokenAccess,
  type GuardianTargetUserRecord,
} from '@/lib/studentAccessCore';
import { ALL_WAIVERS_MASK, CURRENT_WAIVER_VERSION } from '@/lib/waivers';

const GUARDIAN_RESPONSE_HEADERS = {
  'Cache-Control': 'no-store, max-age=0',
  Pragma: 'no-cache',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
} as const;

function guardianJson(body: unknown, init?: ResponseInit): NextResponse {
  return NextResponse.json(body, {
    ...init,
    headers: {
      ...GUARDIAN_RESPONSE_HEADERS,
      ...(init?.headers ?? {}),
    },
  });
}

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
      guardian_name,
      guardian_email,
      token_expires_at,
      allow_cohort_feed,
      allow_challenge_mode,
      signed_at,
      shifu_override_verified,
      users!guardian_consents_minor_user_id_fkey (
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
    return guardianJson({ error: 'Invalid guardian portal token' }, { status: 404 });
  }

  const getAccess = evaluateGuardianTokenAccess(consent, 'GET');
  if (!getAccess.ok) {
    return guardianJson(
      { error: getAccess.error, code: getAccess.code },
      { status: getAccess.status }
    );
  }

  return guardianJson({
    consent: buildGuardianConsentPublicPayload(consent),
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
      return guardianJson(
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
      return guardianJson({ error: 'Invalid guardian portal token' }, { status: 404 });
    }

    const postAccess = evaluateGuardianTokenAccess(consent, 'POST');
    if (!postAccess.ok) {
      return guardianJson(
        { error: postAccess.error, code: postAccess.code },
        { status: postAccess.status }
      );
    }

    const { data: minorUser, error: minorFetchErr } = await admin
      .from('users')
      .select(
        'id, account_status, is_minor, blue_sash_locked, default_upload_visibility, cohort_feed_allowed, challenge_mode_allowed'
      )
      .eq('id', consent.minor_user_id)
      .maybeSingle<GuardianTargetUserRecord & { id: string }>();

    if (minorFetchErr) {
      return guardianJson({ error: minorFetchErr.message }, { status: 500 });
    }
    if (!minorUser) {
      return guardianJson({ error: 'Student account not found' }, { status: 404 });
    }
    if (minorUser.account_status === 'SUSPENDED') {
      return guardianJson(
        { error: 'Student account is suspended', code: 'SUSPENDED' },
        { status: 403 }
      );
    }

    const nowIso = new Date().toISOString();
    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '0.0.0.0';
    const userAgent = req.headers.get('user-agent') || 'unknown';

    const { data: claimedConsent, error: consentUpdateErr } = await admin
      .from('guardian_consents')
      .update({
        allow_cohort_feed: parsed.data.allow_cohort_feed,
        allow_challenge_mode: parsed.data.allow_challenge_mode,
        waiver_bundle_version: CURRENT_WAIVER_VERSION,
        typed_legal_name: parsed.data.typed_legal_name,
        signed_at: nowIso,
      })
      .eq('id', consent.id)
      .is('signed_at', null)
      .eq('shifu_override_verified', false)
      .select('id')
      .maybeSingle();

    if (consentUpdateErr) {
      return guardianJson({ error: consentUpdateErr.message }, { status: 500 });
    }
    if (!claimedConsent) {
      return guardianJson(
        {
          error: 'Guardian consent has already been verified for this portal link.',
          code: 'CONSENT_ALREADY_RECORDED',
        },
        { status: 409 }
      );
    }

    const { error: waiverErr } = await admin.from('waiver_acceptances').insert({
      user_id: consent.minor_user_id,
      signer_role: 'GUARDIAN',
      guardian_consent_id: consent.id,
      waiver_bundle_version: CURRENT_WAIVER_VERSION,
      accepted_checkbox_mask: parsed.data.accepted_checkbox_mask,
      typed_legal_name: parsed.data.typed_legal_name,
      ip_hash: hashClientIp(clientIp),
      user_agent: userAgent,
    });
    if (waiverErr) {
      return guardianJson({ error: waiverErr.message }, { status: 500 });
    }

    const userUpdatePayload = buildGuardianConsentUserUpdate(minorUser, {
      allowCohortFeed: parsed.data.allow_cohort_feed,
      allowChallengeMode: parsed.data.allow_challenge_mode,
    });

    const { error: userUpdateErr } = await admin
      .from('users')
      .update(userUpdatePayload)
      .eq('id', consent.minor_user_id);
    if (userUpdateErr) {
      return guardianJson({ error: userUpdateErr.message }, { status: 500 });
    }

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

    return guardianJson({
      ok: true,
      signedAt: nowIso,
      allowCohortFeed: parsed.data.allow_cohort_feed,
      allowChallengeMode: parsed.data.allow_challenge_mode,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return guardianJson({ error: message }, { status: 500 });
  }
}
