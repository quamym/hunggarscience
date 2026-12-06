import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { VOL1_DIAGRAM_INDEX, getBiomechDiagramUrl } from '../src/lib/biomechDiagrams.ts';

test('VOL1_DIAGRAM_INDEX covers all NS-01..NS-36 and resolves valid bundle HTML files', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const publicDir = resolve(here, '../public');

  for (let i = 1; i <= 36; i++) {
    const code = `NS-${String(i).padStart(2, '0')}`;
    const entry = VOL1_DIAGRAM_INDEX[code];
    assert.ok(entry, `Missing VOL1_DIAGRAM_INDEX entry for ${code}`);
    assert.equal(getBiomechDiagramUrl(code), `${entry.bundlePath}?tech=${code}`);

    const diskPath = resolve(publicDir, entry.bundlePath.replace(/^\//, ''));
    assert.ok(existsSync(diskPath), `Missing static diagram file on disk: ${diskPath}`);
  }

  assert.equal(getBiomechDiagramUrl('ns-01'), '/diagrams/vol-1/ns01-ns06.html?tech=NS-01');
  assert.equal(getBiomechDiagramUrl('NS-10'), '/diagrams/vol-1/ns07-ns16.html?tech=NS-10');
  assert.equal(getBiomechDiagramUrl('NS-33'), '/diagrams/vol-1/ns17-ns36.html?tech=NS-33');
  assert.equal(getBiomechDiagramUrl('WS-01'), null);
  assert.equal(getBiomechDiagramUrl('NS-99'), null);
});
