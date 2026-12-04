import { notFound, redirect } from 'next/navigation';
import NavShell from '@/components/NavShell';
import WorkoutPlayerClient from '@/components/WorkoutPlayerClient';
import { getAuthenticatedProfile } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import type { GeneratedWorkout } from '@/engine/types';

export const dynamic = 'force-dynamic';

export default async function WorkoutSessionPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) {
    redirect('/login');
  }

  const { sessionId } = await params;
  const admin = getSupabaseAdmin();

  const { data: session } = await admin
    .from('workout_sessions')
    .select('*')
    .eq('id', sessionId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (!session) {
    notFound();
  }

  const workout = session.generated_blocks_json as GeneratedWorkout;

  return (
    <NavShell displayName={user.display_name} role={user.role}>
      <WorkoutPlayerClient
        sessionId={session.id}
        initialMode={session.chosen_mode}
        initialCreditStatus={session.credit_status}
        initialWorkout={workout}
      />
    </NavShell>
  );
}
