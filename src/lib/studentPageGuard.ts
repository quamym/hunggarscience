import { redirect } from 'next/navigation';
import { getAuthenticatedProfile, type UserProfile } from '@/lib/guards';
import {
  resolveStudentPageRedirect,
  type StudentAccessPolicy,
} from '@/lib/studentAccessCore';

/**
 * Enforces authentication, SUSPENDED block, onboarding/waiver version currency,
 * PAUSED gate policy, and optional first-time welcome routing for `/app/*` SSR pages.
 */
export async function requireStudentPageAccess(
  policy: StudentAccessPolicy
): Promise<UserProfile> {
  const { user, authId } = await getAuthenticatedProfile();
  const activeProfile = authId && user ? user : null;
  const redirectTo = resolveStudentPageRedirect(activeProfile, policy);

  if (!activeProfile || redirectTo) {
    redirect(redirectTo ?? `/login?next=${encodeURIComponent(policy.currentPath)}`);
  }

  return activeProfile;
}
