import { notFound } from 'next/navigation';
import NavShell from '@/components/NavShell';
import GateUploadClient from '@/components/GateUploadClient';
import { requireStudentPageAccess } from '@/lib/studentPageGuard';
import { getSupabaseAdmin } from '@/lib/supabase/admin';

export const dynamic = 'force-dynamic';

export default async function GatePage({
  params,
}: {
  params: Promise<{ gateId: string }>;
}) {
  const { gateId } = await params;
  const user = await requireStudentPageAccess({
    currentPath: `/app/gate/${gateId}`,
    allowPaused: false,
    pausedRedirectTo: '/app/today',
    checkWelcome: false,
  });
  const admin = getSupabaseAdmin();

  const { data: gate } = await admin
    .from('gates')
    .select('*, sash_tracks!inner(id, title)')
    .eq('id', gateId)
    .maybeSingle();

  if (!gate) notFound();

  const [{ data: lessons }, { data: submissions }] = await Promise.all([
    admin
      .from('lessons')
      .select('id, lesson_number, title, techniques(code, title)')
      .eq('gate_id', gate.id)
      .eq('status', 'PUBLISHED')
      .order('lesson_number', { ascending: true }),
    admin
      .from('gate_submissions')
      .select('id, attempt_number, status, visibility, student_note, shifu_feedback_note, submitted_at, reviewed_at, purged_90d_at')
      .eq('user_id', user.id)
      .eq('gate_id', gate.id)
      .order('attempt_number', { ascending: false }),
  ]);

  let priorGatePassed = true;
  if (gate.gate_number > 1) {
    const { data: prevGate } = await admin
      .from('gates')
      .select('id')
      .eq('track_id', gate.track_id)
      .eq('gate_number', gate.gate_number - 1)
      .maybeSingle();

    if (prevGate) {
      const { data: prevPass } = await admin
        .from('gate_submissions')
        .select('id')
        .eq('user_id', user.id)
        .eq('gate_id', prevGate.id)
        .eq('status', 'PASS')
        .maybeSingle();
      priorGatePassed = Boolean(prevPass);
    }
  }

  const trackTitle = (gate.sash_tracks as unknown as { title?: string })?.title ?? 'No Sash';

  return (
    <NavShell displayName={user.display_name} role={user.role} sashLabel={trackTitle}>
      <GateUploadClient
        gateId={gate.id}
        gateNumber={gate.gate_number}
        gateTitle={gate.title}
        trackTitle={trackTitle}
        isMinor={user.is_minor}
        cohortFeedAllowed={user.cohort_feed_allowed}
        priorGatePassed={priorGatePassed}
        lessons={(lessons ?? []) as unknown as Array<{
          id: string;
          lesson_number: number;
          title: string;
          techniques: Array<{ code: string; title: string }>;
        }>}
        submissions={submissions ?? []}
      />
    </NavShell>
  );
}
