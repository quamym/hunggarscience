import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOL1_DIAGRAM_INDEX, getBiomechDiagramUrl } from '../src/lib/biomechDiagrams.ts';
import { resolveProtectedMediaFile } from '../src/lib/protectedMedia.ts';
import { PHASE_VISUALS, TECHNIQUE_VISUALS, getPhaseVisual, getTechniqueVisual } from '../src/lib/techniqueVisuals.ts';

test('VOL1_DIAGRAM_INDEX covers all NS-01..NS-36 and resolves valid bundle HTML files', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const protectedMediaDir = resolve(here, '../protected_media');

  for (let i = 1; i <= 36; i++) {
    const code = `NS-${String(i).padStart(2, '0')}`;
    const entry = VOL1_DIAGRAM_INDEX[code];
    assert.ok(entry, `Missing VOL1_DIAGRAM_INDEX entry for ${code}`);
    assert.equal(getBiomechDiagramUrl(code), `${entry.bundlePath}?tech=${code}`);

    const diskPath = resolve(protectedMediaDir, entry.bundlePath.replace(/^\//, ''));
    assert.ok(existsSync(diskPath), `Missing protected diagram file on disk: ${diskPath}`);
  }

  assert.equal(getBiomechDiagramUrl('ns-01'), '/diagrams/vol-1/ns01-ns06.html?tech=NS-01');
  assert.equal(getBiomechDiagramUrl('NS-10'), '/diagrams/vol-1/ns07-ns16.html?tech=NS-10');
  assert.equal(getBiomechDiagramUrl('NS-33'), '/diagrams/vol-1/ns17-ns36.html?tech=NS-33');
  assert.equal(getBiomechDiagramUrl('WS-01'), null);
  assert.equal(getBiomechDiagramUrl('NS-99'), null);
});

test('PHASE_VISUALS (P1..P7) and TECHNIQUE_VISUALS (NS-01..NS-36) resolve valid Lam Sai Wing ink plates', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const protectedMediaDir = resolve(here, '../protected_media');

  for (const p of [1, 2, 3, 4, 5, 6, 7] as const) {
    const pv = getPhaseVisual(p);
    assert.ok(pv, `Missing Phase ${p} visual`);
    assert.equal(PHASE_VISUALS[p].phaseIndex, p);
    const diskPath = resolve(protectedMediaDir, pv.imageSrc.replace(/^\//, ''));
    assert.ok(existsSync(diskPath), `Missing Phase ${p} WebP plate: ${diskPath}`);
  }

  for (let i = 1; i <= 36; i++) {
    const code = `NS-${String(i).padStart(2, '0')}`;
    const tv = getTechniqueVisual(code);
    assert.ok(tv, `Missing TECHNIQUE_VISUALS entry for ${code}`);
    assert.equal(TECHNIQUE_VISUALS[code].code, code);
    const diskPath = resolve(protectedMediaDir, tv.imageSrc.replace(/^\//, ''));
    assert.ok(existsSync(diskPath), `Missing technique WebP plate for ${code}: ${diskPath}`);
  }
});

test('resolveProtectedMediaFile safely resolves .webp/.html assets and blocks traversal, null bytes, and disallowed extensions', () => {
  const root = '/tmp/qmma-test-root';

  const bookPlate = resolveProtectedMediaFile('book', ['vol-1', 'plate-ch4-strikes-bridges.webp'], root);
  assert.deepEqual(bookPlate, {
    relativePath: 'vol-1/plate-ch4-strikes-bridges.webp',
    absolutePath: '/tmp/qmma-test-root/protected_media/book/vol-1/plate-ch4-strikes-bridges.webp',
    ext: '.webp',
    contentType: 'image/webp',
    isHtml: false,
  });

  const diagramHtml = resolveProtectedMediaFile('diagrams', ['vol-1', 'ns01-ns06.html'], root);
  assert.deepEqual(diagramHtml, {
    relativePath: 'vol-1/ns01-ns06.html',
    absolutePath: '/tmp/qmma-test-root/protected_media/diagrams/vol-1/ns01-ns06.html',
    ext: '.html',
    contentType: 'text/html; charset=utf-8',
    isHtml: true,
  });

  const unsafeInputs: Array<['book' | 'diagrams', string[]]> = [
    ['book', []],
    ['book', ['..', 'package.json']],
    ['book', ['vol-1', '..', '..', 'src', 'lib', 'guards.ts']],
    ['book', ['vol-1', '%2e%2e', 'secret.webp']],
    ['book', ['vol-1', 'sub/file.webp']],
    ['book', ['vol-1', 'sub\\file.webp']],
    ['book', ['vol-1', 'plate.webp\0.png']],
    ['book', ['vol-1', 'plate.webp%00']],
    ['book', ['vol-1', '.hidden.webp']],
    ['diagrams', ['vol-1', 'script.js']],
    ['diagrams', ['vol-1', 'data.json']],
    ['diagrams', ['phases', 'phase-1.png']],
    ['book', ['vol-1', 'README']],
  ];

  for (const [kind, slug] of unsafeInputs) {
    assert.equal(
      resolveProtectedMediaFile(kind, slug, root),
      null,
      `Expected rejection for ${kind}/${slug.join('/')}`
    );
  }

  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const routeSrc = readFileSync(resolve(repoRoot, 'src/lib/protectedMediaRoute.ts'), 'utf8');
  assert.match(routeSrc, /getAuthenticatedProfile/);
  assert.match(routeSrc, /CURRENT_WAIVER_VERSION/);
  assert.match(routeSrc, /no-store, max-age=0/);
  assert.match(routeSrc, /private, max-age=3600/);
  assert.match(routeSrc, /noindex, nofollow/);
  assert.match(routeSrc, /frame-ancestors 'self'/);
});

test('next.config.ts uses valid picomatch catch-all globs for outputFileTracingIncludes', () => {
  const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const nextConfigSrc = readFileSync(resolve(repoRoot, 'next.config.ts'), 'utf8');

  assert.equal(
    nextConfigSrc.includes("'/book/[...slug]'"),
    false,
    'next.config.ts must not use unescaped /book/[...slug] character-class glob'
  );
  assert.equal(
    nextConfigSrc.includes("'/diagrams/[...slug]'"),
    false,
    'next.config.ts must not use unescaped /diagrams/[...slug] character-class glob'
  );
  assert.match(
    nextConfigSrc,
    /'\/book\/\*\*'\s*:\s*\['\.\/protected_media\/book\/\*\*\/\*'\]/,
    'next.config.ts must trace ./protected_media/book/**/* under /book/**'
  );
  assert.match(
    nextConfigSrc,
    /'\/diagrams\/\*\*'\s*:\s*\['\.\/protected_media\/diagrams\/\*\*\/\*'\]/,
    'next.config.ts must trace ./protected_media/diagrams/**/* under /diagrams/**'
  );
});
