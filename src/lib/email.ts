import { Resend } from 'resend';
import {
  buildAskTabletopEmailPayload,
  type BuildAskTabletopEmailInput,
} from '@/lib/askTabletop';
import {
  buildInviteEmailPayload,
  buildMagicLinkEmailPayload,
  buildPasswordResetEmailPayload,
  buildWelcomeVideoLinkEmailPayload,
  buildWelcomeVideoUrl,
  escapeEmailHtml,
  normalizeAppUrl,
} from '@/lib/emailTemplates';

export {
  buildInviteEmailPayload,
  buildMagicLinkEmailPayload,
  buildPasswordResetEmailPayload,
  buildWelcomeVideoLinkEmailPayload,
  buildWelcomeVideoUrl,
};

function getResendClient(): { resend: Resend; from: string; appUrl: string } {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error('Missing RESEND_API_KEY');
  }
  const from = process.env.RESEND_FROM_EMAIL || 'QMMA Learning Center <noreply@hunggarscience.com>';
  const appUrl = normalizeAppUrl(process.env.NEXT_PUBLIC_APP_URL);
  return { resend: new Resend(apiKey), from, appUrl };
}

function escapeHtml(text: string): string {
  return escapeEmailHtml(text);
}

function assertResendSuccess(result: unknown): void {
  if (result && typeof result === 'object' && 'error' in result && result.error) {
    const errMsg =
      typeof result.error === 'object' && result.error !== null && 'message' in result.error
        ? String((result.error as { message?: unknown }).message ?? 'Resend send failed')
        : 'Resend send failed';
    throw new Error(errMsg);
  }
}

export async function sendInviteEmail(params: {
  to: string;
  displayName?: string | null;
  inviteUrl: string;
  expiresAtIso: string;
}): Promise<void> {
  const { resend, from, appUrl } = getResendClient();
  const payload = buildInviteEmailPayload({
    displayName: params.displayName,
    inviteUrl: params.inviteUrl,
    expiresAtIso: params.expiresAtIso,
    appUrl,
  });

  const result = await resend.emails.send({
    from,
    to: params.to,
    subject: payload.subject,
    html: payload.html,
  });
  assertResendSuccess(result);
}

export async function sendWelcomeVideoLinkEmail(params: {
  to: string;
  displayName?: string | null;
}): Promise<void> {
  const { resend, from, appUrl } = getResendClient();
  const payload = buildWelcomeVideoLinkEmailPayload({
    displayName: params.displayName,
    appUrl,
  });

  const result = await resend.emails.send({
    from,
    to: params.to,
    subject: payload.subject,
    html: payload.html,
  });
  assertResendSuccess(result);
}

export async function sendMagicLinkEmail(params: {
  to: string;
  displayName?: string | null;
  actionUrl: string;
}): Promise<void> {
  const { resend, from, appUrl } = getResendClient();
  const payload = buildMagicLinkEmailPayload({
    displayName: params.displayName,
    actionUrl: params.actionUrl,
    appUrl,
  });

  const result = await resend.emails.send({
    from,
    to: params.to,
    subject: payload.subject,
    html: payload.html,
  });
  assertResendSuccess(result);
}

export async function sendPasswordResetEmail(params: {
  to: string;
  displayName?: string | null;
  actionUrl: string;
}): Promise<void> {
  const { resend, from, appUrl } = getResendClient();
  const payload = buildPasswordResetEmailPayload({
    displayName: params.displayName,
    actionUrl: params.actionUrl,
    appUrl,
  });

  const result = await resend.emails.send({
    from,
    to: params.to,
    subject: payload.subject,
    html: payload.html,
  });
  assertResendSuccess(result);
}

export async function sendGuardianConsentEmail(params: {
  guardianEmail: string;
  guardianName: string;
  minorDisplayName: string;
  portalUrl: string;
}): Promise<void> {
  const { resend, from } = getResendClient();

  await resend.emails.send({
    from,
    to: params.guardianEmail,
    subject: `Action Required: QMMA Guardian Consent for ${params.minorDisplayName}`,
    html: `
      <div style="font-family: Georgia, serif; color: #1A1918; max-width: 560px; line-height: 1.6;">
        <h2 style="color: #B22222; margin-bottom: 8px;">QMMA Parent / Guardian Consent</h2>
        <p>Hello ${escapeHtml(params.guardianName)},</p>
        <p><strong>${escapeHtml(params.minorDisplayName)}</strong> has completed initial signup for the QMMA Interactive Hung Gar Learning Center. Because they are under age 18, lessons and video uploads remain locked until you review and digitally sign QMMA's safety waivers.</p>
        <ul>
          <li>Minor uploads default strictly to <strong>Private 1:1 (Student + Shifu only)</strong>.</li>
          <li>Blue Sash promotion remains locked until age 18.</li>
          <li>You may choose whether to opt in to the Shared Cohort Feed or Challenge Mode.</li>
        </ul>
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(params.portalUrl)}" style="background:#B22222;color:#FFFDF8;padding:12px 20px;text-decoration:none;border-radius:6px;font-weight:bold;">
            Review &amp; Sign Guardian Consent
          </a>
        </p>
        <p style="font-size: 13px; color: #5C5852;">Link valid for 14 days.</p>
      </div>
    `,
  });
}

export async function sendGateReviewEmail(params: {
  to: string[];
  studentName: string;
  trackTitle: string;
  gateNumber: number;
  outcome: 'PASS' | 'RETRY';
  feedbackNote?: string | null;
}): Promise<void> {
  const { resend, from, appUrl } = getResendClient();
  const badgeColor = params.outcome === 'PASS' ? '#2D6A4F' : '#B22222';
  const headline =
    params.outcome === 'PASS'
      ? `Gate ${params.gateNumber} Passed!`
      : `Gate ${params.gateNumber} Needs Another Look (Retry Requested)`;

  await resend.emails.send({
    from,
    to: params.to,
    subject: `QMMA ${params.trackTitle} — ${headline}`,
    html: `
      <div style="font-family: Georgia, serif; color: #1A1918; max-width: 560px; line-height: 1.6;">
        <h2 style="color: ${badgeColor}; margin-bottom: 8px;">${escapeHtml(headline)}</h2>
        <p>Student: <strong>${escapeHtml(params.studentName)}</strong> (${escapeHtml(params.trackTitle)})</p>
        ${
          params.feedbackNote
            ? `<blockquote style="border-left: 3px solid #C59B27; padding-left: 12px; color: #1A1918;"><strong>Shifu Note:</strong><br/>${escapeHtml(params.feedbackNote)}</blockquote>`
            : ''
        }
        <p style="margin: 24px 0;">
          <a href="${escapeHtml(appUrl)}/app/today" style="background:#1A1918;color:#FFFDF8;padding:10px 18px;text-decoration:none;border-radius:6px;">
            Open QMMA Learning Center
          </a>
        </p>
      </div>
    `,
  });
}

export async function sendShifuNewGateSubmissionEmail(params: {
  shifuEmail: string;
  studentName: string;
  gateNumber: number;
  visibility: string;
}): Promise<void> {
  const { resend, from, appUrl } = getResendClient();

  await resend.emails.send({
    from,
    to: params.shifuEmail,
    subject: `QMMA Gate Queue: ${params.studentName} submitted Gate ${params.gateNumber}`,
    html: `
      <div style="font-family: Georgia, serif; color: #1A1918; max-width: 560px; line-height: 1.6;">
        <h3 style="color: #B22222;">New Gate Video Ready for Review</h3>
        <p><strong>${escapeHtml(params.studentName)}</strong> uploaded Gate ${params.gateNumber} (${escapeHtml(params.visibility)}).</p>
        <p><a href="${escapeHtml(appUrl)}/admin/queue">Open Shifu Gate Review Queue</a></p>
      </div>
    `,
  });
}

export async function sendDay83PurgeWarningEmail(params: {
  to: string;
  studentName: string;
  gateNumber: number;
  downloadUrl: string;
}): Promise<void> {
  const { resend, from } = getResendClient();

  await resend.emails.send({
    from,
    to: params.to,
    subject: `7-Day Notice: Gate ${params.gateNumber} Video Auto-Purge`,
    html: `
      <div style="font-family: Georgia, serif; color: #1A1918; max-width: 560px; line-height: 1.6;">
        <h3 style="color: #B22222;">90-Day Storage Hygiene Notice</h3>
        <p>Hi ${escapeHtml(params.studentName)},</p>
        <p>Per QMMA's privacy policy, raw Gate video uploads are automatically deleted 90 days after submission. Your Gate ${params.gateNumber} video will be purged in <strong>7 days</strong>. Your Gate Pass/Retry record and Shifu feedback notes remain permanently.</p>
        <p style="margin: 20px 0;">
          <a href="${escapeHtml(params.downloadUrl)}" style="background:#1A1918;color:#FFFDF8;padding:10px 18px;text-decoration:none;border-radius:6px;">
            Download Your Video Clip (Valid 7 Days)
          </a>
        </p>
      </div>
    `,
  });
}

export async function sendAge18TransitionAlertEmail(params: {
  shifuEmail: string;
  studentName: string;
  studentEmail: string;
}): Promise<void> {
  const { resend, from, appUrl } = getResendClient();

  await resend.emails.send({
    from,
    to: params.shifuEmail,
    subject: `QMMA Age-18 Milestone: ${params.studentName} turned 18`,
    html: `
      <div style="font-family: Georgia, serif; color: #1A1918; max-width: 560px; line-height: 1.6;">
        <h3 style="color: #C59B27;">Student Reached Age 18</h3>
        <p><strong>${escapeHtml(params.studentName)}</strong> (${escapeHtml(params.studentEmail)}) has reached age 18. Per QMMA minor safety policy, their Blue Sash lock and Private 1:1 default remain active until both the student and Shifu confirm lifting them.</p>
        <p><a href="${escapeHtml(appUrl)}/admin/users">Manage in Shifu Users Console</a></p>
      </div>
    `,
  });
}

export async function sendAskTabletopEmail(params: BuildAskTabletopEmailInput): Promise<void> {
  const { resend } = getResendClient();
  const from =
    process.env.RESEND_ASK_TABLETOP_FROM ||
    'QMMA Ask the Tabletop <tabletop@hunggarscience.com>';
  const to = process.env.SHIFU_ALERT_EMAIL?.trim();
  if (!to) {
    throw new Error('Missing SHIFU_ALERT_EMAIL');
  }
  const payload = buildAskTabletopEmailPayload(params);

  const result = await resend.emails.send({
    from,
    to,
    replyTo: params.studentEmail,
    subject: payload.subject,
    text: payload.text,
    html: payload.html,
  });

  assertResendSuccess(result);
}
