import { redirect } from 'next/navigation';
import NavShell from '@/components/NavShell';
import AdminUsersClient from '@/components/AdminUsersClient';
import { calculateAgeFromDob, getAuthenticatedProfile } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export default async function AdminUsersPage() {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) redirect('/login?next=/admin/users');
  if (user.role !== 'ADMIN_SHIFU') redirect('/app/today');

  const admin = getSupabaseAdmin();

  const [{ data: users }, { data: invites }, { data: enrollments }] = await Promise.all([
    admin.from('users').select('*').order('created_at', { ascending: true }),
    admin
      .from('invites')
      .select('id, email, display_name, expires_at, accepted_at, revoked_at, created_at')
      .order('created_at', { ascending: false }),
    admin
      .from('student_track_enrollments')
      .select('user_id, track_role, current_gate_number, loop_count, sash_tracks!inner(slug, title)'),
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
    };
  });

  return (
    <NavShell displayName={user.display_name} role={user.role}>
      <AdminUsersClient users={userRows} initialInvites={invites ?? []} />
    </NavShell>
  );
}
