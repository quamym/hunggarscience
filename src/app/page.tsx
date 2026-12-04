import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldCheck, Flame, Lock, Headphones } from 'lucide-react';
import { getAuthenticatedProfile } from '@/lib/guards';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const { user } = await getAuthenticatedProfile();

  if (user) {
    if (user.role === 'ADMIN_SHIFU') redirect('/admin/queue');
    if (user.account_status === 'ACTIVE') redirect('/app/today');
    if (user.account_status === 'ONBOARDING_PENDING' || user.account_status === 'GUARDIAN_PENDING') {
      redirect('/onboarding/waivers');
    }
  }

  return (
    <div className="min-h-screen bg-xuan text-sumi">
      <div className="mx-auto flex max-w-4xl flex-col items-center px-6 py-16 text-center">
        <img
          src="/brand/hung-gar-crest.png"
          alt="QMMA Hung Gar Crest"
          className="mb-6 h-36 w-36 rounded-2xl border border-inkborder bg-xuan-card p-2 shadow-md object-contain"
        />

        <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-brass/50 bg-xuan-card px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-sumi-muted">
          <Lock className="h-3.5 w-3.5 text-cinnabar" />
          Invite-Only Cohort • hunggarscience.com
        </span>

        <h1 className="font-serif text-4xl font-bold tracking-tight text-sumi sm:text-5xl">
          QMMA Interactive Hung Gar Learning Center
        </h1>

        <p className="mt-4 max-w-2xl text-base leading-relaxed text-sumi-muted sm:text-lg">
          Science-grounded Hung Gar Kung Fu training by Shifu Michael S. Quam. Dynamic{' '}
          <strong className="text-sumi">30, 60, and 90-minute</strong> home workouts,
          multi-track spiral progression, and 5-Gate mastery checkpoints.
        </p>

        <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
          <Link href="/login" className="qmma-btn-primary">
            Sign In to Training Portal
          </Link>
        </div>

        <div className="mt-14 grid w-full gap-4 text-left sm:grid-cols-3">
          <div className="qmma-card p-5">
            <Flame className="mb-2 h-6 w-6 text-cinnabar" />
            <h2 className="font-serif text-lg font-bold">7-Phase CNS Workouts</h2>
            <p className="mt-1 text-sm text-sumi-muted">
              3-Engine pairing, Merzenich 21-day spiral review, and hard tendon/osteocyte safety caps.
            </p>
          </div>
          <div className="qmma-card p-5">
            <Headphones className="mb-2 h-6 w-6 text-brass" />
            <h2 className="font-serif text-lg font-bold">Day-1 Text + Audio</h2>
            <p className="mt-1 text-sm text-sumi-muted">
              No Sash (Vol 1) lessons paired with 7 lock-screen NotebookLM Audio Overviews.
            </p>
          </div>
          <div className="qmma-card p-5">
            <ShieldCheck className="mb-2 h-6 w-6 text-jade" />
            <h2 className="font-serif text-lg font-bold">100% Personal &amp; Safe</h2>
            <p className="mt-1 text-sm text-sumi-muted">
              Private 1:1 minor defaults, guardian e-consent, and automatic 90-day video auto-purge.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
