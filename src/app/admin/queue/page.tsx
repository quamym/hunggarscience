import { redirect } from 'next/navigation';
import NavShell from '@/components/NavShell';
import AdminQueueClient from '@/components/AdminQueueClient';
import { getAuthenticatedProfile } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export default async function AdminQueuePage() {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) redirect('/login?next=/admin/queue');
  if (user.role !== 'ADMIN_SHIFU') redirect('/app/today');

  const admin = getSupabaseAdmin();
  const { data: pendingRows } = await admin
    .from('gate_submissions')
    .select(
      `
      id,
      attempt_number,
      status,
      visibility,
      video_duration_sec,
      student_note,
      submitted_at,
      users!gate_submissions_user_id_fkey (id, display_name, email, is_minor),
      gates!inner (id, gate_number, title),
      sash_tracks!inner (id, title)
    `
    )
    .eq('status', 'PENDING_REVIEW')
    .order('submitted_at', { ascending: true });

  const normalized = (pendingRows ?? []).map((row) => {
    const student = row.users as unknown as {
      id: string;
      display_name: string;
      email: string;
      is_minor: boolean;
    };
    const gate = row.gates as unknown as { id: string; gate_number: number; title: string };
    const track = row.sash_tracks as unknown as { id: string; title: string };
    return {
      id: row.id,
      attemptNumber: row.attempt_number,
      visibility: row.visibility,
      durationSec: row.video_duration_sec,
      studentNote: row.student_note,
      submittedAt: row.submitted_at,
      studentName: student?.display_name ?? 'Student',
      studentEmail: student?.email ?? '',
      isMinor: Boolean(student?.is_minor),
      gateNumber: gate?.gate_number ?? 1,
      gateTitle: gate?.title ?? '',
      trackTitle: track?.title ?? 'No Sash',
    };
  });

  return (
    <NavShell displayName={user.display_name} role={user.role}>
      <AdminQueueClient initialItems={normalized} />
    </NavShell>
  );
}
