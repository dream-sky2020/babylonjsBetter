import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createDungeonRuntimeMap } from '../dungeon-runtime/dungeonRuntimeMap.ts';
import { createDungeonTraversalWorld } from '../dungeon-traversal/index.ts';
import { parseDungeonMapDocumentV3 } from '../map-document/dungeonMapDocument.storageV3.ts';
import { dungeonMinimapTileClips, flipDungeonMinimap, projectDungeonMinimap } from './dungeonMinimap.ts';

function loadMap(name: string) {
  const filename = new URL(`../../config/dungeonMapPresets/${name}.json`, import.meta.url);
  const map = createDungeonRuntimeMap(parseDungeonMapDocumentV3(JSON.parse(readFileSync(filename, 'utf8'))));
  const world = createDungeonTraversalWorld(map);
  return { map, world };
}

test('projects fixed center and full-tile blockers and reflects changes to body and collider state', () => {
  const { map, world } = loadMap('dungeon_art_tuning');
  const center = world.body('art-tile-center')!;
  const full = world.body('art-tile-full')!;
  const stair = world.body('art-stair-guide')!;
  const otherTiles = [center.tileIndex, stair.tileIndex].sort((a, b) => a - b);
  const expected = [...otherTiles, full.tileIndex].sort((a, b) => a - b);
  assert.deepEqual(projectDungeonMinimap(map, world.spatial), { width: 24, height: 24, blockedTiles: expected });
  full.enabled = false;
  assert.deepEqual(projectDungeonMinimap(map, world.spatial).blockedTiles, otherTiles);
  full.enabled = true;
  const collider = world.spatial.colliders.get(full.colliderIds[0])!;
  collider.enabled = false;
  assert.deepEqual(projectDungeonMinimap(map, world.spatial).blockedTiles, otherTiles);
  collider.enabled = true;
  collider.response = 'trigger';
  assert.deepEqual(projectDungeonMinimap(map, world.spatial).blockedTiles, otherTiles);
  collider.response = 'block';
  full.mobility = 'movable';
  assert.deepEqual(projectDungeonMinimap(map, world.spatial).blockedTiles, otherTiles);
  world.spatial.colliders.get(center.colliderIds[0])!.enabled = false;
  assert.deepEqual(projectDungeonMinimap(map, world.spatial).blockedTiles, [stair.tileIndex]);
});

test('the plaza projects current tile anchors even when entity IDs contain old coordinates', () => {
  const { map, world } = loadMap('dungeon_map_2');
  const model = projectDungeonMinimap(map, world.spatial);
  const blocked = new Set(model.blockedTiles);
  const isBlocked = (x: number, y: number) => blocked.has(y * model.width + x);
  assert.equal(blocked.size, 42);
  for (const [x, y] of [[7, 17], [9, 22], [7, 23], [8, 23], [7, 20], [10, 21]]) assert(isBlocked(x, y));
  for (const [x, y] of [[5, 6], [5, 7], [5, 8], [6, 7], [26, 26]]) assert(!isBlocked(x, y));
  assert(isBlocked(11, 5) && isBlocked(11, 8) && isBlocked(16, 5));
  assert(isBlocked(20, 9) && isBlocked(25, 9) && !isBlocked(22, 7));
  assert(isBlocked(15, 12) && isBlocked(17, 12) && !isBlocked(16, 12));
});

test('the atlas uses distinct top, south-facing and joined horizontal tiles', () => {
  const at = (x: number, y: number, tiles: number[]) => dungeonMinimapTileClips(x, y, 3, 3, new Set(tiles));
  const source = (sx: number, sy: number) => ({ sx, sy, width: 16, height: 16, x: 0, y: 0 });
  assert.deepEqual(at(1, 0, [1, 4, 7]), [source(48, 0)]);
  assert.deepEqual(at(1, 1, [1, 4, 7]), [source(48, 16)]);
  assert.deepEqual(at(1, 2, [1, 4, 7]), [source(48, 32)]);
  assert.deepEqual(at(1, 1, [3, 4, 5]), [source(16, 48)]);
  assert.deepEqual(at(1, 1, [4]), [source(48, 48)]);
});

test('concave joins use distinct north and south atlas cuts without adding internal walls', () => {
  const clips = (tiles: number[]) => dungeonMinimapTileClips(1, 1, 3, 3, new Set(tiles));
  assert.deepEqual(clips([1, 3, 4, 5, 7]), [
    { sx: 96, sy: 32, width: 8, height: 2, x: 0, y: 0 },
    { sx: 88, sy: 32, width: 8, height: 2, x: 8, y: 0 },
    { sx: 96, sy: 21, width: 8, height: 11, x: 0, y: 5 },
    { sx: 88, sy: 21, width: 8, height: 11, x: 8, y: 5 },
  ]);
  assert.deepEqual(clips([0, 1, 2, 3, 4, 5, 6, 7, 8]), []);
});

test('flat row-major indices do not connect across the visible left and right edges', () => {
  const clips = dungeonMinimapTileClips(2, 0, 3, 2, new Set([2, 3]));
  assert.deepEqual(clips, [{ sx: 48, sy: 48, width: 16, height: 16, x: 0, y: 0 }]);
});

test('each flip reflects occupied grid coordinates independently without changing the source data', () => {
  const model = { width: 5, height: 3, blockedTiles: [0, 3, 7] };
  const both = { horizontal: true, vertical: true };
  assert.deepEqual(flipDungeonMinimap(model, { horizontal: true, vertical: false }).blockedTiles, [1, 4, 7]);
  assert.deepEqual(flipDungeonMinimap(model, { horizontal: false, vertical: true }).blockedTiles, [7, 10, 13]);
  assert.deepEqual(flipDungeonMinimap(model, both), { width: 5, height: 3, blockedTiles: [7, 11, 14] });
  assert.deepEqual(flipDungeonMinimap(flipDungeonMinimap(model, both), both), model);
  assert.deepEqual(model.blockedTiles, [0, 3, 7]);
});

test('vertical flip selects the atlas piece for the new wall direction', () => {
  const original = { width: 3, height: 3, blockedTiles: [0, 3, 4] };
  const flipped = flipDungeonMinimap(original, { horizontal: false, vertical: true });
  assert.deepEqual(dungeonMinimapTileClips(0, 0, 3, 3, new Set(original.blockedTiles)),
    [{ sx: 48, sy: 0, width: 16, height: 16, x: 0, y: 0 }]);
  assert.deepEqual(dungeonMinimapTileClips(0, 2, 3, 3, new Set(flipped.blockedTiles)),
    [{ sx: 48, sy: 32, width: 16, height: 16, x: 0, y: 0 }]);
});
