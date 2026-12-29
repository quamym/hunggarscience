import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const BOOK_JSON = path.join(ROOT, 'src', 'data', 'vol1Book.json');

test('vol1Book.json compiles all 41 sections with verified local WebP assets and bespoke plates', () => {
  assert.ok(fs.existsSync(BOOK_JSON), 'src/data/vol1Book.json must exist');
  const raw = fs.readFileSync(BOOK_JSON, 'utf8');
  const book = JSON.parse(raw) as {
    version: string;
    chapters: Array<{
      tabId: string;
      parentId: string | null;
      isSubtab: boolean;
      title: string;
      audioOverviewId: string | null;
      linkedTechniques: string[];
      blocks: Array<{
        type: string;
        src?: string;
        bespokePlate?: boolean;
        runs?: Array<{ text?: string; tabRef?: string; href?: string }>;
        items?: Array<{ runs?: Array<{ text?: string; tabRef?: string; href?: string }> }>;
        rows?: Array<
          Array<
            Array<{
              runs?: Array<{ text?: string; tabRef?: string; href?: string }>;
              figures?: Array<{ src?: string }>;
            }>
          >
        >;
      }>;
    }>;
  };

  assert.equal(book.chapters.length, 41);
  const tabIds = new Set(book.chapters.map((c) => c.tabId));

  let figureCount = 0;
  let bespokeCount = 0;
  let subtabCount = 0;
  const seenAudioIds = new Set<string>();

  for (const ch of book.chapters) {
    assert.ok(
      ch.parentId === null || (typeof ch.parentId === 'string' && tabIds.has(ch.parentId)),
      `Invalid parentId on ${ch.tabId}: ${String(ch.parentId)}`
    );
    assert.equal(typeof ch.isSubtab, 'boolean', `Missing boolean isSubtab on ${ch.tabId}`);
    assert.equal(
      ch.isSubtab,
      ch.parentId !== null,
      `isSubtab/parentId mismatch on ${ch.tabId}`
    );
    if (ch.isSubtab) subtabCount += 1;

    assert.ok(
      ch.audioOverviewId === null || /^AUDIO_0[1-9]$/.test(ch.audioOverviewId),
      `Invalid audioOverviewId on ${ch.tabId}: ${String(ch.audioOverviewId)}`
    );
    if (ch.audioOverviewId) seenAudioIds.add(ch.audioOverviewId);

    assert.ok(
      Array.isArray(ch.linkedTechniques),
      `Missing linkedTechniques array on ${ch.tabId}`
    );
    for (const code of ch.linkedTechniques) {
      assert.match(
        code,
        /^NS-(0[1-9]|[12]\d|3[0-6])$/,
        `Invalid linkedTechnique ${code} on ${ch.tabId}`
      );
    }

    for (const blk of ch.blocks) {
      if (blk.type === 'heading' || blk.type === 'paragraph') {
        assert.ok(Array.isArray(blk.runs), `Missing runs array in ${ch.tabId}`);
      }
      if (blk.type === 'figure' && blk.src) {
        figureCount += 1;
        if (blk.bespokePlate) bespokeCount += 1;
        const abs = path.join(ROOT, 'protected_media', blk.src.replace(/^\//, ''));
        assert.ok(fs.existsSync(abs), `Missing book figure file: ${abs}`);
        assert.ok(fs.statSync(abs).size > 100, `Empty book figure file: ${abs}`);
      }
      if (blk.runs) {
        for (const r of blk.runs) {
          if (r.tabRef) assert.ok(tabIds.has(r.tabRef), `Broken internal tabRef: ${r.tabRef}`);
        }
      }
      if (blk.items) {
        for (const it of blk.items) {
          assert.ok(Array.isArray(it.runs), `Missing list item runs array in ${ch.tabId}`);
          for (const r of it.runs ?? []) {
            if (r.tabRef) assert.ok(tabIds.has(r.tabRef), `Broken internal tabRef in list: ${r.tabRef}`);
          }
        }
      }
      if (blk.rows) {
        for (const row of blk.rows) {
          for (const cell of row) {
            for (const para of cell) {
              assert.ok(Array.isArray(para.runs), `Missing table para runs array in ${ch.tabId}`);
              for (const fig of para.figures ?? []) {
                if (fig.src) {
                  figureCount += 1;
                  const abs = path.join(ROOT, 'protected_media', fig.src.replace(/^\//, ''));
                  assert.ok(fs.existsSync(abs), `Missing table figure file: ${abs}`);
                }
              }
            }
          }
        }
      }
    }
  }

  assert.ok(subtabCount >= 25, `Expected >=25 subtabs, found ${subtabCount}`);
  assert.equal(seenAudioIds.size, 9, `Expected all 9 AUDIO_01..AUDIO_09 IDs, found ${seenAudioIds.size}`);
  assert.ok(figureCount >= 225, `Expected >=225 figures, found ${figureCount}`);
  assert.equal(bespokeCount, 3, 'Expected 3 bespoke Xuan chapter plates');

  const portraitPath = path.join(ROOT, 'public', 'brand', 'shifu-portrait.jpg');
  assert.ok(fs.existsSync(portraitPath), 'Missing public/brand/shifu-portrait.jpg');

  const exporterSrc = fs.readFileSync(path.join(ROOT, 'scripts', 'exportVol1Book.py'), 'utf8');
  for (const field of ['parentId', 'isSubtab', 'audioOverviewId', 'linkedTechniques']) {
    assert.match(exporterSrc, new RegExp(`"${field}"`), `exportVol1Book.py must emit ${field}`);
  }

  const readerSrc = fs.readFileSync(
    path.join(ROOT, 'src', 'components', 'Vol1BookReaderClient.tsx'),
    'utf8'
  );
  assert.match(readerSrc, /linkedTechniques\s*\?\?\s*\[\]/);
});

test('vol1Book.json satisfies strict SOP-08 Sanctuary Airgap (no internal Google links or Tabletop IDs)', () => {
  const raw = fs.readFileSync(BOOK_JSON, 'utf8');
  assert.equal(/https?:\/\/go\//i.test(raw), false);
  assert.equal(/corp\.google/i.test(raw), false);
  assert.equal(/g\.corp/i.test(raw), false);
  assert.equal(/@google\.com/i.test(raw), false);
  assert.equal(/thorbardin|whitestone|crysania|gnomeflinger|raistlin|dalamar|par-salian|astinus|tasslehoff|fistandantilus|gilthanas|solace/i.test(raw), false);
});
