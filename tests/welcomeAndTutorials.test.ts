import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CURRENT_WAIVER_VERSION } from '../src/lib/waivers.ts';
import { shouldRedirectToWelcome, type WelcomeRoutingUser } from '../src/lib/welcomeRouting.ts';
import {
  AUDIO_OVERVIEW_COUNT,
  HELP_BUBBLES,
  TUTORIAL_TRACKS,
  WELCOME_COPY,
} from '../src/lib/tutorialCopy.ts';
import { loadVol1SeedBundle } from '../src/lib/seedLoader.ts';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function makeUser(overrides: Partial<WelcomeRoutingUser> = {}): WelcomeRoutingUser {
  return {
    role: 'STUDENT',
    account_status: 'ACTIVE',
    signed_waiver_version: CURRENT_WAIVER_VERSION,
    has_seen_welcome_video: false,
    welcome_video_seen_at: null,
    ...overrides,
  };
}

test('shouldRedirectToWelcome returns true only for unseen ACTIVE STUDENT with current waiver', () => {
  assert.equal(shouldRedirectToWelcome(makeUser()), true);
  assert.equal(
    shouldRedirectToWelcome(
      makeUser({ has_seen_welcome_video: undefined, welcome_video_seen_at: undefined }),
    ),
    true,
  );
});

test('shouldRedirectToWelcome returns false for seen, Shifu, non-ACTIVE, or missing/stale waiver', () => {
  assert.equal(shouldRedirectToWelcome(null), false);
  assert.equal(shouldRedirectToWelcome(undefined), false);
  assert.equal(shouldRedirectToWelcome(makeUser({ has_seen_welcome_video: true })), false);
  assert.equal(
    shouldRedirectToWelcome(makeUser({ welcome_video_seen_at: '2026-12-06T00:00:00Z' })),
    false,
  );
  assert.equal(shouldRedirectToWelcome(makeUser({ role: 'ADMIN_SHIFU' })), false);

  for (const status of [
    'PAUSED',
    'SUSPENDED',
    'INVITED',
    'ONBOARDING_PENDING',
    'GUARDIAN_PENDING',
  ]) {
    assert.equal(
      shouldRedirectToWelcome(makeUser({ account_status: status })),
      false,
      `Expected false for account_status=${status}`,
    );
  }

  assert.equal(shouldRedirectToWelcome(makeUser({ signed_waiver_version: null })), false);
  assert.equal(shouldRedirectToWelcome(makeUser({ signed_waiver_version: 'v0.9' })), false);
});

test('AUDIO_OVERVIEW_COUNT stays dynamically synced with audio_overviews.json and home page', () => {
  const bundle = loadVol1SeedBundle();
  assert.equal(AUDIO_OVERVIEW_COUNT, bundle.audioOverviews.overviews.length);
  assert.equal(AUDIO_OVERVIEW_COUNT, 9);

  assert.match(WELCOME_COPY.bullets[1].body, new RegExp(`\\b${AUDIO_OVERVIEW_COUNT} chapter audio guides\\b`));
  assert.match(TUTORIAL_TRACKS[1].steps[0].body, new RegExp(`\\b${AUDIO_OVERVIEW_COUNT} chapter audio guides\\b`));
  assert.match(HELP_BUBBLES.navShell.audioMiniPlayer, new RegExp(`\\b${AUDIO_OVERVIEW_COUNT} Vol 1 chapter audio guides\\b`));
  assert.match(HELP_BUBBLES.curriculum.pageHeaderAtlases, new RegExp(`\\b${AUDIO_OVERVIEW_COUNT} NotebookLM chapter audio guides\\b`));

  const homePageSrc = readFileSync(resolve(repoRoot, 'src/app/page.tsx'), 'utf8');
  assert.match(homePageSrc, /AUDIO_OVERVIEW_COUNT/);
  assert.doesNotMatch(homePageSrc, /paired with 7 lock-screen/);
});

test('TUTORIAL_TRACKS defines all 3 tracks with 5 steps each and exact metadata', () => {
  assert.equal(TUTORIAL_TRACKS.length, 3);
  assert.deepEqual(
    TUTORIAL_TRACKS.map((t) => ({ id: t.id, duration: t.durationLabel, count: t.steps.length })),
    [
      { id: 'quick-start', duration: '~90s', count: 5 },
      { id: 'multi-track-spiral', duration: '~2m', count: 5 },
      { id: 'safety-privacy-ask', duration: '~90s', count: 5 },
    ],
  );
  for (const track of TUTORIAL_TRACKS) {
    assert.ok(track.title.length > 0);
    for (const step of track.steps) {
      assert.ok(step.title.trim().length > 0);
      assert.ok(step.body.trim().length > 0);
    }
  }
});

test('HELP_BUBBLES exposes distinct minor, sash, cohort-feed, and ADMIN_SHIFU variants', () => {
  const whiteSashOn = HELP_BUBBLES.today.activeTrackFocus(true);
  const whiteSashOff = HELP_BUBBLES.today.activeTrackFocus(false);
  assert.notEqual(whiteSashOn, whiteSashOff);
  assert.match(whiteSashOn, /30% No Sash \/ 70% White Sash/);

  const minorRoadmap = HELP_BUBBLES.curriculum.higherSashRoadmap(true);
  const adultRoadmap = HELP_BUBBLES.curriculum.higherSashRoadmap(false);
  assert.notEqual(minorRoadmap, adultRoadmap);
  assert.match(minorRoadmap, /Blue Sash stays locked until age 18/);

  const privMinorLocked = HELP_BUBBLES.gateUpload.uploadPrivacy(true, false);
  const privMinorCohort = HELP_BUBBLES.gateUpload.uploadPrivacy(true, true);
  const privAdult = HELP_BUBBLES.gateUpload.uploadPrivacy(false, true);
  assert.equal(new Set([privMinorLocked, privMinorCohort, privAdult]).size, 3);
  assert.match(privMinorLocked, /Under-18/);
  assert.match(privMinorCohort, /Guardian consent allows Shared Cohort Feed/);

  const askMinor = HELP_BUBBLES.askShifu.pageHeader({ isMinor: true, role: 'STUDENT' });
  const askAdult = HELP_BUBBLES.askShifu.pageHeader({ isMinor: false, role: 'STUDENT' });
  const askShifu = HELP_BUBBLES.askShifu.pageHeader({ isMinor: false, role: 'ADMIN_SHIFU' });
  assert.equal(new Set([askMinor, askAdult, askShifu]).size, 3);
  assert.match(askMinor, /guardian-visible/);

  assert.notEqual(
    HELP_BUBBLES.askShifu.questionHistory('STUDENT'),
    HELP_BUBBLES.askShifu.questionHistory('ADMIN_SHIFU'),
  );
});

test('tutorialCopy.ts and UI components uphold SOP-08 airgap (zero corporate or peer-name leaks)', () => {
  const filesToScan = [
    'src/lib/tutorialCopy.ts',
    'src/lib/welcomeRouting.ts',
    'src/lib/welcomeMedia.ts',
    'src/components/HelpBubble.tsx',
    'src/components/WebsiteTourOverlay.tsx',
    'src/components/WelcomeClient.tsx',
    'src/app/app/welcome/page.tsx',
  ];

  const forbiddenPatterns = [
    /@google\.com/i,
    /\bgo\/[a-z0-9_-]+/i,
    /\bb\/\d{5,}/i,
    /\bmoma\b/i,
    /\bgoogle3\b/i,
    /\bcorpagent\b/i,
    /\bdragonlance\b/i,
    /\bliam\b/i,
    /\bzella\b/i,
    /\btimothy\b/i,
  ];

  for (const relPath of filesToScan) {
    const content = readFileSync(resolve(repoRoot, relPath), 'utf8');
    for (const pattern of forbiddenPatterns) {
      assert.doesNotMatch(content, pattern, `Airgap violation in ${relPath}: matched ${pattern}`);
    }
  }
});

test('welcome media fallback, routing enforcement, modal removal, and HelpBubble accessibility stay wired', () => {
  const welcomeMediaSrc = readFileSync(resolve(repoRoot, 'src/lib/welcomeMedia.ts'), 'utf8');
  assert.match(welcomeMediaSrc, /video\/vol-1\/qmma-welcome-intro\.mp4/);
  assert.match(welcomeMediaSrc, /audio\/vol-1\/welcome-intro\.mp3/);
  assert.match(welcomeMediaSrc, /mediaType:\s*'none'/);

  const welcomeApiSrc = readFileSync(
    resolve(repoRoot, 'src/app/api/media/welcome-video/route.ts'),
    'utf8',
  );
  assert.doesNotMatch(welcomeApiSrc, /status:\s*404/);

  const todayPageSrc = readFileSync(resolve(repoRoot, 'src/app/app/today/page.tsx'), 'utf8');
  const waiverIdx = todayPageSrc.indexOf("redirect('/onboarding/waivers')");
  const welcomeIdx = todayPageSrc.indexOf("redirect('/app/welcome')");
  assert.ok(waiverIdx > -1 && welcomeIdx > -1 && waiverIdx < welcomeIdx);

  const todayClientSrc = readFileSync(
    resolve(repoRoot, 'src/components/TodayDashboardClient.tsx'),
    'utf8',
  );
  assert.doesNotMatch(todayClientSrc, /WelcomeVideoModal/);
  assert.equal(existsSync(resolve(repoRoot, 'src/components/WelcomeVideoModal.tsx')), false);

  const helpBubbleSrc = readFileSync(resolve(repoRoot, 'src/components/HelpBubble.tsx'), 'utf8');
  assert.match(helpBubbleSrc, /min-h-\[44px\]/);
  assert.match(helpBubbleSrc, /min-w-\[44px\]/);
  assert.match(helpBubbleSrc, /type="button"/);
  assert.match(helpBubbleSrc, /stopPropagation/);
  assert.match(helpBubbleSrc, /aria-expanded=\{open\}/);
  assert.match(helpBubbleSrc, /Escape/);
  assert.doesNotMatch(helpBubbleSrc, /dangerouslySetInnerHTML/);
});
