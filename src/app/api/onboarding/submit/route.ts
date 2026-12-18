import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import {
  auditLog,
  calculateAgeFromDob,
  hashClientIp,
  sha256Hex,
} from '@/lib/guards';
import { validateOnboardingSubmitAccountStatus } from '@/lib/studentAccessCore';
import { ALL_WAIVERS_MASK, CURRENT_WAIVER_VERSION } from '@/lib/waivers';
import { sendGuardianConsentEmail } from '@/lib/email';

const onboardingSchema = z.object({
  date_of_birth: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  typed_legal_name: z.string().trim().min(2).max(120),
  accepted_checkbox_mask: z.number().int().refine((m) => m === ALL_WAIVERS_MASK, {
    message: 'All 5 mandatory legal, safety, and Wu De checkboxes must be accepted.',
  }),
  weekly_target_sessions: z.number().int().min(1).max(7),
  preferred_workout_mode: z.enum(['MODE_A', 'MODE_B']),
  timezone_iana: z.string().min(2).max(64).default('America/Chicago'),
  guardian_name: z.string().trim().min(2).max(120).optional(),
  guardian_email: z.string().email().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = onboardingSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Validation failed', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user: authUser },
    } = await supabase.auth.getUser();

    if (!authUser) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const admin = getSupabaseAdmin();
    const { data: profile } = await admin
      .from('users')
      .select('*')
      .eq('id', authUser.id)
      .maybeSingle();

    if (!profile) {
      return NextResponse.json({ error: 'Invite acceptance required first' }, { status: 403 });
    }

    const statusCheck = validateOnboardingSubmitAccountStatus(profile.account_status);
    if (!statusCheck.ok) {
      return NextResponse.json(
        { error: statusCheck.error, code: statusCheck.code },
        { status: statusCheck.status }
      );
    }

    // Prevent student self-tampering if DOB was already recorded
    const effectiveDob = profile.date_of_birth ?? parsed.data.date_of_birth;
    const age = calculateAgeFromDob(effectiveDob);
    if (age < 5 || age > 110) {
      return NextResponse.json({ error: 'Unrealistic date of birth' }, { status: 400 });
    }

    const isMinor = age < 18;
    if (isMinor) {
      if (!parsed.data.guardian_name || !parsed.data.guardian_email) {
        return NextResponse.json(
          { error: 'Guardian name and email are required for students under age 18.' },
          { status: 400 }
        );
      }
      if (parsed.data.guardian_email.toLowerCase() === profile.email.toLowerCase()) {
        return NextResponse.json(
          { error: 'Guardian email must be distinct from the minor student email.' },
          { status: 400 }
        );
      }
    }

    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || '0.0.0.0';
    const userAgent = req.headers.get('user-agent') || 'unknown';

    const { error: waiverInsertErr } = await admin.from('waiver_acceptances').insert({
      user_id: profile.id,
      signer_role: 'STUDENT',
      waiver_bundle_version: CURRENT_WAIVER_VERSION,
      accepted_checkbox_mask: parsed.data.accepted_checkbox_mask,
      typed_legal_name: parsed.data.typed_legal_name,
      ip_hash: hashClientIp(clientIp),
      user_agent: userAgent,
    });
    if (waiverInsertErr) {
      return NextResponse.json({ error: waiverInsertErr.message }, { status: 500 });
    }

    let nextStatus: 'ACTIVE' | 'GUARDIAN_PENDING' = 'ACTIVE';
    let guardianPortalSent = false;

    if (isMinor && parsed.data.guardian_name && parsed.data.guardian_email) {
      const { data: existingConsent, error: consentLookupErr } = await admin
        .from('guardian_consents')
        .select('id, signed_at, shifu_override_verified')
        .eq('minor_user_id', profile.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (consentLookupErr) {
        return NextResponse.json({ error: consentLookupErr.message }, { status: 500 });
      }

      const alreadyVerified = Boolean(
        existingConsent?.signed_at || existingConsent?.shifu_override_verified
      );

      if (!alreadyVerified) {
        nextStatus = 'GUARDIAN_PENDING';
        const rawToken = crypto.randomBytes(32).toString('hex');
        const tokenHash = sha256Hex(rawToken);
        const expiresAt = new Date(Date.now() + 14 * 86_400_000).toISOString();

        const guardianPayload = {
          guardian_name: parsed.data.guardian_name,
          guardian_email: parsed.data.guardian_email.toLowerCase(),
          portal_token_hash: tokenHash,
          token_expires_at: expiresAt,
        };

        const { error: consentWriteErr } = existingConsent
          ? await admin
              .from('guardian_consents')
              .update(guardianPayload)
              .eq('id', existingConsent.id)
              .is('signed_at', null)
              .eq('shifu_override_verified', false)
          : await admin.from('guardian_consents').insert({
              minor_user_id: profile.id,
              ...guardianPayload,
            });

        if (consentWriteErr) {
          return NextResponse.json({ error: consentWriteErr.message }, { status: 500 });
        }

        const appUrl = (process.env.NEXT_PUBLIC_APP_URL || 'https://hunggarscience.com').replace(
          /\/$/,
          ''
        );
        await sendGuardianConsentEmail({
          guardianEmail: parsed.data.guardian_email,
          guardianName: parsed.data.guardian_name,
          minorDisplayName: profile.display_name,
          portalUrl: `${appUrl}/guardian/${rawToken}`,
        });
        guardianPortalSent = true;
      }
    }

    const { error: userUpdateErr } = await admin
      .from('users')
      .update({
        date_of_birth: effectiveDob,
        is_minor: isMinor,
        blue_sash_locked: isMinor ? true : profile.blue_sash_locked,
        cohort_feed_allowed: isMinor ? profile.cohort_feed_allowed : true,
        challenge_mode_allowed: isMinor ? profile.challenge_mode_allowed : true,
        default_upload_visibility: isMinor ? 'PRIVATE_1_TO_1' : profile.default_upload_visibility,
        signed_waiver_version: CURRENT_WAIVER_VERSION,
        weekly_target_sessions: parsed.data.weekly_target_sessions,
        preferred_workout_mode: parsed.data.preferred_workout_mode,
        timezone_iana: parsed.data.timezone_iana,
        account_status: nextStatus,
      })
      .eq('id', profile.id);

    if (userUpdateErr) {
      return NextResponse.json({ error: userUpdateErr.message }, { status: 500 });
    }

    // Ensure Day-1 enrollment in Vol 1: No Sash
    const { data: noSashTrack } = await admin
      .from('sash_tracks')
      .select('id')
      .eq('slug', 'no-sash')
      .maybeSingle();

    if (noSashTrack) {
      await admin.from('student_track_enrollments').upsert(
        {
          user_id: profile.id,
          track_id: noSashTrack.id,
          track_role: 'PRIMARY_ADVANCE',
          current_gate_number: 1,
          current_lesson_number: 1,
          loop_count: 1,
          status: 'ACTIVE',
        },
        { onConflict: 'user_id,track_id', ignoreDuplicates: true }
      );
    }

    await auditLog({
      actorId: profile.id,
      action: 'WAIVER_SIGNED_ONBOARDING',
      targetTable: 'users',
      targetId: profile.id,
      metadata: {
        is_minor: isMinor,
        waiver_version: CURRENT_WAIVER_VERSION,
        next_status: nextStatus,
      },
    });

    return NextResponse.json({
      ok: true,
      accountStatus: nextStatus,
      isMinor,
      guardianPortalSent,
      nextStep: nextStatus === 'ACTIVE' ? '/app/today' : '/onboarding/waivers?waiting=guardian',
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
