import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ShieldCheck, Flame, Lock, Headphones } from 'lucide-react';
import { getAuthenticatedProfile } from '@/lib/guards';
import { buildSuspendedLoginRedirectPath } from '@/lib/studentAccessCore';
import { AUDIO_OVERVIEW_COUNT } from '@/lib/tutorialCopy';
import { CURRENT_WAIVER_VERSION } from '@/lib/waivers';
import { shouldRedirectToWelcome } from '@/lib/welcomeRouting';

export const dynamic = 'force-dynamic';

export default async function HomePage() {
  const { user } = await getAuthenticatedProfile();

  if (user) {
    if (user.account_status === 'SUSPENDED') redirect(buildSuspendedLoginRedirectPath());
    if (user.role === 'ADMIN_SHIFU') redirect('/admin/queue');
    if (
      user.account_status === 'ONBOARDING_PENDING' ||
      user.account_status === 'GUARDIAN_PENDING' ||
      user.signed_waiver_version !== CURRENT_WAIVER_VERSION
    ) {
      redirect('/onboarding/waivers');
    }
    if (shouldRedirectToWelcome(user)) redirect('/app/welcome');
    if (user.account_status === 'ACTIVE') redirect('/app/today');
  }

  return (
    <div className="min-h-screen bg-xuan text-sumi">
      <div className="mx-auto flex max-w-4xl flex-col items-center px-6 py-16 text-center">
        <div className="mb-6 flex items-center justify-center gap-4">
          <img
            src="/brand/hung-gar-crest.png"
            alt="QMMA Hung Gar Crest"
            width={144}
            height={144}
            fetchPriority="high"
            className="h-32 w-32 rounded-2xl border border-inkborder bg-xuan-card p-2 shadow-md object-contain sm:h-36 sm:w-36"
          />
          <img
            src="/brand/shifu-portrait.jpg"
            alt="Shifu Michael S. Quam"
            width={144}
            height={144}
            fetchPriority="high"
            className="h-32 w-32 rounded-2xl border border-brass/50 bg-xuan-card shadow-md object-cover object-[center_18%] sm:h-36 sm:w-36"
          />
        </div>

        <span className="mb-3 inline-flex items-center gap-2 rounded-full border border-brass/50 bg-xuan-card px-3.5 py-1 text-xs font-semibold uppercase tracking-wider text-sumi-muted">
          <Lock className="h-3.5 w-3.5 text-cinnabar" />
          Invite-Only Cohort • hunggarscience.com
        </span>

        <h1 className="font-serif text-4xl font-bold tracking-tight text-sumi sm:text-5xl">
          QMMA Interactive Hung Gar Learning Center
        </h1>

        <p className="mt-4 max-w-2xl text-base leading-relaxed text-sumi-muted sm:text-lg">
          Structured Hung Gar Kung Fu training by Shifu Michael S. Quam. Guided{' '}
          <strong className="text-sumi">30, 60, and 90-minute</strong> home workouts,
          steady skill progression, and personal feedback checkpoints.
        </p>

        <p className="mt-3 text-xs font-medium tracking-wide text-sumi-muted">
          Live Portal: Vol 1 No Sash &amp; White Sash &middot; Blue Sash 18+ locked
        </p>

        <div className="mt-8 flex flex-col items-center justify-center gap-2">
          <Link href="/login" className="qmma-btn-primary">
            Sign In to Training Portal
          </Link>
          <p className="text-xs text-sumi-muted">
            Invite-only &mdash; use your cohort login
          </p>
        </div>

        <div className="mt-14 grid w-full gap-4 text-left sm:grid-cols-3">
          <div className="qmma-card p-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <Flame className="h-6 w-6 text-cinnabar" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-sumi-muted">
                Today
              </span>
            </div>
            <h2 className="font-serif text-lg font-bold">Guided Daily Workouts</h2>
            <p className="mt-1 text-sm text-sumi-muted">
              Rest-first sessions starting with a sleep and readiness check, spaced skill review, and pain-free pacing caps.
            </p>
          </div>
          <div className="qmma-card p-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <Headphones className="h-6 w-6 text-[#8C6B14]" />
              <span className="text-[11px] font-semibold uppercase tracking-wider text-sumi-muted">
                Study
              </span>
            </div>
            <h2 className="font-serif text-lg font-bold">Full Book + Audio + Diagrams</h2>
            <p className="mt-1 text-sm text-sumi-muted">
              Complete illustrated Vol 1 manual paired with {AUDIO_OVERVIEW_COUNT} lock-screen Audio Overviews and step-by-step posture diagrams.
            </p>
          </div>
          <div className="qmma-card p-5">
            <ShieldCheck className="mb-2 h-6 w-6 text-jade" />
            <h2 className="font-serif text-lg font-bold">Private &amp; Minor-First</h2>
            <p className="mt-1 text-sm text-sumi-muted">
              Private 1:1 minor defaults, guardian e-consent, and automatic 90-day video deletion after review.
            </p>
          </div>
        </div>

        <p className="mt-8 text-xs text-sumi-muted">
          Not medical advice &mdash; pause and consult a clinician for pain or injury.
        </p>
      </div>
    </div>
  );
}
