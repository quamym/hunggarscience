'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { MailPlus, ShieldAlert, ShieldCheck, ArrowUpRight } from 'lucide-react';

interface AdminUserRow {
  id: string;
  email: string;
  displayName: string;
  role: string;
  accountStatus: string;
  isMinor: boolean;
  blueSashLocked: boolean;
  dobAge: number | null;
  weeklyTarget: number;
  weeklyStreak: number;
  tracks: string[];
  readyForAge18Unlock: boolean;
}

interface InviteRow {
  id: string;
  email: string;
  display_name: string | null;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
}

export default function AdminUsersClient({
  users,
  initialInvites,
}: {
  users: AdminUserRow[];
  initialInvites: InviteRow[];
}) {
  const router = useRouter();
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [invites, setInvites] = useState<InviteRow[]>(initialInvites);
  const [generatedUrl, setGeneratedUrl] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setGeneratedUrl(null);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: inviteEmail,
          displayName: inviteName.trim() || undefined,
          sendEmail,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        inviteId?: string;
        inviteUrl?: string;
        expiresAt?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setFeedback(data.error || 'Failed to issue invite');
        return;
      }
      setGeneratedUrl(data.inviteUrl ?? null);
      setInvites((prev) => [
        {
          id: data.inviteId ?? String(Date.now()),
          email: inviteEmail,
          display_name: inviteName || null,
          expires_at: data.expiresAt ?? new Date().toISOString(),
          accepted_at: null,
          revoked_at: null,
        },
        ...prev,
      ]);
      setInviteEmail('');
      setInviteName('');
      setFeedback('Invite created cleanly.');
    } finally {
      setBusy(false);
    }
  }

  async function handleGuardianOverride(userId: string) {
    const note = window.prompt('Enter Shifu offline verification note (e.g., Signed paper waiver):');
    if (!note) return;
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/guardian-verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'GUARDIAN_OVERRIDE',
        note,
        allowCohortFeed: false,
        allowChallengeMode: false,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setFeedback(data.error || 'Override failed');
      return;
    }
    setFeedback('Guardian verified by Shifu override.');
    router.refresh();
  }

  async function handleAge18Unlock(userId: string) {
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/guardian-verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'CONFIRM_AGE_18_UNLOCK',
        note: 'Shifu confirmed age-18 transition',
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setFeedback(data.error || 'Age 18 unlock failed');
      return;
    }
    setFeedback('Age-18 protections unlocked.');
    router.refresh();
  }

  async function handlePromoteTrack(
    userId: string,
    trackSlug: 'white-sash' | 'blue-sash'
  ) {
    setFeedback(null);
    const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/promote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackSlug,
        convertExistingToSpiralLoop: true,
      }),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setFeedback(data.error || 'Track assignment blocked');
      return;
    }
    setFeedback(`Assigned ${trackSlug} (prior tracks moved to concurrent Spiral Loop).`);
    router.refresh();
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-3xl font-bold text-sumi">Cohort Users &amp; Invites</h1>
        <p className="text-sm text-sumi-muted">
          10-user invite-only cohort control, minor guardian verification, and multi-track assignments.
        </p>
      </div>

      {feedback && (
        <div className="qmma-card border-brass bg-brass/10 p-3 text-xs font-medium text-sumi">
          {feedback}
        </div>
      )}

      {/* Create Invite */}
      <section className="qmma-card p-5">
        <h2 className="font-serif text-lg font-bold">Invite Student</h2>
        <form onSubmit={(e) => void handleInvite(e)} className="mt-3 grid gap-3 sm:grid-cols-3">
          <input
            type="email"
            required
            placeholder="student.personal@gmail.com"
            value={inviteEmail}
            onChange={(e) => setInviteEmail(e.target.value)}
            className="rounded-lg border border-inkborder bg-white px-3 py-2 text-sm"
          />
          <input
            type="text"
            placeholder="Student Display Name"
            value={inviteName}
            onChange={(e) => setInviteName(e.target.value)}
            className="rounded-lg border border-inkborder bg-white px-3 py-2 text-sm"
          />
          <button type="submit" disabled={busy} className="qmma-btn-primary gap-2">
            <MailPlus className="h-4 w-4" />
            <span>{busy ? 'Creating...' : 'Send Invite'}</span>
          </button>
        </form>
        <label className="mt-2 inline-flex items-center gap-2 text-xs text-sumi-muted">
          <input
            type="checkbox"
            checked={sendEmail}
            onChange={(e) => setSendEmail(e.target.checked)}
            className="accent-cinnabar"
          />
          <span>Email invite link automatically via Resend (noreply@hunggarscience.com)</span>
        </label>
        {generatedUrl && (
          <p className="mt-2 break-all rounded bg-xuan p-2 font-mono text-xs text-sumi">
            Invite URL: {generatedUrl}
          </p>
        )}
      </section>

      {/* Active Cohort Table */}
      <section className="qmma-card overflow-x-auto p-5">
        <h2 className="mb-3 font-serif text-lg font-bold">Cohort Roster ({users.length})</h2>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-inkborder text-sumi-muted">
            <tr>
              <th className="py-2 pr-3">User</th>
              <th className="py-2 pr-3">Status &amp; Minor Gate</th>
              <th className="py-2 pr-3">Goal / Streak</th>
              <th className="py-2 pr-3">Tracks</th>
              <th className="py-2">Shifu Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-inkborder">
            {users.map((u) => (
              <tr key={u.id}>
                <td className="py-3 pr-3">
                  <p className="font-semibold text-sumi">{u.displayName}</p>
                  <p className="text-sumi-muted">{u.email}</p>
                </td>
                <td className="py-3 pr-3">
                  <span className="rounded bg-xuan px-2 py-0.5 font-semibold">{u.accountStatus}</span>
                  {u.isMinor && (
                    <span className="ml-1.5 inline-flex items-center gap-1 rounded bg-brass/20 px-2 py-0.5 font-semibold">
                      <ShieldAlert className="h-3 w-3 text-cinnabar" />
                      &lt;18 (Blue Locked)
                    </span>
                  )}
                </td>
                <td className="py-3 pr-3">
                  {u.weeklyTarget}x/wk • 🔥 {u.weeklyStreak}
                </td>
                <td className="py-3 pr-3">{u.tracks.join(', ') || 'None yet'}</td>
                <td className="py-3">
                  <div className="flex flex-wrap gap-1.5">
                    {u.accountStatus === 'GUARDIAN_PENDING' && (
                      <button
                        type="button"
                        onClick={() => void handleGuardianOverride(u.id)}
                        className="rounded border border-inkborder bg-white px-2.5 py-1 font-semibold hover:bg-xuan"
                      >
                        Guardian Override
                      </button>
                    )}
                    {u.readyForAge18Unlock && (
                      <button
                        type="button"
                        onClick={() => void handleAge18Unlock(u.id)}
                        className="inline-flex items-center gap-1 rounded bg-jade px-2.5 py-1 font-semibold text-white"
                      >
                        <ShieldCheck className="h-3 w-3" />
                        Unlock Age 18
                      </button>
                    )}
                    {u.role === 'STUDENT' && u.accountStatus === 'ACTIVE' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handlePromoteTrack(u.id, 'white-sash')}
                          className="inline-flex items-center gap-1 rounded border border-inkborder bg-white px-2 py-1 hover:bg-xuan"
                        >
                          <ArrowUpRight className="h-3 w-3" />
                          +White
                        </button>
                        <button
                          type="button"
                          onClick={() => void handlePromoteTrack(u.id, 'blue-sash')}
                          className="inline-flex items-center gap-1 rounded border border-inkborder bg-white px-2 py-1 hover:bg-xuan"
                        >
                          <ArrowUpRight className="h-3 w-3" />
                          +Blue
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* Invites Ledger */}
      <section className="qmma-card p-5">
        <h2 className="mb-2 font-serif text-lg font-bold">Recent Invites ({invites.length})</h2>
        <div className="space-y-1.5 text-xs">
          {invites.map((inv) => (
            <div
              key={inv.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded border border-inkborder bg-white px-3 py-2"
            >
              <span>
                <strong>{inv.email}</strong>
                {inv.display_name ? ` (${inv.display_name})` : ''}
              </span>
              <span className="text-sumi-muted">
                {inv.accepted_at
                  ? `Accepted ${new Date(inv.accepted_at).toLocaleDateString()}`
                  : inv.revoked_at
                  ? 'Revoked'
                  : `Pending (expires ${new Date(inv.expires_at).toLocaleDateString()})`}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
