import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildFirstPartyAuthCallbackUrl,
  classifyAuthProviders,
  extractSupabaseUserProviders,
  formatAuthProviderLabel,
  isAllowedAuthOtpType,
  isDuplicateSignUpWithoutIdentity,
  mapAuthErrorMessage,
  normalizeEmail,
  resolveCallbackOtpType,
  sanitizeNextPath,
} from '../src/lib/authFlowCore.ts';
import {
  buildMagicLinkEmailPayload,
  buildPasswordResetEmailPayload,
} from '../src/lib/emailTemplates.ts';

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

  const inviteRouteSrc = contents.get('src/app/api/admin/invites/route.ts')!;
  assert.match(inviteRouteSrc, /z\.string\(\)\.trim\(\)\.email\(\)/);
});
