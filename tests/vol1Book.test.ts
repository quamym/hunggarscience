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
      title: string;
      blocks: Array<{
        type: string;
        src?: string;
        bespokePlate?: boolean;
        runs?: Array<{ tabRef?: string; href?: string }>;
        items?: Array<{ runs?: Array<{ tabRef?: string; href?: string }> }>;
        rows?: Array<Array<Array<{ runs?: Array<{ tabRef?: string; href?: string }>; figures?: Array<{ src?: string }> }>>>;
      }>;
    }>;
  };

  assert.equal(book.chapters.length, 41);
  const tabIds = new Set(book.chapters.map((c) => c.tabId));

  let figureCount = 0;
  let bespokeCount = 0;

  for (const ch of book.chapters) {
    for (const blk of ch.blocks) {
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
          for (const r of it.runs ?? []) {
            if (r.tabRef) assert.ok(tabIds.has(r.tabRef), `Broken internal tabRef in list: ${r.tabRef}`);
          }
        }
      }
      if (blk.rows) {
        for (const row of blk.rows) {
          for (const cell of row) {
            for (const para of cell) {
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

  assert.ok(figureCount >= 225, `Expected >=225 figures, found ${figureCount}`);
  assert.equal(bespokeCount, 3, 'Expected 3 bespoke Xuan chapter plates');

  const portraitPath = path.join(ROOT, 'public', 'brand', 'shifu-portrait.jpg');
  assert.ok(fs.existsSync(portraitPath), 'Missing public/brand/shifu-portrait.jpg');
});

test('vol1Book.json satisfies strict SOP-08 Sanctuary Airgap (no internal Google links or Tabletop IDs)', () => {
  const raw = fs.readFileSync(BOOK_JSON, 'utf8');
  assert.equal(/https?:\/\/go\//i.test(raw), false);
  assert.equal(/corp\.google/i.test(raw), false);
  assert.equal(/g\.corp/i.test(raw), false);
  assert.equal(/@google\.com/i.test(raw), false);
  assert.equal(/thorbardin|whitestone|crysania|gnomeflinger|raistlin|dalamar|par-salian|astinus|tasslehoff|fistandantilus|gilthanas|solace/i.test(raw), false);
});
