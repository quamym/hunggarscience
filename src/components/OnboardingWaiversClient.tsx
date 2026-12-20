'use client';

import { Suspense, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ShieldAlert, CheckCircle2, Clock } from 'lucide-react';
import { ALL_WAIVERS_MASK, QMMA_WAIVER_BUNDLE } from '@/lib/waivers';

function computeLocalAge(dob: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dob);
  if (!m) return null;
  const now = new Date();
  let age = now.getUTCFullYear() - Number(m[1]);
  const monthDiff = now.getUTCMonth() + 1 - Number(m[2]);
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < Number(m[3]))) {
    age -= 1;
  }
  return age;
}

function OnboardingForm({ initialWaitingGuardian }: { initialWaitingGuardian: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const waitingParam = searchParams.get('waiting') === 'guardian';

  const [dob, setDob] = useState('');
  const [checkboxMask, setCheckboxMask] = useState(0);
  const [typedName, setTypedName] = useState('');
  const [weeklyTarget, setWeeklyTarget] = useState(3);
  const [preferredMode, setPreferredMode] = useState<'MODE_A' | 'MODE_B'>('MODE_A');
  const [guardianName, setGuardianName] = useState('');
  const [guardianEmail, setGuardianEmail] = useState('');
  const [waitingGuardian, setWaitingGuardian] = useState(
    initialWaitingGuardian || waitingParam
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const age = useMemo(() => computeLocalAge(dob), [dob]);
  const isMinor = age !== null && age < 18;

  function toggleBit(bit: number) {
    setCheckboxMask((prev) => prev ^ bit);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/Chicago';
      const res = await fetch('/api/onboarding/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          date_of_birth: dob,
          typed_legal_name: typedName,
          accepted_checkbox_mask: checkboxMask,
          weekly_target_sessions: weeklyTarget,
          preferred_workout_mode: preferredMode,
          timezone_iana: tz,
          guardian_name: isMinor ? guardianName : undefined,
          guardian_email: isMinor ? guardianEmail : undefined,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        accountStatus?: string;
        nextStep?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not complete onboarding');
        return;
      }

      if (data.accountStatus === 'GUARDIAN_PENDING') {
        setWaitingGuardian(true);
      } else {
        router.push(data.nextStep || '/app/today');
      }
    } catch {
      setErrorMsg('Network error submitting waivers');
    } finally {
      setSubmitting(false);
    }
  }

  if (waitingGuardian) {
    return (
      <div className="qmma-card mx-auto max-w-xl p-8 text-center">
        <Clock className="mx-auto mb-3 h-12 w-12 text-brass" />
        <h1 className="font-serif text-2xl font-bold">Waiting on Parent / Guardian Consent</h1>
        <p className="mt-3 text-sm leading-relaxed text-sumi-muted">
          Because you are under age 18, we sent a secure consent link to your parent/guardian.
          Lessons, workouts, and Gate video uploads remain locked until they sign (or Shifu
          completes offline verification). Your uploads default strictly to Private 1:1.
        </p>
        <p className="mt-3 rounded-lg border border-inkborder bg-xuan px-4 py-2.5 text-xs leading-relaxed text-sumi-muted">
          If your parent/guardian cannot find the email or the Guardian Portal link is expired or
          missing, ask Shifu for a fresh Guardian Portal link (or offline consent verification).
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="qmma-btn-secondary mt-6"
        >
          Refresh Status
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="mx-auto max-w-2xl space-y-6">
      <div className="qmma-card p-6">
        <h1 className="font-serif text-2xl font-bold text-sumi">
          QMMA Safety, Etiquette &amp; Legal Gate
        </h1>
        <p className="mt-1 text-sm text-sumi-muted">
          Required once before unlocking No Sash (Vol 1) lessons and workouts.
        </p>

        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-sumi-muted">
              Date of Birth (Required)
            </label>
            <input
              type="date"
              required
              value={dob}
              onChange={(e) => setDob(e.target.value)}
              className="w-full rounded-lg border border-inkborder bg-white px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-sumi-muted">
              Weekly Commitment (Xx/wk, Gate-Locked)
            </label>
            <select
              value={weeklyTarget}
              onChange={(e) => setWeeklyTarget(Number(e.target.value))}
              className="w-full rounded-lg border border-inkborder bg-white px-3 py-2 text-sm"
            >
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n}x workouts / week
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-4">
          <label className="mb-1.5 block text-xs font-semibold uppercase text-sumi-muted">
            Preferred Workout Mode (Switchable Anytime)
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setPreferredMode('MODE_A')}
              className={`rounded-lg border p-3 text-left text-sm transition ${
                preferredMode === 'MODE_A'
                  ? 'border-cinnabar bg-cinnabar/5 font-semibold'
                  : 'border-inkborder bg-white'
              }`}
            >
              Mode A: Interactive Guided Timer &amp; 1:2 Breath Pacer
            </button>
            <button
              type="button"
              onClick={() => setPreferredMode('MODE_B')}
              className={`rounded-lg border p-3 text-left text-sm transition ${
                preferredMode === 'MODE_B'
                  ? 'border-cinnabar bg-cinnabar/5 font-semibold'
                  : 'border-inkborder bg-white'
              }`}
            >
              Mode B: Clean Scrollable Card w/ Checkboxes
            </button>
          </div>
        </div>

        {isMinor && (
          <div className="mt-5 rounded-lg border border-brass/50 bg-brass/10 p-4">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-cinnabar" />
              <div className="space-y-3 text-sm">
                <p className="font-semibold text-sumi">
                  Under-18 Minor Protection Active (Age {age})
                </p>
                <p className="text-xs text-sumi-muted">
                  Parent/Guardian digital consent is required before Lesson 1 unlocks. Uploads default
                  to Private 1:1 and Blue Sash stays locked until age 18.
                </p>
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    type="text"
                    required
                    placeholder="Parent / Guardian Full Name"
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    className="rounded-lg border border-inkborder bg-white px-3 py-2 text-sm"
                  />
                  <input
                    type="email"
                    required
                    placeholder="Parent / Guardian Email"
                    value={guardianEmail}
                    onChange={(e) => setGuardianEmail(e.target.value)}
                    className="rounded-lg border border-inkborder bg-white px-3 py-2 text-sm"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="qmma-card space-y-4 p-6">
        <h2 className="font-serif text-xl font-bold">5 Mandatory Agreements</h2>
        {QMMA_WAIVER_BUNDLE.map((item) => {
          const checked = (checkboxMask & item.bit) !== 0;
          return (
            <label
              key={item.id}
              className="block cursor-pointer rounded-lg border border-inkborder bg-white p-4 transition hover:border-sumi-muted"
            >
              <div className="flex items-start gap-3">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleBit(item.bit)}
                  className="mt-1 h-4 w-4 accent-cinnabar"
                />
                <div>
                  <p className="text-sm font-semibold text-sumi">{item.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-sumi-muted">{item.fullText}</p>
                </div>
              </div>
            </label>
          );
        })}

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase text-sumi-muted">
            Typed Legal Signature (Full Name)
          </label>
          <input
            type="text"
            required
            value={typedName}
            onChange={(e) => setTypedName(e.target.value)}
            placeholder="Type your full legal name"
            className="w-full rounded-lg border border-inkborder bg-white px-3.5 py-2.5 text-sm"
          />
        </div>

        {errorMsg && (
          <p className="rounded-lg border border-cinnabar/30 bg-cinnabar/10 p-3 text-xs text-cinnabar">
            {errorMsg}
          </p>
        )}

        <button
          type="submit"
          disabled={submitting || checkboxMask !== ALL_WAIVERS_MASK}
          className="qmma-btn-primary w-full gap-2"
        >
          <CheckCircle2 className="h-4 w-4" />
          <span>{submitting ? 'Submitting...' : 'Sign Agreements & Unlock Gate 1'}</span>
        </button>
      </div>
    </form>
  );
}

export default function OnboardingWaiversClient({
  initialWaitingGuardian,
}: {
  initialWaitingGuardian: boolean;
}) {
  return (
    <div className="min-h-screen bg-xuan px-4 py-10 text-sumi">
      <Suspense fallback={<div className="text-center text-sm">Loading waivers...</div>}>
        <OnboardingForm initialWaitingGuardian={initialWaitingGuardian} />
      </Suspense>
    </div>
  );
}
