'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown, ChevronUp, Eye, EyeOff, KeyRound, Mail } from 'lucide-react';
import {
  isDuplicateSignUpWithoutIdentity,
  mapAuthErrorMessage,
  normalizeEmail,
  sanitizeNextPath,
} from '@/lib/authFlowCore';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#FFFFFF"
        d="M21.8 12.23c0-.7-.06-1.37-.18-2.02H12v3.83h5.5a4.7 4.7 0 0 1-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.46Z"
      />
      <path
        fill="#FFF3D6"
        d="M12 22c2.76 0 5.07-.91 6.76-2.47l-3.3-2.56c-.91.61-2.08.97-3.46.97-2.66 0-4.91-1.8-5.72-4.21H2.87v2.64A10.22 10.22 0 0 0 12 22Z"
      />
      <path
        fill="#FDE2B8"
        d="M6.28 13.73a6.13 6.13 0 0 1 0-3.46V7.63H2.87a10.22 10.22 0 0 0 0 9.14l3.41-2.64Z"
      />
      <path
        fill="#FFFFFF"
        d="M12 6.06c1.5 0 2.85.52 3.91 1.53l2.93-2.93C17.06 2.99 14.75 2 12 2A10.22 10.22 0 0 0 2.87 7.63l3.41 2.64C7.09 7.86 9.34 6.06 12 6.06Z"
      />
    </svg>
  );
}

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const safeNext = sanitizeNextPath(searchParams.get('next'), '/app/today');
  const urlError = searchParams.get('error');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordSection, setShowPasswordSection] = useState(false);
  const [isSignUp, setIsSignUp] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [dismissedUrlError, setDismissedUrlError] = useState(false);
  const [busyAction, setBusyAction] = useState<
    null | 'google' | 'magiclink' | 'password' | 'recovery'
  >(null);

  const activeError = errorMsg ?? (!dismissedUrlError ? urlError : null);

  function clearBanners() {
    setErrorMsg(null);
    setStatusMsg(null);
    setDismissedUrlError(true);
  }

  async function handleGoogleSignIn() {
    clearBanners();
    setBusyAction('google');
    try {
      const supabase = createSupabaseBrowserClient();
      const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo,
          queryParams: {
            prompt: 'select_account',
          },
        },
      });
      if (error) {
        setErrorMsg(mapAuthErrorMessage(error.message));
        setBusyAction(null);
      }
    } catch (err) {
      setErrorMsg(
        mapAuthErrorMessage(err instanceof Error ? err.message : 'Google sign-in failed')
      );
      setBusyAction(null);
    }
  }

  async function requestEmailLink(mode: 'magiclink' | 'recovery') {
    clearBanners();
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) {
      setErrorMsg('Please enter your personal email address first.');
      return;
    }

    setBusyAction(mode);
    try {
      const res = await fetch('/api/auth/request-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: cleanEmail,
          mode,
          next: mode === 'recovery' ? '/auth/update-password' : safeNext,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok || !data.ok) {
        setErrorMsg(data.error || 'Could not send email link. Please try again.');
        return;
      }
      setStatusMsg(
        data.message ||
          (mode === 'recovery'
            ? 'Check your personal inbox for your password setup / reset link (valid for 1 hour).'
            : 'Check your personal inbox for your 1-click sign-in link (valid for 1 hour).')
      );
    } catch {
      setErrorMsg('Network error sending email link. Please try again.');
    } finally {
      setBusyAction(null);
    }
  }

  async function handleMagicLinkSubmit(e: React.FormEvent) {
    e.preventDefault();
    await requestEmailLink('magiclink');
  }

  async function handlePasswordAuth(e: React.FormEvent) {
    e.preventDefault();
    clearBanners();
    const cleanEmail = normalizeEmail(email);
    if (!cleanEmail) {
      setErrorMsg('Please enter your personal email address.');
      return;
    }

    setBusyAction('password');
    try {
      const supabase = createSupabaseBrowserClient();
      if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
          },
        });
        if (error) throw error;
        if (isDuplicateSignUpWithoutIdentity(data.user)) {
          setErrorMsg(
            'An account already exists for this email (likely created with Google Sign-In). ' +
              'Click "Continue with Personal Google" above, or click "Forgot or need to set a password?" below to attach a password to your existing account.'
          );
          return;
        }
        setStatusMsg(
          'Account created! Check your personal inbox to confirm, or sign in if auto-confirmed.'
        );
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (error) throw error;
        router.push(safeNext === '/app/today' ? '/' : safeNext);
        router.refresh();
      }
    } catch (err) {
      setErrorMsg(
        mapAuthErrorMessage(err instanceof Error ? err.message : 'Authentication failed')
      );
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <div className="qmma-card w-full max-w-md p-6 sm:p-8">
      <div className="mb-6 flex flex-col items-center text-center">
        <img
          src="/brand/tiger-crane-seal.png"
          alt="QMMA Seal"
          className="mb-3 h-16 w-16 rounded-full border border-inkborder"
        />
        <h1 className="font-serif text-2xl font-bold text-sumi">QMMA Portal Sign-In</h1>
        <p className="mt-1 text-sm text-sumi-muted">
          Sign in with your invited personal Google account or a 1-click email link.
        </p>
      </div>

      {activeError && (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-cinnabar/30 bg-cinnabar/10 px-3.5 py-2.5 text-xs leading-relaxed text-cinnabar"
        >
          {activeError}
        </p>
      )}
      {statusMsg && (
        <p
          role="status"
          className="mb-4 rounded-lg border border-jade/30 bg-jade/10 px-3.5 py-2.5 text-xs leading-relaxed text-jade"
        >
          {statusMsg}
        </p>
      )}

      {/* Primary CTA #1: Personal Google Sign-In */}
      <div className="mb-5">
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => void handleGoogleSignIn()}
          className="qmma-btn-primary w-full gap-2.5"
        >
          <GoogleMark />
          <span>
            {busyAction === 'google'
              ? 'Opening Google Sign-In...'
              : 'Continue with Personal Google'}
          </span>
        </button>
        <p className="mt-2 text-center text-xs text-sumi-muted">
          Recommended — use this if you signed in with Google on your phone.
        </p>
      </div>

      <div className="relative mb-5 flex items-center">
        <div className="flex-grow border-t border-inkborder" />
        <span className="mx-3 text-[11px] font-medium uppercase tracking-wide text-sumi-muted">
          or sign in without a password
        </span>
        <div className="flex-grow border-t border-inkborder" />
      </div>

      {/* Primary CTA #2: 1-Click Email Sign-In Link (Zero Password) */}
      <form onSubmit={(e) => void handleMagicLinkSubmit(e)} className="space-y-3">
        <div>
          <label
            htmlFor="magic-email"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sumi-muted"
          >
            Personal Email
          </label>
          <input
            id="magic-email"
            type="email"
            required
            autoComplete="email"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@gmail.com"
            className="w-full rounded-lg border border-inkborder bg-white px-3.5 py-2.5 text-sm outline-none focus:border-cinnabar"
          />
        </div>

        <button
          type="submit"
          disabled={busyAction !== null}
          className="qmma-btn-secondary w-full gap-2"
        >
          <Mail className="h-4 w-4 text-cinnabar" />
          <span>
            {busyAction === 'magiclink'
              ? 'Sending 1-Click Link...'
              : 'Email Me a 1-Click Sign-In Link'}
          </span>
        </button>
        <p className="text-center text-[11px] leading-relaxed text-sumi-muted">
          Works on any laptop or browser — even if you cannot sign into personal Google on this
          computer.
        </p>
      </form>

      {/* Secondary Collapsed Accordion: Password Sign-In / Set or Reset Password */}
      <div className="mt-6 border-t border-inkborder pt-4">
        <button
          type="button"
          aria-expanded={showPasswordSection}
          onClick={() => setShowPasswordSection((prev) => !prev)}
          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-xs font-medium text-sumi-muted transition hover:bg-xuan hover:text-sumi"
        >
          <span className="inline-flex items-center gap-1.5">
            <KeyRound className="h-3.5 w-3.5" />
            <span>Use a password instead / Set or reset password</span>
          </span>
          {showPasswordSection ? (
            <ChevronUp className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" />
          )}
        </button>

        {showPasswordSection && (
          <div className="mt-3 space-y-4 rounded-lg border border-inkborder bg-xuan/50 p-4">
            <form onSubmit={(e) => void handlePasswordAuth(e)} className="space-y-3.5">
              <div>
                <label
                  htmlFor="password-email"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sumi-muted"
                >
                  Personal Email
                </label>
                <input
                  id="password-email"
                  type="email"
                  required
                  autoComplete="email"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@gmail.com"
                  className="w-full rounded-lg border border-inkborder bg-white px-3.5 py-2.5 text-sm outline-none focus:border-cinnabar"
                />
              </div>

              <div>
                <label
                  htmlFor="portal-password"
                  className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sumi-muted"
                >
                  QMMA Portal Password
                </label>
                <div className="relative">
                  <input
                    id="portal-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete={isSignUp ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    className="w-full rounded-lg border border-inkborder bg-white px-3.5 py-2.5 pr-11 text-sm outline-none focus:border-cinnabar"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1 text-sumi-muted hover:text-sumi"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={busyAction !== null}
                className="qmma-btn-secondary w-full border-sumi/30 bg-white font-semibold text-sumi"
              >
                {busyAction === 'password'
                  ? 'Working...'
                  : isSignUp
                  ? 'Create Invited Account'
                  : 'Sign In with Password'}
              </button>
            </form>

            <div className="flex flex-col items-center gap-2 border-t border-inkborder/80 pt-3 text-xs">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() => void requestEmailLink('recovery')}
                className="font-medium text-cinnabar underline hover:text-cinnabar-dark disabled:opacity-50"
              >
                {busyAction === 'recovery'
                  ? 'Sending password link...'
                  : 'Forgot or need to set a password?'}
              </button>
              <button
                type="button"
                onClick={() => {
                  clearBanners();
                  setIsSignUp((prev) => !prev);
                }}
                className="font-medium text-sumi-muted underline hover:text-sumi"
              >
                {isSignUp ? 'Already have a password? Sign in' : 'New invite? Create password'}
              </button>
            </div>
          </div>
        )}
      </div>

      <details className="mt-4 rounded-lg border border-inkborder bg-xuan/60 px-3.5 py-2.5 text-xs text-sumi-muted">
        <summary className="cursor-pointer select-none font-semibold text-sumi">
          New Student or Parent?
        </summary>
        <ul className="mt-2.5 space-y-2 leading-relaxed">
          <li>
            <strong className="text-sumi">Invited new students:</strong> Open your personal{' '}
            <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px] text-sumi">
              /invite/...
            </code>{' '}
            email link first (or sign in above with the exact email Shifu invited).
          </li>
          <li>
            <strong className="text-sumi">Returning students:</strong> Sign in with{' '}
            <strong className="text-sumi">Continue with Personal Google</strong> or{' '}
            <strong className="text-sumi">Email Me a 1-Click Sign-In Link</strong> above.
          </li>
          <li>
            <strong className="text-sumi">Parents &amp; guardians:</strong> You do not need a
            student login — use the private{' '}
            <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px] text-sumi">
              /guardian/...
            </code>{' '}
            consent link emailed to you, or ask Shifu for a fresh link if yours expired.
          </li>
        </ul>
      </details>
    </div>
  );
}

function LoginFallbackCard() {
  return (
    <div className="w-full max-w-md rounded-xl border border-inkborder bg-xuan-card p-6 shadow-sm sm:p-8">
      <div className="mb-6 flex flex-col items-center text-center">
        <img
          src="/brand/tiger-crane-seal.png"
          alt="QMMA Seal"
          className="mb-3 h-16 w-16 rounded-full border border-inkborder"
        />
        <div className="h-6 w-48 animate-pulse rounded bg-inkborder/40" />
        <div className="mt-2 h-4 w-64 animate-pulse rounded bg-inkborder/30" />
      </div>
      <div className="space-y-3">
        <div className="h-12 w-full animate-pulse rounded-lg bg-inkborder/35" />
        <div className="h-11 w-full animate-pulse rounded-lg bg-inkborder/25" />
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-xuan px-4 py-12">
      <Suspense fallback={<LoginFallbackCard />}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
