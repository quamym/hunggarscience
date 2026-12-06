import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildInviteEmailPayload,
  buildTodayWorkoutUrl,
  buildWelcomeVideoLinkEmailPayload,
  buildWelcomeVideoUrl,
} from '../src/lib/emailTemplates.ts';
import {
  dedupeNormalizedEmails,
  isCorporateGoogleEmail,
  selectActiveStudentsForWelcome,
  selectDeduplicatedPendingInvites,
} from '../src/lib/inviteBatchCore.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const AIRGAP_FORBIDDEN_PATTERNS = [
  /@google\.com/i,
  /\bgo\/[a-z0-9_-]+/i,
  /\bb\/\d{5,}/i,
  /\bmoma\b/i,
  /\bgoogle3\b/i,
  /\bcorpagent\b/i,
  /\bdragonlance\b/i,
  /\bliam\b/i,
  /\bzela\b/i,
  /\bzella\b/i,
  /\btimothy\b/i,
  /\boppert\b/i,
  /\blaird\b/i,
  /\bpersson\b/i,
  /\bcornwell\b/i,
  /\bjablonsky\b/i,
  /\bgonyier\b/i,
];

test('welcome page preserves ?replay=1 across login auth redirect', () => {
  const welcomePageSrc = readFileSync(
    resolve(repoRoot, 'src/app/app/welcome/page.tsx'),
    'utf8'
  );
  assert.match(
    welcomePageSrc,
    /const nextTarget = sp\.replay === '1' \? '\/app\/welcome\?replay=1' : '\/app\/welcome';/
  );
  assert.match(
    welcomePageSrc,
    /redirect\('\/login\?next=' \+ encodeURIComponent\(nextTarget\)\);/
  );
});

test('emailTemplates builds invite and active-student welcome emails with ?replay=1 CTA and HTML escaping', () => {
  assert.equal(buildWelcomeVideoUrl(), 'https://hunggarscience.com/app/welcome?replay=1');
  assert.equal(
    buildWelcomeVideoUrl('https://hunggarscience.com/'),
    'https://hunggarscience.com/app/welcome?replay=1'
  );
  assert.equal(buildTodayWorkoutUrl(), 'https://hunggarscience.com/app/today');

  const invite = buildInviteEmailPayload({
    displayName: 'Alex <Student>',
    inviteUrl: 'https://hunggarscience.com/invite/abc123',
    expiresAtIso: '2026-12-20T12:00:00.000Z',
  });
  assert.equal(invite.subject, 'Your Invite to QMMA Hung Gar Learning Center');
  assert.match(invite.html, /Accept Invite &amp; Begin Onboarding/);
  assert.match(invite.html, /https:\/\/hunggarscience\.com\/invite\/abc123/);
  assert.match(invite.html, /https:\/\/hunggarscience\.com\/app\/welcome\?replay=1/);
  assert.match(invite.html, /Watch Shifu&apos;s Welcome Video/);
  assert.match(invite.html, /Hi Alex &lt;Student&gt;,/);
  assert.equal(invite.html.includes('<Student>'), false);

  const welcomeEmail = buildWelcomeVideoLinkEmailPayload({
    displayName: 'Jordan',
  });
  assert.match(welcomeEmail.subject, /Welcome Video/);
  assert.match(welcomeEmail.html, /Hi Jordan,/);
  assert.match(welcomeEmail.html, /https:\/\/hunggarscience\.com\/app\/welcome\?replay=1/);
  assert.match(welcomeEmail.html, /Watch Shifu&apos;s Welcome Video/);
  assert.match(welcomeEmail.html, /https:\/\/hunggarscience\.com\/app\/today/);
  assert.match(welcomeEmail.html, /Open Today&apos;s Workout/);
});

test('src/lib/email.ts and scripts/preauthorizeStudents.mjs wire welcome video URL with zero corporate/peer leaks', () => {
  const emailTs = readFileSync(resolve(repoRoot, 'src/lib/email.ts'), 'utf8');
  const emailTemplatesTs = readFileSync(resolve(repoRoot, 'src/lib/emailTemplates.ts'), 'utf8');
  const preauthMjs = readFileSync(
    resolve(repoRoot, 'scripts/preauthorizeStudents.mjs'),
    'utf8'
  );

  assert.match(emailTs, /export async function sendInviteEmail/);
  assert.match(emailTs, /export async function sendWelcomeVideoLinkEmail/);
  assert.match(emailTs, /buildInviteEmailPayload/);
  assert.match(emailTs, /buildWelcomeVideoLinkEmailPayload/);

  assert.match(preauthMjs, /\/app\/welcome\?replay=1/);
  assert.match(preauthMjs, /Watch Shifu&apos;s Welcome Video/);

  const inviteHtml = buildInviteEmailPayload({
    displayName: 'New Student',
    inviteUrl: 'https://hunggarscience.com/invite/token123',
    expiresAtIso: '2026-12-20T00:00:00.000Z',
  }).html;
  const welcomeHtml = buildWelcomeVideoLinkEmailPayload({
    displayName: 'Returning Student',
  }).html;

  for (const text of [emailTemplatesTs, emailTs, inviteHtml, welcomeHtml]) {
    for (const pattern of AIRGAP_FORBIDDEN_PATTERNS) {
      assert.doesNotMatch(text, pattern, `Airgap violation matched ${pattern}`);
    }
  }
});

test('inviteBatchCore deduplicates pending invites, preserves latest name, and unchecks @google.com by default', () => {
  assert.deepEqual(
    dedupeNormalizedEmails(['  Alex@Example.COM ', 'alex@example.com', '', 'Bob@gmail.com']),
    ['alex@example.com', 'bob@gmail.com']
  );

  assert.equal(isCorporateGoogleEmail('someone@GOOGLE.COM'), true);
  assert.equal(isCorporateGoogleEmail('someone@gmail.com'), false);

  const nowMs = Date.parse('2026-12-06T12:00:00.000Z');
  const pending = selectDeduplicatedPendingInvites(
    [
      {
        id: 'inv-expired',
        email: 'expired@gmail.com',
        display_name: 'Expired Person',
        expires_at: '2026-12-05T00:00:00.000Z',
        accepted_at: null,
        revoked_at: null,
        created_at: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'inv-revoked',
        email: 'revoked@gmail.com',
        display_name: 'Revoked Person',
        expires_at: '2026-12-20T00:00:00.000Z',
        accepted_at: null,
        revoked_at: '2026-12-04T00:00:00.000Z',
        created_at: '2026-12-02T00:00:00.000Z',
      },
      {
        id: 'inv-accepted',
        email: 'accepted@gmail.com',
        display_name: 'Accepted Person',
        expires_at: '2026-12-20T00:00:00.000Z',
        accepted_at: '2026-12-03T00:00:00.000Z',
        revoked_at: null,
        created_at: '2026-12-02T00:00:00.000Z',
      },
      {
        id: 'inv-already-active',
        email: 'ActiveStudent@gmail.com',
        display_name: 'Active Student',
        expires_at: '2026-12-20T00:00:00.000Z',
        accepted_at: null,
        revoked_at: null,
        created_at: '2026-12-05T00:00:00.000Z',
      },
      {
        id: 'inv-dup-older',
        email: 'student1@gmail.com',
        display_name: 'Student One',
        expires_at: '2026-12-19T00:00:00.000Z',
        accepted_at: null,
        revoked_at: null,
        created_at: '2026-12-01T00:00:00.000Z',
      },
      {
        id: 'inv-dup-newer-noname',
        email: 'STUDENT1@gmail.com',
        display_name: null,
        expires_at: '2026-12-22T00:00:00.000Z',
        accepted_at: null,
        revoked_at: null,
        created_at: '2026-12-05T00:00:00.000Z',
      },
      {
        id: 'inv-corp',
        email: 'guest@google.com',
        display_name: 'Corp Guest',
        expires_at: '2026-12-22T00:00:00.000Z',
        accepted_at: null,
        revoked_at: null,
        created_at: '2026-12-05T00:00:00.000Z',
      },
    ],
    {
      nowMs,
      existingActiveOrPausedEmails: new Set(['activestudent@gmail.com']),
    }
  );

  assert.equal(pending.length, 2);
  assert.deepEqual(pending[0], {
    id: 'inv-dup-newer-noname',
    email: 'student1@gmail.com',
    displayName: 'Student One',
    expiresAt: '2026-12-22T00:00:00.000Z',
    isCorporateEmail: false,
    defaultChecked: true,
  });
  assert.deepEqual(pending[1], {
    id: 'inv-corp',
    email: 'guest@google.com',
    displayName: 'Corp Guest',
    expiresAt: '2026-12-22T00:00:00.000Z',
    isCorporateEmail: true,
    defaultChecked: false,
  });

  const activeStudents = selectActiveStudentsForWelcome([
    {
      id: 'u-shifu',
      email: 'shifu@gmail.com',
      displayName: 'Shifu',
      role: 'ADMIN_SHIFU',
      accountStatus: 'ACTIVE',
      tracks: [],
    },
    {
      id: 'u-paused',
      email: 'paused@gmail.com',
      displayName: 'Paused Student',
      role: 'STUDENT',
      accountStatus: 'PAUSED',
      tracks: ['No Sash'],
    },
    {
      id: 'u-active',
      email: 'ActiveStudent@gmail.com',
      displayName: 'Active Student',
      role: 'STUDENT',
      accountStatus: 'ACTIVE',
      tracks: ['Blue Sash'],
    },
  ]);

  assert.deepEqual(activeStudents, [
    {
      id: 'u-active',
      email: 'activestudent@gmail.com',
      displayName: 'Active Student',
      tracks: ['Blue Sash'],
      isCorporateEmail: false,
      defaultChecked: true,
    },
  ]);
});

test('batch API route and AdminUsersClient wire security guards, audit logs, and UI controls', () => {
  const batchRouteSrc = readFileSync(
    resolve(repoRoot, 'src/app/api/admin/invites/batch/route.ts'),
    'utf8'
  );
  assert.match(batchRouteSrc, /requireShifu\(\)/);
  assert.match(batchRouteSrc, /SKIPPED_ALREADY_USER/);
  assert.match(batchRouteSrc, /sendInviteEmail/);
  assert.match(batchRouteSrc, /sendWelcomeVideoLinkEmail/);
  assert.match(batchRouteSrc, /action:\s*'INVITE_CREATED'/);
  assert.match(batchRouteSrc, /source:\s*'admin_batch'/);
  assert.match(batchRouteSrc, /action:\s*'WELCOME_LINK_EMAILED'/);

  const adminClientSrc = readFileSync(
    resolve(repoRoot, 'src/components/AdminUsersClient.tsx'),
    'utf8'
  );
  assert.match(adminClientSrc, /1-Click Cohort Invite &amp; Welcome Video Dispatch/);
  assert.match(adminClientSrc, /Send Selected Invites & Welcome Links/);
  assert.match(
    adminClientSrc,
    /Corporate email — check to include or replace with personal email/
  );
  assert.match(adminClientSrc, /\/api\/admin\/invites\/batch/);
});
