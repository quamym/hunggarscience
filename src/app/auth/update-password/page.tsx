'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Eye, EyeOff, KeyRound } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';
import { mapAuthErrorMessage } from '@/lib/authFlowCore';

export default function UpdatePasswordPage() {
  const router = useRouter();
  const [sessionState, setSessionState] = useState<
    'CHECKING' | 'READY' | 'NO_SESSION' | 'SUCCESS'
  >('CHECKING');
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    async function checkSession() {
      try {
        const supabase = createSupabaseBrowserClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (!active) return;
        if (!user) {
          setSessionState('NO_SESSION');
          return;
        }
        setUserEmail(user.email ?? null);
        setSessionState('READY');
      } catch {
        if (active) setSessionState('NO_SESSION');
      }
    }
    void checkSession();
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);

    if (password.length < 8) {
      setErrorMsg('Please choose a password with at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-enter both fields.');
      return;
    }

    setSaving(true);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setErrorMsg(mapAuthErrorMessage(error.message));
        return;
      }
      setSessionState('SUCCESS');
    } catch (err) {
      setErrorMsg(
        mapAuthErrorMessage(err instanceof Error ? err.message : 'Unable to save password')
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-xuan px-4 py-12">
      <div className="qmma-card w-full max-w-md p-6 sm:p-8">
        <div className="mb-6 flex flex-col items-center text-center">
          <img
            src="/brand/tiger-crane-seal.png"
            alt="QMMA Seal"
            className="mb-3 h-16 w-16 rounded-full border border-inkborder"
          />
          <h1 className="font-serif text-2xl font-bold text-sumi">Set Your QMMA Password</h1>
          {userEmail && (
            <p className="mt-1 text-xs font-medium text-sumi-muted">Account: {userEmail}</p>
          )}
        </div>

        {sessionState === 'CHECKING' && (
          <p className="text-center text-sm text-sumi-muted">
            Verifying your secure password link...
          </p>
        )}

        {sessionState === 'NO_SESSION' && (
          <div className="space-y-4 text-center">
            <p className="rounded-lg border border-cinnabar/30 bg-cinnabar/10 px-3.5 py-3 text-xs leading-relaxed text-cinnabar">
              Your password link has expired or was opened without an active session. Return to the
              sign-in page to request a fresh 1-hour password link (or sign in with Google).
            </p>
            <Link href="/login" className="qmma-btn-primary w-full">
              Back to QMMA Sign-In
            </Link>
          </div>
        )}

        {sessionState === 'READY' && (
          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
            <p className="rounded-lg border border-inkborder bg-xuan/70 px-3 py-2.5 text-xs leading-relaxed text-sumi-muted">
              Choose a password of at least 8 characters. Setting a password lets you sign in on any
              laptop while keeping <strong>Continue with Personal Google</strong> and all of your
              progress working too.
            </p>

            <div>
              <label
                htmlFor="new-password"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sumi-muted"
              >
                New Password
              </label>
              <div className="relative">
                <input
                  id="new-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full rounded-lg border border-inkborder bg-white px-3.5 py-2.5 pr-11 text-sm outline-none focus:border-cinnabar"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide new password' : 'Show new password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-sumi-muted hover:text-sumi"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sumi-muted"
              >
                Confirm New Password
              </label>
              <div className="relative">
                <input
                  id="confirm-password"
                  type={showConfirm ? 'text' : 'password'}
                  required
                  minLength={8}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className="w-full rounded-lg border border-inkborder bg-white px-3.5 py-2.5 pr-11 text-sm outline-none focus:border-cinnabar"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((prev) => !prev)}
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-sumi-muted hover:text-sumi"
                >
                  {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {errorMsg && (
              <p className="rounded-lg border border-cinnabar/30 bg-cinnabar/10 px-3 py-2 text-xs text-cinnabar">
                {errorMsg}
              </p>
            )}

            <button type="submit" disabled={saving} className="qmma-btn-primary w-full gap-2">
              <KeyRound className="h-4 w-4" />
              <span>{saving ? 'Saving Password...' : 'Save Password'}</span>
            </button>
          </form>
        )}

        {sessionState === 'SUCCESS' && (
          <div className="space-y-4 text-center">
            <div className="rounded-lg border border-jade/30 bg-jade/10 px-4 py-3 text-left text-xs leading-relaxed text-jade">
              <p className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Password saved!</span>
              </p>
              <p className="mt-1">
                You can now sign in with your email and password on any device — and{' '}
                <strong>Continue with Personal Google</strong> still works too.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                router.push('/');
                router.refresh();
              }}
              className="qmma-btn-primary w-full"
            >
              Continue to QMMA Portal
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
