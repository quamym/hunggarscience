import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { formatAssetStatusLabel, loadVol1SeedBundle } from '../src/lib/seedLoader.ts';

const ROOT = process.cwd();
const SEED_DIR = path.join(ROOT, 'seed', 'vol-1-no-sash');
const BOOK_JSON = path.join(ROOT, 'src', 'data', 'vol1Book.json');

const BANNED_ABSOLUTE_SAFETY_RE =
  /100%\s*safe|zero\s+[^.\n]{0,60}\brisk|eliminate\s+(?:dynamic\s+)?(?:ACL|saccadic|fracture)/i;

test('Spec c609b7e6: Corydalis/THP hepatotoxicity gate, <18 supervision & clinician NSAID caveat', () => {
  const bundle = loadVol1SeedBundle();
  const ns36 = bundle.techniques.find((t) => t.techniqueId === 'NS-36');
  assert.ok(ns36);
  const ns36Text = ns36.cueSummary.join(' ');
  assert.match(ns36Text, /Corydalis\/THP/i);
  assert.match(ns36Text, /hepatotoxicity/i);
  assert.match(ns36Text, /external intact skin only/i);
  assert.match(ns36Text, /never ingest/i);
  assert.match(ns36Text, /<18.*adult-supervised/i);
  assert.match(ns36Text, /patch-test/i);
  assert.match(ns36Text, /no self-brewing/i);
  assert.match(ns36Text, /follow physician advice/i);
  assert.doesNotMatch(ns36Text, /zero ice\/NSAIDs/i);

  const s12 = bundle.scientistTributes.find((t) => t.scientist.includes('Dubois'));
  assert.ok(s12);
  assert.match(s12.qmma_rule, /Corydalis\/THP/i);
  assert.match(s12.qmma_rule, /hepatotoxicity/i);
  assert.match(s12.qmma_rule, /<18.*adult-supervised/i);
  assert.match(s12.qmma_rule, /follow physician advice/i);

  const bookRaw = fs.readFileSync(BOOK_JSON, 'utf8');
  assert.match(bookRaw, /Corydalis\/THP \(hepatotoxicity\)/);
  assert.match(bookRaw, /no self-brewing/);
  assert.match(bookRaw, /follow physician advice/);
  assert.doesNotMatch(bookRaw, /zero ice\/NSAIDs/i);
});

test('Spec 54a31206: CI regex gate blocks absolute safety overclaims across all seed JSONs and vol1Book.json', () => {
  const files = [
    path.join(SEED_DIR, 'curriculum.manifest.json'),
    path.join(SEED_DIR, 'techniques.ns01-ns36.json'),
    path.join(SEED_DIR, 'audio_overviews.json'),
    path.join(SEED_DIR, 'cantonese_glossary.json'),
    path.join(SEED_DIR, 'scientist_tributes.json'),
    path.join(SEED_DIR, 'secondary_citations.json'),
    BOOK_JSON,
  ];

  for (const filePath of files) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const match = BANNED_ABSOLUTE_SAFETY_RE.exec(raw);
    assert.equal(
      match,
      null,
      `Banned absolute safety claim found in ${path.basename(filePath)}: ${match?.[0]}`,
    );
  }
});

test('Spec 4912150a: Group 18/19 phase split, NS-35A/B subVariants & Gate 1 <3.0s floor vs <2.5s target', () => {
  const bundle = loadVol1SeedBundle();
  const techById = new Map(bundle.techniques.map((t) => [t.techniqueId, t]));

  const g18 = bundle.manifest.core_blocks.find((b) => b.group_id === 18);
  const g19 = bundle.manifest.core_blocks.find((b) => b.group_id === 19);
  assert.ok(g18 && g19);
  assert.equal(g18.cns_phase, 6);
  assert.deepEqual(g18.techniques, ['NS-33', 'NS-34', 'NS-35']);
  assert.equal(g19.cns_phase, 7);
  assert.deepEqual(g19.techniques, ['NS-23', 'NS-24', 'NS-36']);

  for (const block of bundle.manifest.core_blocks) {
    for (const code of block.techniques) {
      const tech = techById.get(code);
      assert.ok(tech);
      assert.equal(tech.phaseIndex, block.cns_phase);
    }
  }

  const ns35 = techById.get('NS-35');
  assert.ok(ns35?.subVariants && ns35.subVariants.length === 2);
  assert.deepEqual(
    ns35.subVariants.map((v) => ({ id: v.id, parentId: v.parentId })),
    [
      { id: 'NS-35A', parentId: 'NS-35' },
      { id: 'NS-35B', parentId: 'NS-35' },
    ],
  );

  const gate1 = bundle.manifest.gates.find((g) => g.gate_number === 1);
  assert.ok(gate1);
  assert.match(gate1.verification_check, /3\.0s floor/);
  assert.match(gate1.verification_check, /2\.5s mastery target/);

  const ns26 = techById.get('NS-26');
  assert.ok(ns26);
  assert.match(ns26.title, /3\.0s floor/);
  assert.match(ns26.title, /2\.5s mastery target/);

  const audio03 = bundle.audioOverviews.overviews.find((o) => o.overview_id === 'AUDIO_03');
  assert.ok(audio03);
  const standupTopic = audio03.key_timestamps.map((k) => k.topic).join(' ');
  assert.match(standupTopic, /3\.0s floor/);
  assert.match(standupTopic, /2\.5s mastery target/);
});

test('Spec b1819716: S32 discrepancy note, S11/CANT-05 qualifiers, S03 Bischof 2024, NS-18/19 links & 18 secondary citations', () => {
  const bundle = loadVol1SeedBundle();

  const s32 = bundle.scientistTributes.find((t) => t.scientist.includes('Incognito'));
  assert.ok(s32);
  assert.match(s32.qmma_rule, /per published abstract: N=76 total volunteers/);
  assert.match(s32.qmma_rule, /32 experienced >5y, 36 non-athletes/);

  const s11 = bundle.scientistTributes.find((t) => t.scientist.includes('Guadagnoli'));
  assert.ok(s11);
  assert.match(s11.qmma_rule, /task-dependent contextual-interference/i);

  const cant05 = bundle.cantoneseGlossary.find((c) => c.id === 'CANT-05');
  assert.ok(cant05);
  assert.doesNotMatch(cant05.biomechanical_anchor, /<60\s*ms/i);
  assert.match(cant05.biomechanical_anchor, /force-plate epoch/i);

  const s03 = bundle.scientistTributes.find((t) => t.scientist.includes('Baar'));
  assert.ok(s03);
  assert.match(s03.qmma_rule, /Bischof et al\. \(2024\)/);
  assert.match(s03.qmma_rule, /19-RCT/);
  assert.match(s03.qmma_rule, /food-first/i);
  assert.match(s03.qmma_rule, /zero <18 supplement/i);

  const rubin = bundle.scientistTributes.find((t) => t.scientist.includes('Wolff'));
  const mcgill = bundle.scientistTributes.find((t) => t.scientist.includes('McGill'));
  const zatsiorsky = bundle.scientistTributes.find((t) => t.scientist.includes('Zatsiorsky'));
  assert.ok(rubin?.linked_techniques.includes('NS-18'));
  assert.ok(mcgill?.linked_techniques.includes('NS-18'));
  assert.ok(mcgill?.linked_techniques.includes('NS-19'));
  assert.ok(zatsiorsky?.linked_techniques.includes('NS-18'));
  assert.ok(zatsiorsky?.linked_techniques.includes('NS-19'));

  // Every individual authority surname across NS-01..NS-36 resolves to either scientistTributes or secondaryCitations
  const primaryText = bundle.scientistTributes.map((t) => t.scientist).join(' ').toLowerCase();
  const secondarySurnames = new Set(bundle.secondaryCitations.map((c) => c.surname.toLowerCase()));
  assert.equal(bundle.secondaryCitations.length, 18);
  for (const tech of bundle.techniques) {
    for (const auth of tech.authorities ?? []) {
      for (const part of auth.split(/\s*&\s*/).map((s) => s.trim())) {
        const key = part.toLowerCase();
        assert.ok(
          primaryText.includes(key) || secondarySurnames.has(key),
          `Unlinked authority surname "${part}" on ${tech.techniqueId}`,
        );
      }
    }
  }
});

test('Spec 809c8ef9: AUDIO_01 title, welcome video ref, UNSCRIPTED label, <=10w external Wulf cues & 36/36 glossary coverage', () => {
  const bundle = loadVol1SeedBundle();

  const audio01 = bundle.audioOverviews.overviews.find((o) => o.overview_id === 'AUDIO_01');
  assert.ok(audio01);
  assert.equal(
    audio01.key_timestamps[0]?.topic,
    'How Scientific Hung Gar Honors Lineage Without Filler',
  );

  assert.equal(bundle.manifest.track.welcomeVideo, 'video/vol-1/qmma-welcome-intro.mp4');
  assert.equal(formatAssetStatusLabel('UNSCRIPTED'), 'Audio Ready — Video Soon');

  const flaggedIds = ['NS-01', 'NS-04', 'NS-05', 'NS-13', 'NS-14', 'NS-15', 'NS-17', 'NS-29', 'NS-30', 'NS-32'];
  const internalWordRe = /\b(your|eyes|chest|heel|shoe|chin|shoulder|elbow|wrist|nose-line)\b/i;
  for (const id of flaggedIds) {
    const tech = bundle.techniques.find((t) => t.techniqueId === id);
    assert.ok(tech, `Missing ${id}`);
    const wulf = tech.cueSummary.find((c) => c.startsWith('Wulf Cue:'));
    assert.ok(wulf, `Missing Wulf Cue on ${id}`);
    const body = wulf.replace(/^Wulf Cue:\s*/, '').trim();
    const words = body.split(/\s+/).filter(Boolean);
    assert.ok(words.length <= 10, `${id} Wulf Cue > 10w: "${body}"`);
    assert.doesNotMatch(body, internalWordRe, `${id} Wulf Cue retains internal word: "${body}"`);
    assert.doesNotMatch(body, /[;,]/, `${id} Wulf Cue must be single-clause: "${body}"`);
  }

  assert.equal(bundle.cantoneseGlossary.length, 20);
  const covered = new Set<string>();
  const techById = new Map(bundle.techniques.map((t) => [t.techniqueId, t]));
  for (const entry of bundle.cantoneseGlossary) {
    for (const code of entry.linked_techniques) {
      covered.add(code);
    }
    if (Number(entry.id.replace('CANT-', '')) >= 11) {
      assert.equal(entry.linked_techniques.length, 1);
      const tech = techById.get(entry.linked_techniques[0]);
      assert.ok(tech);
      assert.equal(entry.term, tech.cantoneseTerm, `${entry.id} term mismatch`);
      assert.equal(entry.hanzi, tech.hanzi, `${entry.id} hanzi mismatch`);
      assert.equal(entry.phonetic, tech.cantonesePhonetic, `${entry.id} phonetic mismatch`);
    }
  }
  assert.equal(covered.size, 36, `Expected 36/36 glossary coverage, got ${covered.size}/36`);
});
