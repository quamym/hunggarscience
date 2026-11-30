'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = searchParams.get('next') || '/app/today';
  const safeNext = nextPath.startsWith('/') ? nextPath : '/app/today';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isSignUp, setIsSignUp] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleGoogleSignIn() {
    setErrorMsg(null);
    const supabase = createSupabaseBrowserClient();
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo },
    });
    if (error) setErrorMsg(error.message);
  }

  async function handleEmailAuth(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    setLoading(true);

    try {
      const supabase = createSupabaseBrowserClient();
      if (isSignUp) {
        const { error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`,
          },
        });
        if (error) throw error;
        setStatusMsg('Account created! Check your personal inbox to confirm, or sign in if auto-confirmed.');
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.push(safeNext);
        router.refresh();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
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
          Use your invited personal Google account or email/password.
        </p>
      </div>

      <button
        type="button"
        onClick={() => void handleGoogleSignIn()}
        className="qmma-btn-secondary mb-5 w-full gap-2"
      >
        <span>Continue with Personal Google</span>
      </button>

      <div className="relative mb-5 flex items-center">
        <div className="flex-grow border-t border-inkborder" />
        <span className="mx-3 text-xs uppercase text-sumi-muted">or email</span>
        <div className="flex-grow border-t border-inkborder" />
      </div>

      <form onSubmit={(e) => void handleEmailAuth(e)} className="space-y-4">
        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sumi-muted">
            Personal Email
          </label>
          <input
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@gmail.com"
            className="w-full rounded-lg border border-inkborder bg-white px-3.5 py-2.5 text-sm outline-none focus:border-cinnabar"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold uppercase tracking-wide text-sumi-muted">
            Password
          </label>
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            className="w-full rounded-lg border border-inkborder bg-white px-3.5 py-2.5 text-sm outline-none focus:border-cinnabar"
          />
        </div>

        {errorMsg && (
          <p className="rounded-lg border border-cinnabar/30 bg-cinnabar/10 px-3 py-2 text-xs text-cinnabar">
            {errorMsg}
          </p>
        )}
        {statusMsg && (
          <p className="rounded-lg border border-jade/30 bg-jade/10 px-3 py-2 text-xs text-jade">
            {statusMsg}
          </p>
        )}

        <button type="submit" disabled={loading} className="qmma-btn-primary w-full">
          {loading ? 'Working...' : isSignUp ? 'Create Invited Account' : 'Sign In'}
        </button>
      </form>

      <button
        type="button"
        onClick={() => setIsSignUp(!isSignUp)}
        className="mt-4 w-full text-center text-xs font-medium text-sumi-muted underline hover:text-sumi"
      >
        {isSignUp ? 'Already have a password? Sign in' : 'Setting up an email invite? Create password'}
      </button>
    </div>
  );
}

export default function LoginPage() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-xuan px-4 py-12">
      <Suspense fallback={<div className="text-sm text-sumi-muted">Loading sign-in...</div>}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
