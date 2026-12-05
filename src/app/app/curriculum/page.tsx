import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Lock, CheckCircle2, ShieldAlert, Video } from 'lucide-react';
import NavShell from '@/components/NavShell';
import { getAuthenticatedProfile } from '@/lib/guards';
import { getSupabaseAdmin } from '@/lib/supabase/admin';
import audioOverviewsSeed from '../../../../seed/vol-1-no-sash/audio_overviews.json';

export const dynamic = 'force-dynamic';

export default async function CurriculumPage() {
  const { user, authId } = await getAuthenticatedProfile();
  if (!authId || !user) redirect('/login?next=/app/curriculum');
  if (user.account_status !== 'ACTIVE' && user.account_status !== 'PAUSED') {
    redirect('/onboarding/waivers');
  }

  const admin = getSupabaseAdmin();

  const [{ data: tracks }, { data: enrollments }] = await Promise.all([
    admin.from('sash_tracks').select('*').order('sort_order', { ascending: true }),
    admin.from('student_track_enrollments').select('*').eq('user_id', user.id),
  ]);

  const enrolledTrackIds = new Set((enrollments ?? []).map((e) => e.track_id));
  const activeTracks = (tracks ?? []).filter(
    (t) => t.status === 'PUBLISHED' && enrolledTrackIds.has(t.id)
  );
  const lockedRoadmapTracks = (tracks ?? []).filter(
    (t) => t.status !== 'PUBLISHED' || !enrolledTrackIds.has(t.id)
  );

  const activeTrackIds = activeTracks.map((t) => t.id);

  const [{ data: gates }, { data: lessons }, { data: techniques }] =
    activeTrackIds.length > 0
      ? await Promise.all([
          admin
            .from('gates')
            .select('*')
            .in('track_id', activeTrackIds)
            .eq('status', 'PUBLISHED')
            .order('gate_number', { ascending: true }),
          admin
            .from('lessons')
            .select('*')
            .in('track_id', activeTrackIds)
            .eq('status', 'PUBLISHED')
            .order('lesson_number', { ascending: true }),
          admin
            .from('techniques')
            .select('id, lesson_id, code, title, cantonese_term, cantonese_phonetic, cns_phase')
            .eq('status', 'PUBLISHED')
            .order('code', { ascending: true }),
        ])
      : [{ data: [] }, { data: [] }, { data: [] }];

  const { data: gateSubs } = await admin
    .from('gate_submissions')
    .select('gate_id, status')
    .eq('user_id', user.id)
    .order('submitted_at', { ascending: false });

  const gateStatusMap = new Map<string, string>();
  for (const sub of gateSubs ?? []) {
    if (!gateStatusMap.has(sub.gate_id)) {
      gateStatusMap.set(sub.gate_id, sub.status);
    }
  }

  return (
    <NavShell displayName={user.display_name} role={user.role}>
      <div className="space-y-8">
        <div>
          <h1 className="font-serif text-3xl font-bold text-sumi">Hung Gar Curriculum</h1>
          <p className="mt-1 text-sm text-sumi-muted">
            Day-1 training launches on text lessons + {audioOverviewsSeed.overviews.length}{' '}
            NotebookLM Audio Overviews (zero filmed videos required). Higher sashes stay locked
            until cleared by Shifu.
          </p>
        </div>

        {/* Active Tracks */}
        {activeTracks.map((track) => {
          const enrollment = (enrollments ?? []).find((e) => e.track_id === track.id);
          const trackGates = (gates ?? []).filter((g) => g.track_id === track.id);

          return (
            <section key={track.id} className="space-y-4">
              <div className="qmma-card flex flex-wrap items-center justify-between gap-3 p-5">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-jade">
                    {enrollment?.track_role === 'SPIRAL_LOOP'
                      ? `Concurrent Spiral Loop #${enrollment.loop_count}`
                      : 'Primary Active Track'}
                  </span>
                  <h2 className="font-serif text-2xl font-bold text-sumi">{track.title}</h2>
                  <p className="text-sm text-sumi-muted">{track.roadmap_summary}</p>
                </div>
                <span className="rounded-lg bg-xuan px-3 py-1.5 text-xs font-semibold text-sumi">
                  Gate {enrollment?.current_gate_number ?? 1} • Lesson{' '}
                  {enrollment?.current_lesson_number ?? 1}
                </span>
              </div>

              <div className="space-y-4">
                {trackGates.map((gate) => {
                  const gateLessons = (lessons ?? []).filter((l) => l.gate_id === gate.id);
                  const gateSubStatus = gateStatusMap.get(gate.id) ?? 'NOT_SUBMITTED';
                  const currentGateNum = enrollment?.current_gate_number ?? 1;
                  const isPassed = gateSubStatus === 'PASS' || gate.gate_number < currentGateNum;

                  return (
                    <div key={gate.id} className="qmma-card p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-inkborder pb-3">
                        <div>
                          <p className="text-xs font-semibold uppercase text-cinnabar">
                            Gate {gate.gate_number} • Lessons{' '}
                            {gateLessons.length > 0
                              ? `${gateLessons[0].lesson_number}–${gateLessons[gateLessons.length - 1].lesson_number}`
                              : `${gate.unlock_after_lesson_number + 1}+`}
                          </p>
                          <h3 className="font-serif text-lg font-bold">{gate.title}</h3>
                        </div>

                        <div className="flex items-center gap-2">
                          {isPassed ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-jade/10 px-3 py-1 text-xs font-semibold text-jade">
                              <CheckCircle2 className="h-3.5 w-3.5" />
                              PASS
                            </span>
                          ) : (
                            <span className="rounded-full bg-xuan px-3 py-1 text-xs font-semibold text-sumi-muted">
                              {gateSubStatus}
                            </span>
                          )}
                          <Link href={`/app/gate/${gate.id}`} className="qmma-btn-secondary !min-h-[36px] !px-3 !py-1.5 text-xs">
                            <Video className="mr-1.5 h-3.5 w-3.5" />
                            Gate Video
                          </Link>
                        </div>
                      </div>

                      <div className="mt-4 grid gap-3 sm:grid-cols-2">
                        {gateLessons.map((lesson) => {
                          const lessonTechs = (techniques ?? []).filter(
                            (t) => t.lesson_id === lesson.id
                          );
                          return (
                            <div
                              key={lesson.id}
                              className="rounded-lg border border-inkborder bg-white p-3.5"
                            >
                              <p className="text-xs font-semibold text-sumi-muted">
                                Lesson {lesson.lesson_number}
                              </p>
                              <p className="font-serif text-sm font-bold text-sumi">
                                {lesson.title}
                              </p>
                              <ul className="mt-2 space-y-1 text-xs text-sumi-muted">
                                {lessonTechs.map((t) => (
                                  <li key={t.id}>
                                    <span className="font-mono font-semibold text-sumi">
                                      {t.code}
                                    </span>{' '}
                                    — {t.title}
                                    {t.cantonese_phonetic ? ` (${t.cantonese_phonetic})` : ''}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}

        {/* Locked Higher-Sash Roadmap */}
        <section className="space-y-3">
          <h2 className="font-serif text-xl font-bold text-sumi">Higher-Sash Roadmap (Locked)</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {lockedRoadmapTracks.map((track) => (
              <div key={track.id} className="qmma-card flex items-start gap-3 p-4 opacity-80">
                <Lock className="mt-1 h-5 w-5 shrink-0 text-sumi-muted" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-serif text-base font-bold text-sumi">{track.title}</h3>
                    {track.requires_adult_age && user.is_minor && (
                      <span className="inline-flex items-center gap-1 rounded bg-brass/20 px-2 py-0.5 text-[11px] font-semibold text-sumi">
                        <ShieldAlert className="h-3 w-3 text-cinnabar" />
                        Requires Age 18+
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-sumi-muted">{track.roadmap_summary}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </NavShell>
  );
}
