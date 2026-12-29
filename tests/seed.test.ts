import test from 'node:test';
import assert from 'node:assert/strict';
import { loadVol1SeedBundle } from '../src/lib/seedLoader.ts';
import { runSeedCurriculum } from '../scripts/seedCurriculum.ts';

test('Vol 1 seed bundle has exact 5 Gates, 30 Lessons, 19 Core Blocks, 36 Techniques, 20 Cantonese cues, 39 Scientist Tributes, 18 Secondary Citations, and 9 Audio Overviews (4h 02m 08s)', () => {
  const bundle = loadVol1SeedBundle();

  assert.equal(bundle.manifest.track.trackId, 'VOL_1_NO_SASH');
  assert.equal(bundle.manifest.gates.length, 5);
  assert.equal(bundle.manifest.lessons.length, 30);
  assert.equal(bundle.manifest.core_blocks.length, 19);
  assert.equal(bundle.techniques.length, 36);
  assert.equal(bundle.cantoneseGlossary.length, 20);
  assert.equal(bundle.scientistTributes.length, 39);
  assert.equal(bundle.secondaryCitations.length, 18);

  // Verify exact sequential NS-01..NS-36 coverage
  const expectedIds = Array.from({ length: 36 }, (_, i) => `NS-${String(i + 1).padStart(2, '0')}`);
  const actualIds = bundle.techniques.map((t) => t.techniqueId);
  assert.deepEqual(actualIds, expectedIds);

  // Verify strict 39-scientist tribute schema, uniqueness, and NS-01..NS-36 referential integrity
  const validTechniqueIds = new Set(expectedIds);
  const seenScientists = new Set<string>();
  const expectedTributeKeys = ['domain', 'linked_techniques', 'qmma_rule', 'scientist'];
  for (const [idx, tribute] of bundle.scientistTributes.entries()) {
    assert.deepEqual(
      Object.keys(tribute).sort(),
      expectedTributeKeys,
      `Tribute[${idx}] must match exact 4-key ScientistTributeEntry schema`,
    );
    assert.equal(typeof tribute.scientist, 'string');
    assert.ok(tribute.scientist.trim().length > 0, `Tribute[${idx}] scientist must be non-empty`);
    assert.ok(!seenScientists.has(tribute.scientist), `Duplicate scientist tribute: ${tribute.scientist}`);
    seenScientists.add(tribute.scientist);

    assert.equal(typeof tribute.domain, 'string');
    assert.ok(tribute.domain.trim().length > 0, `${tribute.scientist} domain must be non-empty`);
    assert.equal(typeof tribute.qmma_rule, 'string');
    assert.ok(tribute.qmma_rule.trim().length > 0, `${tribute.scientist} qmma_rule must be non-empty`);

    assert.ok(
      Array.isArray(tribute.linked_techniques) && tribute.linked_techniques.length > 0,
      `${tribute.scientist} linked_techniques must be a non-empty array`,
    );
    const seenTechs = new Set<string>();
    for (const code of tribute.linked_techniques) {
      assert.ok(
        validTechniqueIds.has(code),
        `${tribute.scientist} references invalid technique code: ${code}`,
      );
      assert.ok(
        !seenTechs.has(code),
        `${tribute.scientist} has duplicate linked_technique: ${code}`,
      );
      seenTechs.add(code);
    }
  }

  // Verify McGill 0-crunch & Rubin Da Sam Sing invariants in seed data
  const techniqueById = new Map(bundle.techniques.map((t) => [t.techniqueId, t]));
  const assignedTechniques = new Set<string>();
  for (const block of bundle.manifest.core_blocks) {
    assert.ok(block.techniques.length > 0, `Core Block ${block.group_id} must list techniques`);
    for (const code of block.techniques) {
      const tech = techniqueById.get(code);
      assert.ok(tech, `Core Block ${block.group_id} references unknown technique: ${code}`);
      assert.equal(
        tech.phaseIndex,
        block.cns_phase,
        `${code} phaseIndex (${tech.phaseIndex}) must match Core Block ${block.group_id} cns_phase (${block.cns_phase})`,
      );
      assert.equal(
        tech.coreEngineGroup,
        block.group_id,
        `${code} coreEngineGroup (${tech.coreEngineGroup}) must match Core Block ${block.group_id}`,
      );
      assert.ok(!assignedTechniques.has(code), `${code} appears in multiple core_blocks`);
      assignedTechniques.add(code);
    }
  }
  assert.equal(assignedTechniques.size, 36, 'All 36 techniques must belong to exactly one core_block');

  for (const tech of bundle.techniques) {
    assert.equal(tech.spinalFlexionCrunch, false, `${tech.techniqueId} must not allow crunches`);
    assert.ok(tech.phaseIndex >= 1 && tech.phaseIndex <= 7);
    assert.ok(tech.cueSummary.length >= 3 && tech.cueSummary.length <= 4, `${tech.techniqueId} needs 3–4 cues (Two-Law V1 cap)`);
    assert.ok(tech.audioRef.overviewId.startsWith('AUDIO_'));
    if (tech.techniqueId === 'NS-33') {
      assert.equal(tech.isDaSamSing, true);
      assert.equal(tech.defaultDaSamSingCycles, 48);
    } else {
      assert.equal(tech.isDaSamSing, false);
    }
  }

  // Verify 9 NotebookLM Audio Overviews totaling 4h 02m 08s (14528s)
  assert.equal(bundle.audioOverviews.overviews.length, 9);
  const expectedOverviewIds = Array.from({ length: 9 }, (_, i) => `AUDIO_${String(i + 1).padStart(2, '0')}`);
  assert.deepEqual(
    bundle.audioOverviews.overviews.map((o) => o.overview_id),
    expectedOverviewIds,
  );
  const sumSec = bundle.audioOverviews.overviews.reduce(
    (sum, o) => sum + o.duration_seconds,
    0,
  );
  assert.equal(sumSec, 14528);
  assert.equal(bundle.audioOverviews.total_duration_seconds, 14528);

  // Verify audio timestamp bounds (< duration_seconds) for all 30 lessons and 36 techniques
  const overviewDurations = new Map(
    bundle.audioOverviews.overviews.map((o) => [o.overview_id, o.duration_seconds]),
  );
  for (const lesson of bundle.manifest.lessons) {
    const dur = overviewDurations.get(lesson.audio_overview_key);
    assert.ok(dur !== undefined, `Lesson ${lesson.lesson_number} unknown audio_overview_key: ${lesson.audio_overview_key}`);
    assert.ok(
      lesson.audio_timestamp_hint_sec >= 0 && lesson.audio_timestamp_hint_sec < dur,
      `Lesson ${lesson.lesson_number} audio_timestamp_hint_sec (${lesson.audio_timestamp_hint_sec}) out of bounds for ${lesson.audio_overview_key} (${dur}s)`,
    );
  }
  for (const tech of bundle.techniques) {
    const dur = overviewDurations.get(tech.audioRef.overviewId);
    assert.ok(dur !== undefined, `${tech.techniqueId} unknown overviewId: ${tech.audioRef.overviewId}`);
    assert.ok(
      tech.audioRef.startSec >= 0 && tech.audioRef.startSec < dur,
      `${tech.techniqueId} audioRef.startSec (${tech.audioRef.startSec}) out of bounds for ${tech.audioRef.overviewId} (${dur}s)`,
    );
    const wulf = tech.cueSummary.find((c) => c.startsWith('Wulf Cue:'));
    assert.ok(wulf, `${tech.techniqueId} missing Wulf Cue`);
    const words = wulf.replace(/^Wulf Cue:\s*/, '').trim().split(/\s+/).filter(Boolean);
    assert.ok(
      words.length <= 10,
      `${tech.techniqueId} Wulf Cue must be <=10 words (got ${words.length}: "${wulf}")`,
    );
  }
});

test('seedCurriculum dry-run executes cleanly without DB credentials', async () => {
  await assert.doesNotReject(async () => {
    await runSeedCurriculum(['--dry-run']);
  });
});
