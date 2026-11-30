import test from 'node:test';
import assert from 'node:assert/strict';
import { loadVol1SeedBundle } from '../src/lib/seedLoader.ts';
import { runSeedCurriculum } from '../scripts/seedCurriculum.ts';

test('Vol 1 seed bundle has exact 5 Gates, 30 Lessons, 18 Core Blocks, 36 Techniques, 10 Cantonese cues, and 7 Audio Overviews (2h 39m 03s)', () => {
  const bundle = loadVol1SeedBundle();

  assert.equal(bundle.manifest.track.trackId, 'VOL_1_NO_SASH');
  assert.equal(bundle.manifest.gates.length, 5);
  assert.equal(bundle.manifest.lessons.length, 30);
  assert.equal(bundle.manifest.core_blocks.length, 18);
  assert.equal(bundle.techniques.length, 36);
  assert.equal(bundle.cantoneseGlossary.length, 10);
  assert.ok(bundle.scientistTributes.length >= 8);

  // Verify exact sequential NS-01..NS-36 coverage
  const expectedIds = Array.from({ length: 36 }, (_, i) => `NS-${String(i + 1).padStart(2, '0')}`);
  const actualIds = bundle.techniques.map((t) => t.techniqueId);
  assert.deepEqual(actualIds, expectedIds);

  // Verify McGill 0-crunch & Rubin Da Sam Sing invariants in seed data
  for (const tech of bundle.techniques) {
    assert.equal(tech.spinalFlexionCrunch, false, `${tech.techniqueId} must not allow crunches`);
    assert.ok(tech.phaseIndex >= 1 && tech.phaseIndex <= 7);
    assert.ok(tech.cueSummary.length >= 3, `${tech.techniqueId} needs >= 3 cues`);
    assert.ok(tech.audioRef.overviewId.startsWith('AUDIO_'));
    if (tech.techniqueId === 'NS-33') {
      assert.equal(tech.isDaSamSing, true);
      assert.equal(tech.defaultDaSamSingCycles, 48);
    } else {
      assert.equal(tech.isDaSamSing, false);
    }
  }

  // Verify 7 NotebookLM Audio Overviews totaling 2h 39m 03s (9543s)
  assert.equal(bundle.audioOverviews.overviews.length, 7);
  const sumSec = bundle.audioOverviews.overviews.reduce(
    (sum, o) => sum + o.duration_seconds,
    0,
  );
  assert.equal(sumSec, 9543);
  assert.equal(bundle.audioOverviews.total_duration_seconds, 9543);
});

test('seedCurriculum dry-run executes cleanly without DB credentials', async () => {
  await assert.doesNotReject(async () => {
    await runSeedCurriculum(['--dry-run']);
  });
});
