import { redirect } from 'next/navigation';
import NavShell from '@/components/NavShell';
import AdminUsersClient from '@/components/AdminUsersClient';
import {
  classifyAuthProviders,
  extractSupabaseUserProviders,
  type AuthProviderKind,
} from '@/lib/authFlowCore';
import { calculateAgeFromDob, getAuthenticatedProfile } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

async function loadAuthProviderMap(
  admin: ReturnType<typeof getSupabaseAdmin>
): Promise<Map<string, AuthProviderKind>> {
  const providerMap = new Map<string, AuthProviderKind>();
  try {
    const { data, error } = await admin.auth.admin.listUsers({ perPage: 200 });
    if (error || !data?.users) return providerMap;
    for (const authUser of data.users) {
      const providers = extractSupabaseUserProviders(authUser);
      providerMap.set(authUser.id, classifyAuthProviders(providers));
    }
  } catch {
    // Gracefully degrade if auth admin listing fails transiently.
  }
  return providerMap;
}

export default async function AdminUsersPage() {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) redirect('/login?next=/admin/users');
  if (user.role !== 'ADMIN_SHIFU') redirect('/app/today');

  const admin = getSupabaseAdmin();

  const [{ data: users }, { data: invites }, { data: enrollments }, authProviderByUserId] =
    await Promise.all([
      admin.from('users').select('*').order('created_at', { ascending: true }),
      admin
        .from('invites')
        .select('id, email, display_name, expires_at, accepted_at, revoked_at, created_at')
        .order('created_at', { ascending: false }),
      admin
        .from('student_track_enrollments')
        .select(
          'user_id, track_role, current_gate_number, loop_count, sash_tracks!inner(slug, title)'
        ),
      loadAuthProviderMap(admin),
    ]);

  const userRows = (users ?? []).map((u) => {
    const userTracks = (enrollments ?? [])
      .filter((e) => e.user_id === u.id)
      .map((e) => {
        const st = e.sash_tracks as unknown as { slug?: string; title?: string };
        return `${st?.title ?? 'No Sash'} (${e.track_role === 'SPIRAL_LOOP' ? `Loop #${e.loop_count}` : `Gate ${e.current_gate_number}`})`;
      });

    const dobAge = u.date_of_birth ? calculateAgeFromDob(u.date_of_birth) : null;

    return {
      id: u.id,
      email: u.email,
      displayName: u.display_name,
      role: u.role,
      accountStatus: u.account_status,
      isMinor: u.is_minor,
      blueSashLocked: u.blue_sash_locked,
      dobAge,
      weeklyTarget: u.weekly_target_sessions,
      weeklyStreak: u.weekly_streak_count,
      tracks: userTracks,
      readyForAge18Unlock: Boolean(u.is_minor && dobAge !== null && dobAge >= 18),
      authProviderKind: authProviderByUserId.get(u.id) ?? ('NONE' as AuthProviderKind),
    };
  });

  return (
    <NavShell displayName={user.display_name} role={user.role}>
      <AdminUsersClient users={userRows} initialInvites={invites ?? []} />
    </NavShell>
  );
}
