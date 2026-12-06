/**
 * Pure, dependency-free cohort invite & welcome-link batching helpers.
 * Used by both `/admin/users` UI and `/api/admin/invites/batch` route handler.
 */

export interface PendingInviteCandidate {
  id: string;
  email: string;
  display_name: string | null;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  created_at?: string | null;
}

export interface DeduplicatedPendingInvite {
  id: string;
  email: string;
  displayName: string | null;
  expiresAt: string;
  isCorporateEmail: boolean;
  defaultChecked: boolean;
}

export interface CohortUserCandidate {
  id: string;
  email: string;
  displayName: string;
  role: string;
  accountStatus: string;
  tracks?: string[];
}

export interface ActiveStudentTarget {
  id: string;
  email: string;
  displayName: string;
  tracks: string[];
  isCorporateEmail: boolean;
  defaultChecked: boolean;
}

export type BatchDispatchKind = 'invite' | 'welcome';
export type BatchDispatchStatus =
  | 'SENT'
  | 'SKIPPED_ALREADY_USER'
  | 'SKIPPED_NOT_STUDENT'
  | 'FAILED';

export interface BatchDispatchResultItem {
  email: string;
  kind: BatchDispatchKind;
  status: BatchDispatchStatus;
  error?: string;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function dedupeNormalizedEmails(emails: readonly string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of emails) {
    const clean = normalizeEmail(raw);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
  }
  return out;
}

export function isCorporateGoogleEmail(email: string): boolean {
  return normalizeEmail(email).endsWith('@google.com');
}

export function isPendingInviteRow(
  inv: Pick<PendingInviteCandidate, 'accepted_at' | 'revoked_at' | 'expires_at'>,
  nowMs = Date.now(),
): boolean {
  if (inv.accepted_at || inv.revoked_at) return false;
  const expiresMs = new Date(inv.expires_at).getTime();
  return Number.isFinite(expiresMs) && expiresMs > nowMs;
}

/**
 * Deduplicates pending (unaccepted, unrevoked, unexpired) invites by lowercased
 * email, excluding any email that already belongs to an ACTIVE or PAUSED user.
 * Preserves the latest non-empty display_name if present across pending rows.
 */
export function selectDeduplicatedPendingInvites(
  invites: readonly PendingInviteCandidate[],
  options?: {
    nowMs?: number;
    existingActiveOrPausedEmails?: ReadonlySet<string>;
  },
): DeduplicatedPendingInvite[] {
  const nowMs = options?.nowMs ?? Date.now();
  const skipEmails = new Set(
    Array.from(options?.existingActiveOrPausedEmails ?? [], (e) => normalizeEmail(e)),
  );

  // Sort newest first when created_at is available; preserve original order on ties.
  const pendingSorted = invites
    .filter((inv) => isPendingInviteRow(inv, nowMs))
    .map((inv, index) => ({ inv, index }))
    .sort((a, b) => {
      const aTime = a.inv.created_at ? new Date(a.inv.created_at).getTime() : 0;
      const bTime = b.inv.created_at ? new Date(b.inv.created_at).getTime() : 0;
      if (Number.isFinite(bTime) && Number.isFinite(aTime) && bTime !== aTime) {
        return bTime - aTime;
      }
      return a.index - b.index;
    });

  const byEmail = new Map<string, DeduplicatedPendingInvite>();

  for (const { inv } of pendingSorted) {
    const email = normalizeEmail(inv.email);
    if (!email || skipEmails.has(email)) continue;

    const cleanName = inv.display_name?.trim() || null;
    const existing = byEmail.get(email);
    if (!existing) {
      const corporate = isCorporateGoogleEmail(email);
      byEmail.set(email, {
        id: inv.id,
        email,
        displayName: cleanName,
        expiresAt: inv.expires_at,
        isCorporateEmail: corporate,
        defaultChecked: !corporate,
      });
    } else if (!existing.displayName && cleanName) {
      existing.displayName = cleanName;
    }
  }

  return Array.from(byEmail.values());
}

/**
 * Selects active STUDENT accounts eligible for a direct Welcome Video link email.
 */
export function selectActiveStudentsForWelcome(
  users: readonly CohortUserCandidate[],
): ActiveStudentTarget[] {
  const seen = new Set<string>();
  const out: ActiveStudentTarget[] = [];

  for (const u of users) {
    if (u.role !== 'STUDENT' || u.accountStatus !== 'ACTIVE') continue;
    const email = normalizeEmail(u.email);
    if (!email || seen.has(email)) continue;
    seen.add(email);
    const corporate = isCorporateGoogleEmail(email);
    out.push({
      id: u.id,
      email,
      displayName: u.displayName,
      tracks: u.tracks ?? [],
      isCorporateEmail: corporate,
      defaultChecked: !corporate,
    });
  }

  return out;
}
