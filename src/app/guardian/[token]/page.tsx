'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { ALL_WAIVERS_MASK, QMMA_WAIVER_BUNDLE } from '@/lib/waivers';

interface ConsentData {
  guardian_name?: string | null;
  guardian_email?: string | null;
  allow_cohort_feed: boolean;
  allow_challenge_mode: boolean;
  signed_at: string | null;
  shifu_override_verified: boolean;
  minor?: {
    display_name?: string | null;
    weekly_streak_count?: number;
    weekly_target_sessions?: number;
    account_status: string;
  } | null;
}

export default function GuardianPortalPage() {
  const params = useParams<{ token: string }>();
  const token = params?.token ?? '';

  const [consent, setConsent] = useState<ConsentData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [checkboxMask, setCheckboxMask] = useState(0);
  const [typedName, setTypedName] = useState('');
  const [allowCohortFeed, setAllowCohortFeed] = useState(false);
  const [allowChallengeMode, setAllowChallengeMode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/guardian/${encodeURIComponent(token)}`);
        const data = (await res.json()) as { consent?: ConsentData; error?: string };
        if (!res.ok || !data.consent) {
          setErrorMsg(data.error || 'Guardian link invalid or expired');
          return;
        }
        setConsent(data.consent);
        setAllowCohortFeed(data.consent.allow_cohort_feed);
        setAllowChallengeMode(data.consent.allow_challenge_mode);
        if (data.consent.signed_at || data.consent.shifu_override_verified) {
          setDone(true);
        }
      } catch {
        setErrorMsg('Failed to load guardian portal');
      } finally {
        setLoading(false);
      }
    }
    if (token) void load();
  }, [token]);

  async function handleSign(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/guardian/${encodeURIComponent(token)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          typed_legal_name: typedName,
          accepted_checkbox_mask: checkboxMask,
          allow_cohort_feed: allowCohortFeed,
          allow_challenge_mode: allowChallengeMode,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Failed to record guardian signature');
        return;
      }
      setDone(true);
    } catch {
      setErrorMsg('Network error submitting guardian consent');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <div className="min-h-screen bg-xuan p-10 text-center text-sm">Loading Guardian Portal...</div>;
  }

  if (errorMsg && !consent) {
    return (
      <div className="min-h-screen bg-xuan p-10 text-sumi">
        <div className="qmma-card mx-auto max-w-md space-y-3 p-6 text-center">
          <p className="text-sm font-semibold text-cinnabar">{errorMsg}</p>
          <p className="text-xs leading-relaxed text-sumi-muted">
            Guardian consent links expire after 14 days or become single-use once verified. If
            this link is expired or missing, ask your student or Shifu to send a fresh Guardian
            Portal link (or complete offline guardian verification with Shifu).
          </p>
          <Link href="/login" className="qmma-btn-secondary inline-flex text-xs">
            Go to Student Sign-In
          </Link>
        </div>
      </div>
    );
  }

  const hasGuardianDetails = Boolean(consent?.minor?.display_name || consent?.guardian_name);
  const hasMinorMetrics =
    typeof consent?.minor?.weekly_target_sessions === 'number' &&
    typeof consent?.minor?.weekly_streak_count === 'number';

  return (
    <div className="min-h-screen bg-xuan px-4 py-10 text-sumi">
      <div className="mx-auto max-w-2xl space-y-6">
        <div className="qmma-card p-6">
          <div className="flex items-center gap-3">
            <ShieldCheck className="h-7 w-7 text-jade" />
            <div>
              <h1 className="font-serif text-2xl font-bold">QMMA Parent / Guardian Consent Portal</h1>
              {hasGuardianDetails ? (
                <p className="text-xs text-sumi-muted">
                  Student: <strong>{consent?.minor?.display_name ?? 'Minor Student'}</strong>
                  {consent?.guardian_name ? <> • Guardian: {consent.guardian_name}</> : null}
                </p>
              ) : (
                <p className="text-xs text-sumi-muted">
                  Verification complete — personal details are redacted on this confirmation view.
                </p>
              )}
            </div>
          </div>

          {consent?.minor &&
            (hasMinorMetrics ? (
              <div className="mt-4 grid grid-cols-3 gap-3 rounded-lg bg-xuan p-3 text-center text-xs">
                <div>
                  <p className="text-sumi-muted">Status</p>
                  <p className="font-semibold">{consent.minor.account_status}</p>
                </div>
                <div>
                  <p className="text-sumi-muted">Weekly Goal</p>
                  <p className="font-semibold">{consent.minor.weekly_target_sessions}x / wk</p>
                </div>
                <div>
                  <p className="text-sumi-muted">Current Streak</p>
                  <p className="font-semibold">{consent.minor.weekly_streak_count} wks</p>
                </div>
              </div>
            ) : (
              <div className="mt-4 rounded-lg bg-xuan p-3 text-center text-xs">
                <p className="text-sumi-muted">Account Status</p>
                <p className="font-semibold">{consent.minor.account_status}</p>
              </div>
            ))}
        </div>

        {done ? (
          <div className="qmma-card p-8 text-center">
            <CheckCircle2 className="mx-auto mb-3 h-12 w-12 text-jade" />
            <h2 className="font-serif text-xl font-bold">Guardian Consent Verified</h2>
            <p className="mt-2 text-sm text-sumi-muted">
              Your minor student&apos;s No Sash Gate 1 training is unlocked. Private 1:1 upload defaults
              and the under-18 Blue Sash lock remain protected.
            </p>
          </div>
        ) : (
          <form onSubmit={(e) => void handleSign(e)} className="qmma-card space-y-4 p-6">
            <h2 className="font-serif text-lg font-bold">Review &amp; Sign Minor Agreements</h2>
            {QMMA_WAIVER_BUNDLE.map((item) => {
              const checked = (checkboxMask & item.bit) !== 0;
              return (
                <label key={item.id} className="block rounded-lg border border-inkborder bg-white p-3.5">
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => setCheckboxMask((p) => p ^ item.bit)}
                      className="mt-1 h-4 w-4 accent-cinnabar"
                    />
                    <div>
                      <p className="text-sm font-semibold">{item.title}</p>
                      <p className="mt-1 text-xs text-sumi-muted">{item.fullText}</p>
                    </div>
                  </div>
                </label>
              );
            })}

            <div className="space-y-2 rounded-lg border border-inkborder bg-xuan p-4 text-sm">
              <p className="font-semibold">Optional Minor Permissions (Default OFF)</p>
              <label className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={allowCohortFeed}
                  onChange={(e) => setAllowCohortFeed(e.target.checked)}
                  className="h-4 w-4 accent-cinnabar"
                />
                <span>Allow student to share Gate videos in the private 10-user Cohort Feed</span>
              </label>
              <label className="flex items-center gap-2.5">
                <input
                  type="checkbox"
                  checked={allowChallengeMode}
                  onChange={(e) => setAllowChallengeMode(e.target.checked)}
                  className="h-4 w-4 accent-cinnabar"
                />
                <span>Allow student to join peer streak Challenge Groups (no videos shared)</span>
              </label>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold uppercase text-sumi-muted">
                Parent / Guardian Typed Legal Signature
              </label>
              <input
                type="text"
                required
                value={typedName}
                onChange={(e) => setTypedName(e.target.value)}
                placeholder="Parent / Guardian full legal name"
                className="w-full rounded-lg border border-inkborder bg-white px-3.5 py-2.5 text-sm"
              />
            </div>

            {errorMsg && <p className="text-xs text-cinnabar">{errorMsg}</p>}

            <button
              type="submit"
              disabled={submitting || checkboxMask !== ALL_WAIVERS_MASK}
              className="qmma-btn-primary w-full"
            >
              {submitting ? 'Signing...' : 'Approve & Unlock Minor Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
