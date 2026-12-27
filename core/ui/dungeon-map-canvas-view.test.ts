import { gridRange, spatialIndex, zoomAt } from './dungeonViewport.ts';
import { createLegacyDungeonMapCanvasView } from './dungeon-map-canvas-view.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { createEntityContainer } from '../entity/entity.utils.ts';
import { createDungeonMapData } from '../map/dungeonMap.create.ts';
import type { DungeonMapPreset } from '../map/dungeonMap.types.ts';
import { migrateDungeonMapToDocumentV2 } from '../map-document/dungeonMapDocument.migrate.ts';
import { projectDungeonMapDocumentToLegacyMap } from '../map-document/dungeonMapDocument.projection.ts';
import { createDungeonMapCanvasView } from './dungeon-map-canvas-view.ts';

const container = (id: string) => createEntityContainer({
  id,
  entityType: 'visual-test',
  components: [{ id: `${id}:visual`, type: 'visual', version: 1 }],
});

test('V2 Canvas 视图直接还原格子、Side、Edge 与 Point 绘制数据', () => {
  const preset: DungeonMapPreset = {
    presetKey: 'canvas-view',
    name: 'Canvas 视图',
    map: createDungeonMapData({
      id: 'map:canvas-view',
      width: 2,
      height: 2,
      mode: 'loop',
      createTileData: ({ x, y }) => container(`tile:${x},${y}`),
      createTileEdgeData: ({ x, y, direction }) => container(`side:${x},${y}:${direction}`),
      createSharedEdgeData: ({ id }) => container(`edge:${id}`),
      createSharedPointData: ({ id }) => container(`point:${id}`),
    }),
  };
  const document = migrateDungeonMapToDocumentV2(preset).document;
  const view = createDungeonMapCanvasView(document);
  const compatibility = projectDungeonMapDocumentToLegacyMap(document);

  assert.deepEqual(view, {
    width: compatibility.width,
    height: compatibility.height,
    tiles: compatibility.tiles,
    sharedEdges: compatibility.sharedEdges,
    sharedPoints: compatibility.sharedPoints,
  });
  assert.ok(view.sharedEdges.some(({ sides }) => sides.length === 2));
  assert.ok(view.sharedPoints.some(({ positions }) => positions.length === 4));
});

test('没有 ECS 数据的空间目标不会制造空容器', () => {
  const preset: DungeonMapPreset = {
    presetKey: 'canvas-empty',
    name: '空 Canvas',
    map: createDungeonMapData({ id: 'map:canvas-empty', width: 1, height: 1 }),
  };
  const view = createDungeonMapCanvasView(migrateDungeonMapToDocumentV2(preset).document);
  assert.equal(view.tiles[0].data, undefined);
  assert.ok(Object.values(view.tiles[0].edges).every(({ data }) => data === undefined));
  assert.ok(view.sharedEdges.every(({ edge }) => edge.data === undefined));
  assert.ok(view.sharedPoints.every(({ point }) => point.data === undefined));
});

test('缩放以鼠标为中心，连续变化仍可逆', () => {
  const initial = { x: 340.5, y: 95, fit: true, scale: 0.03 };
  const camera = zoomAt(initial, -122, 55, 16);
  assert.equal(camera.fit, false);
  assert.ok(Math.abs(camera.x - 122 / camera.scale - (initial.x - 122 / initial.scale)) < 1e-9);
  const back = zoomAt(camera, -122, 55, initial.scale);
  assert.ok(Math.hypot(initial.x - back.x, initial.y - back.y) < 1e-9);
});

test('循环地图的边和角在每个可见位置均可查询，全图范围按真实目标去重', () => {
  const view = createLegacyDungeonMapCanvasView(createDungeonMapData({
    id: 'loop-test', width: 12, height: 12, mode: 'loop',
  }));
  const query = spatialIndex(view);
  const grid = { originX: 8, originY: 8, pitch: 40, cols: 12, rows: 12 };
  const corner = (n: number) => query(gridRange({ left: n, right: n, top: n, bottom: n }, grid));
  const first = corner(4);
  const last = corner(484);
  assert.ok(first.points.some(p => last.points.includes(p)));
  assert.ok(first.edges.length < 12);
  const opposite = query(gridRange({ left: 484, right: 484, top: 20, bottom: 20 }, grid));
  assert.ok(first.edges.some(edge => opposite.edges.includes(edge)));
  const all = query(gridRange({ left: -100, top: -100, right: 600, bottom: 600 }, grid));
  assert.equal(all.points.length, view.sharedPoints.length);
  assert.equal(all.edges.length, view.sharedEdges.length);
  assert.equal(corner(-200).edges.length, 0);
});
