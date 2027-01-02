import test from 'node:test';
import assert from 'node:assert/strict';
import { createSpatialExampleDocument } from '../../../core/dungeon-spatial/dungeonSpatialExample.ts';
import { mapCells } from './mapCells.ts';

test('地图覆盖预览保留空锚点，逐格提示冲突和拖动越界', () => {
  const doc = createSpatialExampleDocument('swap');
  doc.components['spatial-collider']![0].cells = [
    { x: 1, y: 0 },
    { x: 1, y: 1 },
  ];
  const view = mapCells(doc)!;
  assert.deepEqual(
    view.entries.map((c) => c.tile),
    [17, 24],
  );
  assert.deepEqual(
    view.entries.map((c) => !!c.conflict),
    [true, false],
  );
  assert.ok(view.layout('box', { x: 6, y: 2 }).every((c) => c.outside));
  assert.deepEqual(
    view.layout('box', { x: 1, y: 1 }).map((c) => c.tile),
    [9, 16],
  );
});
