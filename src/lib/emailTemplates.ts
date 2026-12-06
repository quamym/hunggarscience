/**
 * Pure, dependency-free email template builders for QMMA student onboarding and
 * Welcome Video dispatch. Kept separate from `resend` / `zod` imports so unit
 * tests can verify exact HTML payloads and SOP-08 airgap hygiene directly.
 */

export const DEFAULT_APP_URL = 'https://hunggarscience.com';

export function escapeEmailHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function normalizeAppUrl(appUrl?: string | null): string {
  const candidate = (appUrl ?? '').trim();
  const base = candidate.length > 0 ? candidate : DEFAULT_APP_URL;
  return base.replace(/\/+$/, '');
}

export function buildWelcomeVideoUrl(appUrl?: string | null): string {
  return `${normalizeAppUrl(appUrl)}/app/welcome?replay=1`;
}

export function buildTodayWorkoutUrl(appUrl?: string | null): string {
  return `${normalizeAppUrl(appUrl)}/app/today`;
}

export function buildInviteEmailPayload(params: {
  displayName?: string | null;
  inviteUrl: string;
  expiresAtIso: string;
  appUrl?: string | null;
}): { subject: string; html: string } {
  const greeting = params.displayName
    ? `Hi ${escapeEmailHtml(params.displayName)},`
    : 'Welcome,';
  const welcomeVideoUrl = buildWelcomeVideoUrl(params.appUrl);

  return {
    subject: 'Your Invite to QMMA Hung Gar Learning Center',
    html: `
      <div style="font-family: Georgia, serif; color: #1A1918; max-width: 560px; line-height: 1.6;">
        <h2 style="color: #B22222; margin-bottom: 8px;">Quam Mixed Martial Arts (QMMA)</h2>
        <p>${greeting}</p>
        <p>Shifu Michael Quam has invited you to join the <strong>QMMA Interactive Hung Gar Learning Center</strong> (<code>hunggarscience.com</code>).</p>
        <p style="margin: 24px 0;">
          <a href="${escapeEmailHtml(params.inviteUrl)}" style="background:#B22222;color:#FFFDF8;padding:12px 20px;text-decoration:none;border-radius:6px;font-weight:bold;">
            Accept Invite &amp; Begin Onboarding
          </a>
        </p>
        <div style="margin: 24px 0; padding: 16px; border: 1px solid #E2D9C8; border-radius: 8px; background: #FFFDF8;">
          <p style="margin: 0 0 8px 0; font-weight: bold; color: #1A1918;">
            Shifu&apos;s Welcome Video &amp; Portal Tour
          </p>
          <p style="margin: 0 0 14px 0; font-size: 14px; color: #4A4640;">
            Watch Shifu Michael Quam&apos;s welcome video right after you complete your quick safety waivers&mdash;or open it anytime in case you skip past it during setup:
          </p>
          <p style="margin: 0;">
            <a href="${escapeEmailHtml(welcomeVideoUrl)}" style="display:inline-block;background:#1A1918;color:#FFFDF8;padding:10px 18px;text-decoration:none;border-radius:6px;font-weight:bold;font-size:14px;">
              Watch Shifu&apos;s Welcome Video
            </a>
          </p>
        </div>
        <p style="font-size: 13px; color: #5C5852;">
          This personal invite link expires on ${escapeEmailHtml(new Date(params.expiresAtIso).toUTCString())}.<br/>
          Zero corporate accounts required—sign in with your personal Google account or email/password.
        </p>
      </div>
    `,
  };
}

export function buildWelcomeVideoLinkEmailPayload(params: {
  displayName?: string | null;
  appUrl?: string | null;
}): { subject: string; html: string } {
  const greeting = params.displayName
    ? `Hi ${escapeEmailHtml(params.displayName)},`
    : 'Hello,';
  const welcomeVideoUrl = buildWelcomeVideoUrl(params.appUrl);
  const todayUrl = buildTodayWorkoutUrl(params.appUrl);

  return {
    subject: "Shifu's Welcome Video & Portal Tour — QMMA Hung Gar Learning Center",
    html: `
      <div style="font-family: Georgia, serif; color: #1A1918; max-width: 560px; line-height: 1.6;">
        <h2 style="color: #B22222; margin-bottom: 8px;">Quam Mixed Martial Arts (QMMA)</h2>
        <p>${greeting}</p>
        <p>Thank you for training with us in the <strong>QMMA Interactive Hung Gar Learning Center</strong> (<code>hunggarscience.com</code>).</p>
        <div style="margin: 22px 0; padding: 16px; border: 1px solid #E2D9C8; border-radius: 8px; background: #FFFDF8;">
          <p style="margin: 0 0 8px 0; font-weight: bold; color: #1A1918;">
            Shifu&apos;s Welcome Video &amp; Portal Tour
          </p>
          <p style="margin: 0 0 14px 0; font-size: 14px; color: #4A4640;">
            I recorded a short welcome video and interactive portal walkthrough covering how your daily training sessions, 9 chapter audio guides, biomechanical diagrams, and Gate reviews work together. You can watch or replay it anytime:
          </p>
          <p style="margin: 0;">
            <a href="${escapeEmailHtml(welcomeVideoUrl)}" style="display:inline-block;background:#B22222;color:#FFFDF8;padding:12px 20px;text-decoration:none;border-radius:6px;font-weight:bold;">
              Watch Shifu&apos;s Welcome Video
            </a>
          </p>
        </div>
        <p style="margin: 20px 0;">
          <a href="${escapeEmailHtml(todayUrl)}" style="display:inline-block;background:#1A1918;color:#FFFDF8;padding:10px 18px;text-decoration:none;border-radius:6px;font-weight:bold;font-size:14px;">
            Open Today&apos;s Workout
          </a>
        </p>
        <p style="font-size: 13px; color: #5C5852;">
          See you in training,<br/>
          <strong>Shifu Michael Quam</strong> &bull; Quam Mixed Martial Arts (QMMA)
        </p>
      </div>
    `,
  };
}
