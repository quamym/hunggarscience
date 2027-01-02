import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import nextConfig from '../next.config.ts';
import manifest from '../src/app/manifest.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function sourceToRegex(source: string): RegExp {
  if (source === '/:path*') {
    return /^\/.*$/;
  }
  if (source.endsWith('/:path*')) {
    const prefix = source.slice(0, -'/:path*'.length);
    return new RegExp(`^${prefix}(?:/.*)?$`);
  }
  return new RegExp(`^${source}$`);
}

function matcherToRegex(pattern: string): RegExp {
  if (pattern.endsWith('/:path*')) {
    const prefix = pattern.slice(0, -'/:path*'.length);
    return new RegExp(`^${prefix}(?:/.*)?$`);
  }
  return new RegExp(`^${pattern}$`);
}

async function resolveHeadersForPath(pathname: string): Promise<Map<string, string>> {
  const rules = await nextConfig.headers!();
  const resolved = new Map<string, string>();
  for (const rule of rules) {
    if (sourceToRegex(rule.source).test(pathname)) {
      for (const h of rule.headers) {
        resolved.set(h.key, h.value);
      }
    }
  }
  return resolved;
}

function readMiddlewareMatchers(): string[] {
  const src = readFileSync(resolve(repoRoot, 'src/middleware.ts'), 'utf8');
  const match = src.match(/matcher:\s*\[([\s\S]*?)\]/);
  assert.ok(match, 'src/middleware.ts must export config.matcher array');
  const entries = [...match[1].matchAll(/'((?:\\'|[^'])*)'/g)].map((m) =>
    m[1].replace(/\\\\/g, '\\')
  );
  assert.ok(entries.length >= 3, 'matcher must keep default rule plus /diagrams and /book rules');
  return entries;
}

test('next.config.ts disables x-powered-by and enforces hardened header precedence', async () => {
  assert.equal(nextConfig.poweredByHeader, false);

  const root = await resolveHeadersForPath('/');
  assert.equal(root.get('Strict-Transport-Security'), 'max-age=63072000; includeSubDomains');
  assert.equal(root.get('X-Content-Type-Options'), 'nosniff');
  assert.equal(root.get('X-Frame-Options'), 'DENY');
  assert.equal(root.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(root.get('Permissions-Policy'), 'camera=(), microphone=(), geolocation=()');
  assert.equal(root.get('X-Robots-Tag'), 'noindex, nofollow, noarchive');
  assert.ok(root.get('Content-Security-Policy-Report-Only')?.includes("frame-ancestors 'none'"));
  assert.equal(root.get('Content-Security-Policy'), undefined);
  assert.equal(root.get('Cache-Control'), undefined);

  const diagrams = await resolveHeadersForPath('/diagrams/x');
  assert.equal(diagrams.get('Strict-Transport-Security'), 'max-age=63072000; includeSubDomains');
  assert.equal(diagrams.get('Referrer-Policy'), 'strict-origin-when-cross-origin');
  assert.equal(diagrams.get('Permissions-Policy'), 'camera=(), microphone=(), geolocation=()');
  assert.equal(diagrams.get('X-Frame-Options'), 'SAMEORIGIN');
  assert.equal(diagrams.get('Content-Security-Policy'), "frame-ancestors 'self'");
  assert.ok(diagrams.get('Content-Security-Policy-Report-Only')?.includes("frame-ancestors 'self'"));
  assert.equal(diagrams.get('Cache-Control'), 'private, no-store, max-age=0');
  assert.equal(diagrams.get('Pragma'), 'no-cache');

  const book = await resolveHeadersForPath('/book/x');
  assert.equal(book.get('Content-Security-Policy'), undefined);
  assert.ok(book.get('Content-Security-Policy-Report-Only')?.includes("default-src 'self'"));
  assert.equal(book.get('Cache-Control'), 'private, no-store, max-age=0');
  assert.equal(book.get('Pragma'), 'no-cache');

  for (const path of ['/api/workouts/generate', '/api/cron/hourly-sweep', '/app/today', '/admin/queue', '/onboarding/waivers']) {
    const headers = await resolveHeadersForPath(path);
    assert.equal(headers.get('Cache-Control'), 'private, no-store, max-age=0', path);
    assert.equal(headers.get('Pragma'), 'no-cache', path);
    assert.equal(headers.get('Permissions-Policy'), 'camera=(), microphone=(), geolocation=()', path);
    assert.equal(headers.get('Content-Security-Policy'), undefined, path);
    assert.ok(headers.get('Content-Security-Policy-Report-Only'), path);
  }

  for (const path of ['/guardian/tok', '/api/guardian/tok']) {
    const headers = await resolveHeadersForPath(path);
    assert.equal(headers.get('Cache-Control'), 'no-store, max-age=0', path);
    assert.equal(headers.get('Pragma'), 'no-cache', path);
    assert.equal(headers.get('Referrer-Policy'), 'no-referrer', path);
    assert.equal(headers.get('X-Robots-Tag'), 'noindex, nofollow', path);
  }
});

test('src/middleware.ts matcher covers protected /diagrams/* and /book/* asset extensions', () => {
  const regexes = readMiddlewareMatchers().map(matcherToRegex);
  const matchesAny = (pathname: string) => regexes.some((rx) => rx.test(pathname));

  for (const protectedPath of [
    '/diagrams/a.svg',
    '/diagrams/nested/b.png',
    '/diagrams/test',
    '/book/a.pdf',
    '/book/vol1/page.webp',
    '/app/today',
    '/admin/queue',
  ]) {
    assert.equal(matchesAny(protectedPath), true, `Expected middleware to match ${protectedPath}`);
  }

  for (const skippedPath of [
    '/_next/static/chunk.js',
    '/_next/image',
    '/favicon.ico',
    '/api/health',
    '/api/cron/hourly-sweep',
    '/brand/hung-gar-crest.png',
  ]) {
    assert.equal(matchesAny(skippedPath), false, `Expected middleware to skip ${skippedPath}`);
  }
});

test('manifest.ts mirrors public/manifest.json and favicon.ico + layout/home metadata stay aligned', () => {
  const jsonManifest = JSON.parse(readFileSync(resolve(repoRoot, 'public/manifest.json'), 'utf8'));
  assert.deepEqual(manifest(), jsonManifest);

  const faviconPath = resolve(repoRoot, 'public/favicon.ico');
  assert.ok(existsSync(faviconPath), 'public/favicon.ico must exist');
  assert.ok(statSync(faviconPath).size > 1000, 'public/favicon.ico must be non-empty');

  const layoutSrc = readFileSync(resolve(repoRoot, 'src/app/layout.tsx'), 'utf8');
  assert.match(layoutSrc, /card:\s*'summary_large_image'/);
  assert.match(layoutSrc, /images:\s*\['\/brand\/hung-gar-crest\.png'\]/);
  assert.match(layoutSrc, /width:\s*840/);
  assert.match(layoutSrc, /height:\s*428/);

  const homeSrc = readFileSync(resolve(repoRoot, 'src/app/page.tsx'), 'utf8');
  assert.doesNotMatch(homeSrc, /100%\s*(Personal|safe)/i);
  assert.match(homeSrc, /Private &amp; Minor-First/);
  assert.match(homeSrc, /AUDIO_OVERVIEW_COUNT/);
  assert.match(homeSrc, /fetchPriority="high"/);
  assert.match(homeSrc, /width=\{144\}/);
  assert.match(homeSrc, /height=\{144\}/);
  assert.match(homeSrc, /text-\[#8C6B14\]/);
  assert.match(homeSrc, /Not medical advice/i);
});
