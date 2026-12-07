import assert from 'node:assert/strict';
import test from 'node:test';
import { dungeonMinimapTileClips } from '../../../core/dungeon-minimap/dungeonMinimap.ts';
import { buildMinimapTileExamples } from './minimapTileExamples.ts';

test('the gallery covers every distinct center-tile output from the 256 neighborhoods', () => {
  const examples = buildMinimapTileExamples();
  assert.deepEqual(Array.from({ length: 5 }, (_, count) => examples.filter(example => example.cardinalLabels.length === count).length),
    [1, 4, 10, 16, 16]);
  const signatures = new Set(examples.map(example => JSON.stringify(example.clips)));
  assert.equal(signatures.size, 47);
  assert.ok(signatures.has('[]'), 'the fully enclosed tile has no center pixels');

  const neighborIndices = [0, 1, 2, 3, 5, 6, 7, 8];
  for (let mask = 0; mask < 256; mask += 1) {
    const occupancy = new Set([4, ...neighborIndices.filter((_index, bit) => mask & (1 << bit))]);
    assert.ok(signatures.has(JSON.stringify(dungeonMinimapTileClips(1, 1, 3, 3, occupancy))), `Missing mask ${mask}`);
  }
});
