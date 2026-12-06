import { CURRENT_WAIVER_VERSION } from './waivers.ts';

export interface WelcomeRoutingUser {
  role: 'ADMIN_SHIFU' | 'STUDENT';
  account_status: string;
  signed_waiver_version: string | null;
  has_seen_welcome_video?: boolean | null;
  welcome_video_seen_at?: string | null;
}

/**
 * Determines whether a signed-in user should be routed to the `/app/welcome`
 * first-time student orientation landing page before entering `/app/today`.
 */
export function shouldRedirectToWelcome(user: WelcomeRoutingUser | null | undefined): boolean {
  if (!user) return false;
  if (user.role !== 'STUDENT') return false;
  if (user.account_status !== 'ACTIVE') return false;
  if (user.signed_waiver_version !== CURRENT_WAIVER_VERSION) return false;
  return !user.has_seen_welcome_video && !user.welcome_video_seen_at;
}
