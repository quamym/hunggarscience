'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabase/client';

export default function AcceptInvitePage() {
  const params = useParams<{ token: string }>();
  const router = useRouter();
  const token = params?.token ?? '';

  const [state, setState] = useState<'CHECKING' | 'NEEDS_AUTH' | 'ACCEPTING' | 'ERROR'>('CHECKING');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    async function run() {
      const supabase = createSupabaseBrowserClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        setState('NEEDS_AUTH');
        return;
      }

      setState('ACCEPTING');
      try {
        const res = await fetch('/api/invites/accept', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token }),
        });
        const data = (await res.json()) as { ok?: boolean; nextStep?: string; error?: string };
        if (!res.ok || !data.ok) {
          setErrorMsg(data.error || 'Could not validate invite');
          setState('ERROR');
          return;
        }
        router.replace(data.nextStep || '/onboarding/waivers');
      } catch {
        setErrorMsg('Network error claiming invite');
        setState('ERROR');
      }
    }

    if (token) void run();
  }, [token, router]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-xuan px-4 py-12">
      <div className="qmma-card w-full max-w-md p-8 text-center">
        <img
          src="/brand/tiger-crane-seal.png"
          alt="QMMA Seal"
          className="mx-auto mb-4 h-16 w-16 rounded-full border border-inkborder"
        />
        <h1 className="font-serif text-2xl font-bold text-sumi">QMMA Cohort Invite</h1>

        {state === 'CHECKING' || state === 'ACCEPTING' ? (
          <p className="mt-3 text-sm text-sumi-muted">Verifying your Shifu invite...</p>
        ) : null}

        {state === 'NEEDS_AUTH' && (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-sumi-muted">
              Sign in with the personal email address your invite was sent to, then your account will unlock automatically.
            </p>
            <Link
              href={`/login?next=${encodeURIComponent(`/invite/${token}`)}`}
              className="qmma-btn-primary w-full"
            >
              Sign In to Claim Invite
            </Link>
          </div>
        )}

        {state === 'ERROR' && (
          <div className="mt-4 space-y-4">
            <p className="rounded-lg border border-cinnabar/30 bg-cinnabar/10 p-3 text-sm text-cinnabar">
              {errorMsg}
            </p>
            <Link href="/login" className="qmma-btn-secondary w-full">
              Switch Account
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
