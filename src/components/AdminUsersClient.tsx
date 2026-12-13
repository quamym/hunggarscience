'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  KeyRound,
  Mail,
  MailPlus,
  PlayCircle,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import {
  formatAuthProviderLabel,
  type AuthLinkMode,
  type AuthProviderKind,
} from '@/lib/authFlowCore';
import {
  selectActiveStudentsForWelcome,
  selectDeduplicatedPendingInvites,
  type BatchDispatchResultItem,
} from '@/lib/inviteBatchCore';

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
  authProviderKind?: AuthProviderKind;
}

interface InviteRow {
  id: string;
  email: string;
  display_name: string | null;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at?: string;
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
  const [batchBusy, setBatchBusy] = useState(false);
  const [batchResults, setBatchResults] = useState<BatchDispatchResultItem[]>([]);
  const [sendingAuthKey, setSendingAuthKey] = useState<string | null>(null);

  useEffect(() => {
    setInvites(initialInvites);
  }, [initialInvites]);

  const existingActiveOrPausedEmails = useMemo(
    () =>
      new Set(
        users
          .filter((u) => u.accountStatus === 'ACTIVE' || u.accountStatus === 'PAUSED')
          .map((u) => u.email.trim().toLowerCase())
      ),
    [users]
  );

  const pendingInviteTargets = useMemo(
    () =>
      selectDeduplicatedPendingInvites(invites, {
        existingActiveOrPausedEmails,
      }),
    [invites, existingActiveOrPausedEmails]
  );

  const activeStudentTargets = useMemo(() => selectActiveStudentsForWelcome(users), [users]);

  const [selectedInviteEmails, setSelectedInviteEmails] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(pendingInviteTargets.map((item) => [item.email, item.defaultChecked]))
  );
  const [selectedActiveEmails, setSelectedActiveEmails] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(activeStudentTargets.map((item) => [item.email, item.defaultChecked]))
  );

  useEffect(() => {
    setSelectedInviteEmails((prev) => {
      const next: Record<string, boolean> = {};
      for (const item of pendingInviteTargets) {
        next[item.email] = item.email in prev ? prev[item.email] : item.defaultChecked;
      }
      return next;
    });
  }, [pendingInviteTargets]);

  useEffect(() => {
    setSelectedActiveEmails((prev) => {
      const next: Record<string, boolean> = {};
      for (const item of activeStudentTargets) {
        next[item.email] = item.email in prev ? prev[item.email] : item.defaultChecked;
      }
      return next;
    });
  }, [activeStudentTargets]);

  const chosenInviteEmails = useMemo(
    () => pendingInviteTargets.filter((item) => selectedInviteEmails[item.email]).map((i) => i.email),
    [pendingInviteTargets, selectedInviteEmails]
  );

  const chosenActiveEmails = useMemo(
    () => activeStudentTargets.filter((item) => selectedActiveEmails[item.email]).map((i) => i.email),
    [activeStudentTargets, selectedActiveEmails]
  );

  const totalSelectedCount = chosenInviteEmails.length + chosenActiveEmails.length;

  async function handleBatchDispatch() {
    if (totalSelectedCount === 0) return;
    setFeedback(null);
    setBatchResults([]);
    setBatchBusy(true);
    try {
      const res = await fetch('/api/admin/invites/batch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inviteEmails: chosenInviteEmails,
          activeStudentEmails: chosenActiveEmails,
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        results?: BatchDispatchResultItem[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setFeedback(data.error || 'Batch dispatch failed');
        return;
      }
      const results = data.results ?? [];
      setBatchResults(results);
      const sentCount = results.filter((r) => r.status === 'SENT').length;
      const failedCount = results.filter((r) => r.status === 'FAILED').length;
      setFeedback(
        failedCount > 0
          ? `Cohort dispatch finished: ${sentCount} sent, ${failedCount} failed (see per-recipient status below).`
          : `Cohort dispatch complete: ${sentCount} email${sentCount === 1 ? '' : 's'} sent with Shifu's Welcome Video link.`
      );
      if (results.some((r) => r.kind === 'invite' && r.status === 'SENT')) {
        router.refresh();
      }
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Network error during batch dispatch');
    } finally {
      setBatchBusy(false);
    }
  }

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

  async function handleSendAuthLink(
    userId: string,
    userEmail: string,
    mode: AuthLinkMode
  ) {
    const busyKey = `${userId}:${mode}`;
    setFeedback(null);
    setSendingAuthKey(busyKey);
    try {
      const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/auth-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setFeedback(data.error || 'Failed to send sign-in link');
        return;
      }
      setFeedback(
        mode === 'recovery'
          ? `Sent password setup / reset link to ${userEmail} (valid 1 hour).`
          : `Sent 1-click sign-in link to ${userEmail} (valid 1 hour).`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Network error sending auth link');
    } finally {
      setSendingAuthKey(null);
    }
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

      {/* 1-Click Cohort Invite & Welcome Video Dispatch */}
      <section className="qmma-card border-cinnabar/30 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 font-serif text-lg font-bold text-sumi">
              <PlayCircle className="h-5 w-5 text-cinnabar" />
              <span>1-Click Cohort Invite &amp; Welcome Video Dispatch</span>
            </h2>
            <p className="mt-1 text-xs text-sumi-muted">
              Re-issues fresh 14-day invites (including Shifu&apos;s Welcome Video link) to pending
              invitees and emails the Welcome Video tour link directly to active students via Resend.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSelectedInviteEmails(
                  Object.fromEntries(pendingInviteTargets.map((i) => [i.email, i.defaultChecked]))
                );
                setSelectedActiveEmails(
                  Object.fromEntries(activeStudentTargets.map((i) => [i.email, i.defaultChecked]))
                );
              }}
              className="rounded border border-inkborder bg-white px-2.5 py-1 text-xs font-medium hover:bg-xuan"
            >
              Reset Defaults
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedInviteEmails(
                  Object.fromEntries(pendingInviteTargets.map((i) => [i.email, false]))
                );
                setSelectedActiveEmails(
                  Object.fromEntries(activeStudentTargets.map((i) => [i.email, false]))
                );
              }}
              className="rounded border border-inkborder bg-white px-2.5 py-1 text-xs font-medium hover:bg-xuan"
            >
              Clear All
            </button>
            <button
              type="button"
              disabled={batchBusy || totalSelectedCount === 0}
              onClick={() => void handleBatchDispatch()}
              className="qmma-btn-primary gap-2 disabled:opacity-50"
            >
              <MailPlus className="h-4 w-4" />
              <span>
                {batchBusy
                  ? 'Sending Cohort Emails...'
                  : `Send Selected Invites & Welcome Links (${totalSelectedCount})`}
              </span>
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          {/* Pending Invitees */}
          <div className="rounded-lg border border-inkborder bg-xuan/60 p-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-sumi">
              Pending Invitees ({pendingInviteTargets.length})
            </h3>
            <p className="mt-0.5 text-[11px] text-sumi-muted">
              Revokes old token, mints fresh 14-day invite + Welcome Video CTA.
            </p>
            <div className="mt-2.5 space-y-2">
              {pendingInviteTargets.length === 0 ? (
                <p className="text-xs text-sumi-muted">No pending unaccepted invites.</p>
              ) : (
                pendingInviteTargets.map((item) => (
                  <label
                    key={item.email}
                    className="flex cursor-pointer items-start gap-2.5 rounded border border-inkborder bg-white px-3 py-2 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selectedInviteEmails[item.email])}
                      onChange={(e) =>
                        setSelectedInviteEmails((prev) => ({
                          ...prev,
                          [item.email]: e.target.checked,
                        }))
                      }
                      className="mt-0.5 accent-cinnabar"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-sumi">
                          {item.displayName || item.email}
                        </span>
                        {item.isCorporateEmail && (
                          <span className="rounded bg-brass/20 px-1.5 py-0.5 text-[10px] font-semibold text-sumi">
                            Corporate email — check to include or replace with personal email
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-sumi-muted">
                        {item.email} • expires {new Date(item.expiresAt).toLocaleDateString()}
                      </p>
                    </div>
                  </label>
                ))
              )}
            </div>
          </div>

          {/* Active Students */}
          <div className="rounded-lg border border-inkborder bg-xuan/60 p-3.5">
            <h3 className="text-xs font-bold uppercase tracking-wide text-sumi">
              Active Students — Welcome Video Link ({activeStudentTargets.length})
            </h3>
            <p className="mt-0.5 text-[11px] text-sumi-muted">
              Sends direct link to Watch Shifu&apos;s Welcome Video &amp; Open Today&apos;s Workout.
            </p>
            <div className="mt-2.5 space-y-2">
              {activeStudentTargets.length === 0 ? (
                <p className="text-xs text-sumi-muted">No active students yet.</p>
              ) : (
                activeStudentTargets.map((student) => (
                  <label
                    key={student.id}
                    className="flex cursor-pointer items-start gap-2.5 rounded border border-inkborder bg-white px-3 py-2 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(selectedActiveEmails[student.email])}
                      onChange={(e) =>
                        setSelectedActiveEmails((prev) => ({
                          ...prev,
                          [student.email]: e.target.checked,
                        }))
                      }
                      className="mt-0.5 accent-cinnabar"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-semibold text-sumi">{student.displayName}</span>
                        {student.isCorporateEmail && (
                          <span className="rounded bg-brass/20 px-1.5 py-0.5 text-[10px] font-semibold text-sumi">
                            Corporate email — check to include or replace with personal email
                          </span>
                        )}
                      </div>
                      <p className="truncate text-[11px] text-sumi-muted">
                        {student.email}
                        {student.tracks.length > 0 ? ` • ${student.tracks.join(', ')}` : ''}
                      </p>
                    </div>
                  </label>
                ))
              )}
            </div>
          </div>
        </div>

        {batchResults.length > 0 && (
          <div className="mt-4 rounded-lg border border-inkborder bg-white p-3">
            <h3 className="text-xs font-bold uppercase tracking-wide text-sumi">
              Dispatch Results ({batchResults.length})
            </h3>
            <div className="mt-2 space-y-1.5 text-xs">
              {batchResults.map((res) => (
                <div
                  key={`${res.kind}:${res.email}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded border border-inkborder/70 px-2.5 py-1.5"
                >
                  <span className="font-medium text-sumi">
                    {res.email}{' '}
                    <span className="text-[11px] text-sumi-muted">
                      ({res.kind === 'invite' ? 'Invite + Welcome' : 'Welcome Link'})
                    </span>
                  </span>
                  {res.status === 'SENT' ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-jade">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Sent
                    </span>
                  ) : res.status === 'FAILED' ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-cinnabar">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      Failed{res.error ? `: ${res.error}` : ''}
                    </span>
                  ) : (
                    <span className="text-sumi-muted">
                      {res.status === 'SKIPPED_ALREADY_USER'
                        ? 'Skipped (already active user)'
                        : 'Skipped (not an active student)'}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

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
                  {u.authProviderKind && (
                    <span className="mt-1 inline-block rounded border border-inkborder bg-xuan px-1.5 py-0.5 text-[10px] font-medium text-sumi-muted">
                      Auth: {formatAuthProviderLabel(u.authProviderKind)}
                    </span>
                  )}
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
                    {u.accountStatus !== 'SUSPENDED' && (
                      <>
                        <button
                          type="button"
                          disabled={sendingAuthKey !== null}
                          onClick={() => void handleSendAuthLink(u.id, u.email, 'magiclink')}
                          className="inline-flex items-center gap-1 rounded border border-inkborder bg-white px-2 py-1 hover:bg-xuan disabled:opacity-50"
                        >
                          <Mail className="h-3 w-3 text-cinnabar" />
                          {sendingAuthKey === `${u.id}:magiclink`
                            ? 'Sending...'
                            : 'Send Sign-In Link'}
                        </button>
                        <button
                          type="button"
                          disabled={sendingAuthKey !== null}
                          onClick={() => void handleSendAuthLink(u.id, u.email, 'recovery')}
                          className="inline-flex items-center gap-1 rounded border border-inkborder bg-white px-2 py-1 hover:bg-xuan disabled:opacity-50"
                        >
                          <KeyRound className="h-3 w-3 text-sumi-muted" />
                          {sendingAuthKey === `${u.id}:recovery`
                            ? 'Sending...'
                            : 'Send Set-Password Link'}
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
