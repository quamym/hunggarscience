import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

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

test('NavShell and HelpBubble prevent mobile fixed-position clipping while preserving modal accessibility', () => {
  const navShellSrc = readFileSync(resolve(repoRoot, 'src/components/NavShell.tsx'), 'utf8');
  const headerLine = navShellSrc
    .split('\n')
    .find((line) => line.includes('<header'));
  assert.ok(headerLine, 'Expected <header> in NavShell.tsx');
  assert.doesNotMatch(headerLine, /backdrop-blur/, 'Header must not create a fixed containing block via backdrop-blur');

  const helpBubbleSrc = readFileSync(resolve(repoRoot, 'src/components/HelpBubble.tsx'), 'utf8');
  assert.match(helpBubbleSrc, /createPortal\(/);
  assert.match(helpBubbleSrc, /document\.body/);
  assert.match(helpBubbleSrc, /sm:absolute/);
  assert.match(helpBubbleSrc, /dialogRef\.current\?\.contains/);
  assert.match(helpBubbleSrc, /role="dialog"/);
  assert.match(helpBubbleSrc, /Escape/);
});

test('WorkoutPlayerClient wires per-block tracking, swap timer reset, aria-live timer completion, chime toggle, and Pacer labels', () => {
  const playerSrc = readFileSync(
    resolve(repoRoot, 'src/components/WorkoutPlayerClient.tsx'),
    'utf8'
  );

  // Spec 4: per-block completion + swap secondsLeft reset
  assert.match(playerSrc, /completedBlockIds/);
  assert.match(playerSrc, /deriveCompletedPhaseIndices/);
  assert.match(playerSrc, /migrateSavedWorkoutCompletionState/);
  assert.match(playerSrc, /toggleBlockCompletion/);
  assert.match(playerSrc, /togglePhaseCompletion/);
  assert.match(playerSrc, /data\.replacement\?\.targetSeconds/);
  assert.match(playerSrc, /setSecondsLeft\(nextSec\)/);

  // Spec 5: aria-live announcement, optional Web Audio chime, Pause/Show Pacer
  assert.match(playerSrc, /aria-live="polite"/);
  assert.match(playerSrc, /AudioContext/);
  assert.match(playerSrc, /Mute timer completion chime|Enable timer completion chime/);
  assert.match(playerSrc, /'Pause Pacer'/);
  assert.match(playerSrc, /'Show Pacer'/);
  assert.doesNotMatch(playerSrc, /'Mute Pacer'/);
  assert.doesNotMatch(playerSrc, /'Enable Pacer'/);
});

test('Media modals, VisualAidFigure, and AudioMiniPlayer implement keyboard/screen-reader accessibility and SOP-08 airgap', () => {
  const files = [
    'src/components/useModalA11y.ts',
    'src/components/NavShell.tsx',
    'src/components/HelpBubble.tsx',
    'src/components/WorkoutPlayerClient.tsx',
    'src/components/TechniqueBiomechButton.tsx',
    'src/components/TechniqueVisualAidButton.tsx',
    'src/components/VisualAidFigure.tsx',
    'src/components/Vol1BookReaderClient.tsx',
    'src/components/AudioMiniPlayer.tsx',
  ];

  for (const rel of files) {
    const src = readFileSync(resolve(repoRoot, rel), 'utf8');
    for (const pattern of AIRGAP_FORBIDDEN_PATTERNS) {
      assert.doesNotMatch(src, pattern, `Airgap violation in ${rel}: ${pattern}`);
    }
  }

  const hookSrc = readFileSync(resolve(repoRoot, 'src/components/useModalA11y.ts'), 'utf8');
  assert.match(hookSrc, /Escape/);
  assert.match(hookSrc, /previousFocusRef/);
  assert.match(hookSrc, /closeButtonRef/);

  for (const modalFile of [
    'src/components/TechniqueBiomechButton.tsx',
    'src/components/TechniqueVisualAidButton.tsx',
    'src/components/VisualAidFigure.tsx',
    'src/components/Vol1BookReaderClient.tsx',
  ]) {
    const src = readFileSync(resolve(repoRoot, modalFile), 'utf8');
    assert.match(src, /useModalA11y/, `Expected useModalA11y in ${modalFile}`);
    assert.match(src, /ref=\{closeButtonRef\}/, `Expected closeButtonRef in ${modalFile}`);
    assert.match(src, /onClick=\{\(\) => set(Open|LightboxFig)\((false|null)\)\}/);
    assert.match(src, /stopPropagation/);
  }

  // VisualAidFigure merges duplicate Enlarge & image triggers into a single <button>
  const visualAidSrc = readFileSync(resolve(repoRoot, 'src/components/VisualAidFigure.tsx'), 'utf8');
  const openTriggers = visualAidSrc.match(/onClick=\{\(\) => setOpen\(true\)\}/g) ?? [];
  assert.equal(openTriggers.length, 1, 'VisualAidFigure should expose a single modal trigger button');

  const bookSrc = readFileSync(resolve(repoRoot, 'src/components/Vol1BookReaderClient.tsx'), 'utf8');
  const bookZoomTriggers = bookSrc.match(/onClick=\{\(\) => setLightboxFig\(fig\)\}/g) ?? [];
  assert.equal(bookZoomTriggers.length, 1, 'Vol1BookReaderClient figure should expose a single zoom button');

  const audioPlayerSrc = readFileSync(resolve(repoRoot, 'src/components/AudioMiniPlayer.tsx'), 'utf8');
  assert.match(audioPlayerSrc, /type="range"/);
  assert.match(audioPlayerSrc, /aria-label=\{`Seek /);
  assert.match(audioPlayerSrc, /aria-label=\{`Playback speed \$\{speed\}x`\}/);
});
