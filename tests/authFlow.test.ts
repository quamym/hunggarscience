import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFirstPartyAuthCallbackUrl,
  classifyAuthProviders,
  evaluateAuthLinkRateLimit,
  extractSupabaseUserProviders,
  formatAuthProviderLabel,
  isAllowedAuthOtpType,
  isDuplicateSignUpWithoutIdentity,
  mapAuthErrorMessage,
  normalizeEmail,
  resolveCallbackOtpType,
  sanitizeNextPath,
  type AuthLinkAuditEvent,
} from '../src/lib/authFlowCore.ts';
import {
  buildMagicLinkEmailPayload,
  buildPasswordResetEmailPayload,
} from '../src/lib/emailTemplates.ts';
import {
  createBoundedSupabaseFetch,
  hasSupabaseAuthCookie,
  MIDDLEWARE_AUTH_TIMEOUT_MS,
  runWithTimeout,
  SERVER_AUTH_TIMEOUT_MS,
} from '../src/lib/supabaseFetch.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const AIRGAP_FORBIDDEN_PATTERNS = [
  /@google\.com/i,
  /\bgo\/[a-z0-9_-]+/i,
  /\bb\/\d{5,}/i,
  /\bmoma\b/i,
  /\bgoogle3\b/i,
  /\bcorpagent\b/i,
  /\bdragonlance\b/i,
  /\bflint\b/i,
  /\bcassia\b/i,
  /\bthorbardin\b/i,
  /\braistlin\b/i,
  /\bting-jin\b/i,
  /\bstephen\b/i,
  /\bstepen\b/i,
  /\bboneztr\b/i,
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

test('normalizeEmail trims surrounding whitespace and lowercases email addresses', () => {
  assert.equal(normalizeEmail('  Student.Name@Gmail.COM \n'), 'student.name@gmail.com');
  assert.equal(normalizeEmail(''), '');
});

test('sanitizeNextPath preserves safe relative paths and blocks open redirects', () => {
  assert.equal(sanitizeNextPath('/app/today'), '/app/today');
  assert.equal(sanitizeNextPath('/app/welcome?replay=1'), '/app/welcome?replay=1');
  assert.equal(sanitizeNextPath('/invite/abc123def456'), '/invite/abc123def456');
  assert.equal(sanitizeNextPath('  /admin/users?tab=1#top '), '/admin/users?tab=1#top');

  // Open-redirect attack vectors must fall back cleanly.
  assert.equal(sanitizeNextPath('//evil.example.com/phish'), '/app/today');
  assert.equal(sanitizeNextPath('/\\evil.example.com'), '/app/today');
  assert.equal(sanitizeNextPath('https://evil.example.com/app/today'), '/app/today');
  assert.equal(sanitizeNextPath('javascript:alert(1)'), '/app/today');
  assert.equal(sanitizeNextPath('/app/today\r\nLocation: https://evil.example'), '/app/today');
  assert.equal(sanitizeNextPath(null, '/app/curriculum'), '/app/curriculum');
  assert.equal(sanitizeNextPath('', '//bad-fallback'), '/app/today');
});

test('mapAuthErrorMessage translates Invalid login credentials into actionable Google + link guidance', () => {
  const mapped = mapAuthErrorMessage('Invalid login credentials');
  assert.match(mapped, /Continue with Personal Google/);
  assert.match(mapped, /Email Me a 1-Click Sign-In Link/);
  assert.match(mapped, /Forgot or need to set a password\?/);

  assert.match(mapAuthErrorMessage('Email not confirmed'), /1-Click Sign-In Link/);
  assert.match(mapAuthErrorMessage('Email link is invalid or has expired'), /valid for 1 hour/);
  assert.match(mapAuthErrorMessage('otp_expired'), /valid for 1 hour/);
  assert.match(mapAuthErrorMessage('For security purposes, rate limit exceeded'), /wait a minute/);
  assert.equal(mapAuthErrorMessage('Custom server warning'), 'Custom server warning');
  assert.match(mapAuthErrorMessage(''), /could not be completed/);
});

test('isDuplicateSignUpWithoutIdentity detects Supabase empty-identities anti-enumeration response', () => {
  assert.equal(isDuplicateSignUpWithoutIdentity({ identities: [] }), true);
  assert.equal(isDuplicateSignUpWithoutIdentity({ identities: [{ provider: 'email' }] }), false);
  assert.equal(isDuplicateSignUpWithoutIdentity({ identities: null }), false);
  assert.equal(isDuplicateSignUpWithoutIdentity(null), false);
  assert.equal(isDuplicateSignUpWithoutIdentity(undefined), false);
});

test('OTP type validation and buildFirstPartyAuthCallbackUrl build safe callback URLs', () => {
  assert.equal(isAllowedAuthOtpType('magiclink'), true);
  assert.equal(isAllowedAuthOtpType('recovery'), true);
  assert.equal(isAllowedAuthOtpType('signup'), true);
  assert.equal(isAllowedAuthOtpType('email'), true);
  assert.equal(isAllowedAuthOtpType('invite'), true);
  assert.equal(isAllowedAuthOtpType('sms'), false);
  assert.equal(isAllowedAuthOtpType(null), false);

  assert.equal(resolveCallbackOtpType('signup', 'magiclink'), 'signup');
  assert.equal(resolveCallbackOtpType('recovery', 'recovery'), 'recovery');
  assert.equal(resolveCallbackOtpType('unexpected_type', 'magiclink'), 'magiclink');

  const magicUrl = buildFirstPartyAuthCallbackUrl('https://hunggarscience.com/', {
    tokenHash: 'hash_abc123',
    type: 'magiclink',
    next: '/app/welcome?replay=1',
  });
  assert.equal(
    magicUrl,
    'https://hunggarscience.com/auth/callback?token_hash=hash_abc123&type=magiclink&next=%2Fapp%2Fwelcome%3Freplay%3D1'
  );

  // Recovery links must always target /auth/update-password regardless of next input.
  const recoveryUrl = buildFirstPartyAuthCallbackUrl('https://hunggarscience.com', {
    tokenHash: 'hash_reset789',
    type: 'recovery',
    next: '//evil.example.com',
  });
  assert.equal(
    recoveryUrl,
    'https://hunggarscience.com/auth/callback?token_hash=hash_reset789&type=recovery&next=%2Fauth%2Fupdate-password'
  );

  // Magic links sanitize malicious next paths back to /app/today.
  const sanitizedMagicUrl = buildFirstPartyAuthCallbackUrl('https://hunggarscience.com', {
    tokenHash: 'hash_xyz',
    type: 'magiclink',
    next: '//evil.example.com/steal',
  });
  assert.equal(
    sanitizedMagicUrl,
    'https://hunggarscience.com/auth/callback?token_hash=hash_xyz&type=magiclink&next=%2Fapp%2Ftoday'
  );
});

test('classifyAuthProviders, extractSupabaseUserProviders, and formatAuthProviderLabel handle all shapes', () => {
  assert.equal(classifyAuthProviders(['google']), 'GOOGLE_ONLY');
  assert.equal(classifyAuthProviders(['email']), 'PASSWORD_ONLY');
  assert.equal(classifyAuthProviders(['Google', 'EMAIL']), 'GOOGLE_AND_PASSWORD');
  assert.equal(classifyAuthProviders([]), 'NONE');

  assert.equal(formatAuthProviderLabel('GOOGLE_ONLY'), 'Google');
  assert.equal(formatAuthProviderLabel('PASSWORD_ONLY'), 'Password');
  assert.equal(formatAuthProviderLabel('GOOGLE_AND_PASSWORD'), 'Google + Password');
  assert.equal(formatAuthProviderLabel('NONE'), 'Pending Auth');

  // listUsers shape: providers in app_metadata, empty identities array
  const fromList = extractSupabaseUserProviders({
    app_metadata: { provider: 'google', providers: ['google'] },
    identities: [],
  });
  assert.deepEqual(fromList, ['google']);
  assert.equal(classifyAuthProviders(fromList), 'GOOGLE_ONLY');

  // Dual provider shape
  const dual = extractSupabaseUserProviders({
    app_metadata: { provider: 'google', providers: ['google', 'email'] },
    identities: [{ provider: 'google' }, { provider: 'email' }],
  });
  assert.deepEqual(dual, ['google', 'email']);
  assert.equal(classifyAuthProviders(dual), 'GOOGLE_AND_PASSWORD');
});

test('Magic Link and Password Reset email templates escape HTML and include branded CTAs', () => {
  const magic = buildMagicLinkEmailPayload({
    displayName: 'Alex <Student>',
    actionUrl: 'https://hunggarscience.com/auth/callback?token_hash=abc&type=magiclink&next=%2Fapp%2Ftoday',
  });
  assert.match(magic.subject, /1-Click Sign-In Link/);
  assert.match(magic.html, /Hi Alex &lt;Student&gt;,/);
  assert.equal(magic.html.includes('<Student>'), false);
  assert.match(magic.html, /Sign In to QMMA Portal/);
  assert.match(magic.html, /token_hash=abc&amp;type=magiclink/);
  assert.match(magic.html, /1 hour/);

  const reset = buildPasswordResetEmailPayload({
    displayName: 'Jordan',
    actionUrl: 'https://hunggarscience.com/auth/callback?token_hash=def&type=recovery&next=%2Fauth%2Fupdate-password',
  });
  assert.match(reset.subject, /Set or Reset Your Password/);
  assert.match(reset.html, /Hi Jordan,/);
  assert.match(reset.html, /Set \/ Reset My Password/);
  assert.match(reset.html, /Continue with Personal Google/);
  assert.match(reset.html, /token_hash=def&amp;type=recovery/);
});

test('evaluateAuthLinkRateLimit enforces 15m IP bursts and 60s / 15m per-email SENT cooldowns', () => {
  const nowMs = Date.parse('2026-12-20T01:00:00.000Z');
  const isoAgo = (sec: number) => new Date(nowMs - sec * 1000).toISOString();
  const ipHash = 'ip-hash-1';
  const emailHash = 'email-hash-1';

  // Empty history or 9 IP attempts allowed
  assert.deepEqual(evaluateAuthLinkRateLimit({ events: [], ipHash, emailHash, nowMs }), {
    allowed: true,
  });

  const nineIpEvents: AuthLinkAuditEvent[] = Array.from({ length: 9 }, (_, i) => ({
    action: 'AUTH_LINK_ATTEMPT',
    created_at: isoAgo(60 + i * 30),
    metadata: { ip_hash: ipHash, email_hash: `other-${i}` },
  }));
  assert.deepEqual(
    evaluateAuthLinkRateLimit({ events: nineIpEvents, ipHash, emailHash, nowMs }),
    { allowed: true }
  );

  // 10th IP event in 15m triggers ip_burst with retryAfterSeconds derived from oldest blocking event
  const tenIpEvents: AuthLinkAuditEvent[] = [
    ...nineIpEvents,
    {
      action: 'AUTH_MAGIC_LINK_SENT',
      created_at: isoAgo(600), // 10 min ago -> unlocks in 300s
      metadata: { ip_hash: ipHash, email_hash: 'other-email' },
    },
  ];
  assert.deepEqual(
    evaluateAuthLinkRateLimit({ events: tenIpEvents, ipHash, emailHash, nowMs }),
    { allowed: false, kind: 'ip_burst', retryAfterSeconds: 300 }
  );

  // Stale (>15m) events and unrelated IPs do not trigger ip_burst
  const staleAndOtherIp: AuthLinkAuditEvent[] = [
    ...nineIpEvents,
    {
      action: 'AUTH_LINK_ATTEMPT',
      created_at: isoAgo(15 * 60 + 5),
      metadata: { ip_hash: ipHash, email_hash: 'other-stale' },
    },
    {
      action: 'AUTH_LINK_ATTEMPT',
      created_at: isoAgo(30),
      metadata: { ip_hash: 'different-ip', email_hash: 'other-ip' },
    },
  ];
  assert.deepEqual(
    evaluateAuthLinkRateLimit({ events: staleAndOtherIp, ipHash, emailHash, nowMs }),
    { allowed: true }
  );

  // AUTH_LINK_ATTEMPT alone does NOT trigger email_cooldown; SENT within 60s DOES
  assert.deepEqual(
    evaluateAuthLinkRateLimit({
      events: [
        {
          action: 'AUTH_LINK_ATTEMPT',
          created_at: isoAgo(10),
          metadata: { ip_hash: ipHash, email_hash: emailHash },
        },
      ],
      ipHash,
      emailHash,
      nowMs,
    }),
    { allowed: true }
  );

  assert.deepEqual(
    evaluateAuthLinkRateLimit({
      events: [
        {
          action: 'AUTH_MAGIC_LINK_SENT',
          created_at: isoAgo(15),
          metadata: { ip_hash: 'other-ip', email_hash: emailHash },
        },
      ],
      ipHash,
      emailHash,
      nowMs,
    }),
    { allowed: false, kind: 'email_cooldown', retryAfterSeconds: 45 }
  );

  // 2 SENT >60s ago allowed; 3 SENT in 15m triggers email_cooldown until oldest of 3 exits 15m window
  assert.deepEqual(
    evaluateAuthLinkRateLimit({
      events: [
        {
          action: 'AUTH_MAGIC_LINK_SENT',
          created_at: isoAgo(120),
          metadata: { ip_hash: 'ip-a', email_hash: emailHash },
        },
        {
          action: 'AUTH_RECOVERY_LINK_SENT',
          created_at: isoAgo(300),
          metadata: { ip_hash: 'ip-b', email_hash: emailHash },
        },
      ],
      ipHash,
      emailHash,
      nowMs,
    }),
    { allowed: true }
  );

  assert.deepEqual(
    evaluateAuthLinkRateLimit({
      events: [
        {
          action: 'AUTH_MAGIC_LINK_SENT',
          created_at: isoAgo(120),
          metadata: { ip_hash: 'ip-a', email_hash: emailHash },
        },
        {
          action: 'AUTH_RECOVERY_LINK_SENT',
          created_at: isoAgo(300),
          metadata: { ip_hash: 'ip-b', email_hash: emailHash },
        },
        {
          action: 'AUTH_MAGIC_LINK_SENT',
          created_at: isoAgo(720), // 12m ago -> 180s until 15m window clears
          metadata: { ip_hash: 'ip-c', email_hash: emailHash },
        },
      ],
      ipHash,
      emailHash,
      nowMs,
    }),
    { allowed: false, kind: 'email_cooldown', retryAfterSeconds: 180 }
  );
});

test('Option A auth routes, middleware, UI pages, and Shifu admin console wire all required guards and pass SOP-08 airgap', () => {
  const filesToCheck = [
    'src/lib/authFlowCore.ts',
    'src/lib/emailTemplates.ts',
    'src/lib/email.ts',
    'src/app/login/page.tsx',
    'src/app/auth/callback/route.ts',
    'src/app/auth/update-password/page.tsx',
    'src/app/api/auth/request-link/route.ts',
    'src/app/api/admin/users/[id]/auth-link/route.ts',
    'src/app/api/admin/invites/route.ts',
    'src/app/admin/users/page.tsx',
    'src/components/AdminUsersClient.tsx',
    'src/middleware.ts',
    'src/lib/supabaseFetch.ts',
    'src/lib/supabase/server.ts',
    'src/lib/guards.ts',
    'src/app/api/cron/hourly-sweep/route.ts',
    'vercel.json',
  ];

  const contents = new Map<string, string>();
  for (const rel of filesToCheck) {
    const src = readFileSync(resolve(repoRoot, rel), 'utf8');
    contents.set(rel, src);
    for (const pattern of AIRGAP_FORBIDDEN_PATTERNS) {
      assert.doesNotMatch(src, pattern, `SOP-08 airgap violation in ${rel}: matched ${pattern}`);
    }
  }

  const loginSrc = contents.get('src/app/login/page.tsx')!;
  assert.match(loginSrc, /prompt:\s*'select_account'/);
  assert.match(loginSrc, /Email Me a 1-Click Sign-In Link/);
  assert.match(loginSrc, /Use a password instead \/ Set or reset password/);
  assert.match(loginSrc, /Forgot or need to set a password\?/);
  assert.match(loginSrc, /useState\(false\)/);
  assert.match(loginSrc, /normalizeEmail/);
  assert.match(loginSrc, /mapAuthErrorMessage/);
  assert.match(loginSrc, /isDuplicateSignUpWithoutIdentity/);
  assert.match(loginSrc, /\/api\/auth\/request-link/);
  assert.match(loginSrc, /New Student or Parent\?/);
  assert.match(loginSrc, /bg-xuan-card/);

  const callbackSrc = contents.get('src/app/auth/callback/route.ts')!;
  assert.match(callbackSrc, /verifyOtp/);
  assert.match(callbackSrc, /exchangeCodeForSession/);
  assert.match(callbackSrc, /isAllowedAuthOtpType/);
  assert.match(callbackSrc, /sanitizeNextPath/);
  assert.match(callbackSrc, /\/auth\/update-password/);

  const updatePasswordSrc = contents.get('src/app/auth/update-password/page.tsx')!;
  assert.match(updatePasswordSrc, /supabase\.auth\.updateUser\(\{\s*password\s*\}\)/);
  assert.match(updatePasswordSrc, /Continue with Personal Google/);

  const requestLinkSrc = contents.get('src/app/api/auth/request-link/route.ts')!;
  assert.match(requestLinkSrc, /evaluateAuthLinkRateLimit/);
  assert.match(requestLinkSrc, /hashClientIp/);
  assert.match(requestLinkSrc, /sha256Hex/);
  assert.match(requestLinkSrc, /AUTH_LINK_ATTEMPT/);
  assert.match(requestLinkSrc, /status:\s*429/);
  assert.match(requestLinkSrc, /Retry-After/);
  assert.match(requestLinkSrc, /ip_hash/);
  assert.match(requestLinkSrc, /email_hash/);
  assert.match(requestLinkSrc, /SUSPENDED/);
  assert.match(requestLinkSrc, /isPendingInviteRow/);
  assert.match(requestLinkSrc, /generateLink/);
  assert.match(requestLinkSrc, /AUTH_MAGIC_LINK_SENT/);
  assert.match(requestLinkSrc, /AUTH_RECOVERY_LINK_SENT/);
  assert.doesNotMatch(requestLinkSrc, /console\.(log|error)\([^)]*(hashed_token|actionUrl)/);
  assert.doesNotMatch(requestLinkSrc, /metadata:\s*\{[^}]*(hashed_token|tokenHash|actionUrl)/);

  const adminAuthLinkSrc = contents.get('src/app/api/admin/users/[id]/auth-link/route.ts')!;
  assert.match(adminAuthLinkSrc, /requireShifu\(\)/);
  assert.match(adminAuthLinkSrc, /SHIFU_SENT_MAGIC_LINK/);
  assert.match(adminAuthLinkSrc, /SHIFU_SENT_RECOVERY_LINK/);

  const adminUsersClientSrc = contents.get('src/components/AdminUsersClient.tsx')!;
  assert.match(adminUsersClientSrc, /Send Sign-In Link/);
  assert.match(adminUsersClientSrc, /Send Set-Password Link/);
  assert.match(adminUsersClientSrc, /formatAuthProviderLabel/);

  const middlewareSrc = contents.get('src/middleware.ts')!;
  assert.match(middlewareSrc, /CookieOptions/);
  assert.match(middlewareSrc, /supabase\.auth\.getUser\(\)/);
  assert.match(middlewareSrc, /api\/health/);
  assert.match(middlewareSrc, /api\/cron/);
  assert.match(middlewareSrc, /hasSupabaseAuthCookie/);
  assert.match(middlewareSrc, /createBoundedSupabaseFetch/);
  assert.match(middlewareSrc, /runWithTimeout/);

  const serverSrc = contents.get('src/lib/supabase/server.ts')!;
  assert.match(serverSrc, /createBoundedSupabaseFetch/);

  const guardsSrc = contents.get('src/lib/guards.ts')!;
  assert.match(guardsSrc, /runWithTimeout/);
  assert.match(guardsSrc, /supabase\.auth\.getUser\(\)/);

  const cronRouteSrc = contents.get('src/app/api/cron/hourly-sweep/route.ts')!;
  assert.match(cronRouteSrc, /export async function GET\(/);

  const vercelJson = JSON.parse(contents.get('vercel.json')!) as {
    crons?: Array<{ path?: string; schedule?: string }>;
  };
  assert.deepEqual(vercelJson.crons, [
    { path: '/api/cron/hourly-sweep', schedule: '0 6 * * *' },
  ]);

  const inviteRouteSrc = contents.get('src/app/api/admin/invites/route.ts')!;
  assert.match(inviteRouteSrc, /z\.string\(\)\.trim\(\)\.email\(\)/);
});

test('hasSupabaseAuthCookie detects active session cookies and ignores unrelated or PKCE cookies', () => {
  assert.equal(hasSupabaseAuthCookie([]), false);
  assert.equal(
    hasSupabaseAuthCookie([
      { name: 'sb-xsakkbueocpwclkxmxyk-auth-token-code-verifier', value: 'pkce123' },
      { name: 'theme', value: 'light' },
    ]),
    false
  );
  assert.equal(
    hasSupabaseAuthCookie([{ name: 'sb-xsakkbueocpwclkxmxyk-auth-token', value: '   ' }]),
    false
  );
  assert.equal(
    hasSupabaseAuthCookie([{ name: 'sb-xsakkbueocpwclkxmxyk-auth-token', value: 'base64-abc' }]),
    true
  );
  assert.equal(
    hasSupabaseAuthCookie([{ name: 'sb-xsakkbueocpwclkxmxyk-auth-token.0', value: 'chunk0' }]),
    true
  );
  assert.equal(
    hasSupabaseAuthCookie([{ name: 'sb-refresh-token', value: 'tok' }]),
    true
  );
});

test('createBoundedSupabaseFetch aborts hanging calls, trips circuit breaker on repeated failures, and resets on success', async () => {
  assert.ok(MIDDLEWARE_AUTH_TIMEOUT_MS > 0 && MIDDLEWARE_AUTH_TIMEOUT_MS <= 5000);
  assert.ok(SERVER_AUTH_TIMEOUT_MS > 0 && SERVER_AUTH_TIMEOUT_MS <= 6000);

  // 1. Aborts a hanging fetch within timeoutMs
  let abortedObserved = false;
  const hangingBounded = createBoundedSupabaseFetch({
    timeoutMs: 30,
    baseFetch: (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => {
            abortedObserved = true;
            reject(new Error('aborted by signal'));
          },
          { once: true }
        );
      }),
  });

  await assert.rejects(() => hangingBounded.fetch('https://example.supabase.co/auth/v1/user'), /aborted/);
  assert.equal(abortedObserved, true);
  hangingBounded.cleanup();

  // 2. Stops calling baseFetch after maxConsecutiveFailures consecutive network errors
  let networkCalls = 0;
  const failingBounded = createBoundedSupabaseFetch({
    timeoutMs: 200,
    maxConsecutiveFailures: 2,
    baseFetch: async () => {
      networkCalls += 1;
      throw new TypeError('fetch failed: NXDOMAIN');
    },
  });

  await assert.rejects(() => failingBounded.fetch('https://example.supabase.co/auth/v1/user'));
  await assert.rejects(() => failingBounded.fetch('https://example.supabase.co/auth/v1/user'));
  await assert.rejects(
    () => failingBounded.fetch('https://example.supabase.co/auth/v1/user'),
    /repeated network failures/
  );
  assert.equal(networkCalls, 2);
  failingBounded.cleanup();

  // 3. Resets consecutive failure counter after a successful Response
  let callIndex = 0;
  const recoveringBounded = createBoundedSupabaseFetch({
    timeoutMs: 200,
    maxConsecutiveFailures: 2,
    baseFetch: async () => {
      callIndex += 1;
      if (callIndex === 1 || callIndex === 3) {
        throw new TypeError('transient network error');
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    },
  });

  await assert.rejects(() => recoveringBounded.fetch('https://example.supabase.co/1'));
  const okRes = await recoveringBounded.fetch('https://example.supabase.co/2');
  assert.equal(okRes.status, 200);
  await assert.rejects(() => recoveringBounded.fetch('https://example.supabase.co/3'));
  const okRes2 = await recoveringBounded.fetch('https://example.supabase.co/4');
  assert.equal(okRes2.status, 200);
  assert.equal(callIndex, 4);
  recoveringBounded.cleanup();
});

test('runWithTimeout resolves fast operations and cleanly handles timeouts without unhandled rejections', async () => {
  const fast = await runWithTimeout(async () => 'ok', 200);
  assert.deepEqual(fast, { timedOut: false, value: 'ok' });

  let onTimeoutCalled = false;
  const slow = await runWithTimeout(
    () =>
      new Promise<string>((_resolve, reject) => {
        setTimeout(() => reject(new Error('late rejection after timeout')), 45);
      }),
    15,
    () => {
      onTimeoutCalled = true;
    }
  );
  assert.deepEqual(slow, { timedOut: true });
  assert.equal(onTimeoutCalled, true);
  await new Promise((resolve) => setTimeout(resolve, 60));
});
