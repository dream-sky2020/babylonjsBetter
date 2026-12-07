import assert from 'node:assert/strict';
import test from 'node:test';
import { exportMinimapSelection, readMinimapSelection, regionBetween, replaceMinimapRegion, resolveMinimapPasteRegion } from './minimapSelection.ts';

test('reverse drag exports a rectangle inclusive of both endpoints with local row-major indices', () => {
  const region = regionBetween({ x: 4, y: 3 }, { x: 2, y: 2 });
  const exported = exportMinimapSelection(new Set([1, 34, 36, 51, 53]), 16, region);
  assert.deepEqual(exported, {
    format: 'dungeon-minimap-selection', version: 1, origin: { x: 2, y: 2 }, width: 3, height: 2, blockedTiles: [0, 2, 4],
  });
  assert.deepEqual(readMinimapSelection(JSON.stringify(exported)), exported);
});

test('pasting replaces every cell inside the destination and preserves obstacles outside it', () => {
  const exported = exportMinimapSelection(new Set([34, 51]), 16, { x: 2, y: 2, width: 3, height: 2 });
  assert.deepEqual(resolveMinimapPasteRegion(exported, null, 16, 16), { x: 2, y: 2, width: 3, height: 2 });
  const destination = resolveMinimapPasteRegion(exported, { x: 9, y: 4 }, 16, 16);
  const existing = new Set([34, 72, 74, 75, 89, 91, 92]);
  const next = replaceMinimapRegion(existing, 16, destination, exported.blockedTiles);
  assert.deepEqual(next, new Set([34, 72, 73, 90, 92]));
  assert.deepEqual(existing, new Set([34, 72, 74, 75, 89, 91, 92]));
});

test('empty cells round trip and invalid data or out-of-bounds paste is rejected', () => {
  const single = regionBetween({ x: 15, y: 15 }, { x: 15, y: 15 });
  const exported = exportMinimapSelection(new Set(), 16, single);
  assert.deepEqual(replaceMinimapRegion(new Set([0, 255]), 16, single, exported.blockedTiles), new Set([0]));
  assert.throws(() => readMinimapSelection('hello'), /JSON/);
  assert.throws(() => readMinimapSelection(JSON.stringify({ ...exported, blockedTiles: [1] })), /索引无效/);
  assert.throws(() => resolveMinimapPasteRegion({ ...exported, width: 2 }, null, 16, 16), /超出/);
});
