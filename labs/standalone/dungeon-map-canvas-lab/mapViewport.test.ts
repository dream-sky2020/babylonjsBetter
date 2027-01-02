import assert from 'node:assert/strict';
import test from 'node:test';
import { RegularGrid } from '../../../core/map-document/dungeonMapDocument.regular.ts';
import { allCorners } from '../../../core/dungeon-space/dungeonCorners.ts';
import type { DungeonMapDocumentV2 } from '../../../core/map-document/dungeonMapDocument.types.ts';
import { indexViewport, locationPoint } from './mapViewport.ts';

function fixture(grid: RegularGrid): DungeonMapDocumentV2 {
  return {
    schemaVersion: 2,
    identity: { id: 'sample', name: 'Sample', presetKey: 'sample' },
    grid: grid.grid,
    entities: [{ id: 'box', entityType: 'dungeon-agent' }],
    components: {
      'spatial-attachment': [
        {
          id: 'anchor',
          type: 'spatial-attachment',
          version: 1,
          entityId: 'box',
          targets: [{ kind: 'tile', tileId: grid.tileId(0) }],
        },
      ],
      'spatial-collider': [
        {
          id: 'body',
          type: 'spatial-collider',
          version: 1,
          entityId: 'box',
          response: 'block',
          openCorners: allCorners(false),
          cells: [
            { x: 1, y: 0 },
            { x: 0, y: 1 },
          ],
        },
      ],
    },
  };
}
test('a million tiles stay lazy through indexing, edge and point picking and drag', () => {
  const grid = new RegularGrid({ width: 1000, height: 1000, topologyMode: 'bounded' });
  const index = indexViewport(fixture(grid), 0.1, 0.1);
  assert.equal(index.pick({ x: 999, y: 999 }, 'all')?.mode, 'tile');
  assert.equal(index.pick({ x: 999.43, y: 999 }, 'all')?.direction, 'east');
  assert.equal(index.pick({ x: 999.49, y: 999 }, 'all')?.sharedEdgeId, grid.edgeId(grid.edgeFor(999999, 1)));
  assert.equal(index.pick({ x: 999.49, y: 999.49 }, 'all')?.sharedPointId, grid.pointId(grid.corner(999999, 2)));
  assert.equal(index.pick({ x: -1, y: 1 }, 'tile'), undefined);
  const found: string[] = [];
  index.markers({ x: 500, y: 500 }, { x: 900, y: 900 }, (m) => found.push(m.id));
  assert.deepEqual(found, []);
  const marker = index.byId.get('box')!;
  assert.deepEqual(index.destination({ x: 3, y: 4 }, marker, { x: 1, y: 0 }), { x: 2, y: 4, mode: 'tile' });
  assert.equal(index.destination({ x: 999, y: 4 }, marker), undefined);
  assert.equal(grid.materialized.size, 0);
});
test('wrapped shared edges and corners have one identity at each visible copy', () => {
  const grid = new RegularGrid({ width: 4, height: 3, topologyMode: 'loop' });
  const doc = fixture(grid);
  doc.components['spatial-attachment'].push({
    id: 'anchor2',
    type: 'spatial-attachment',
    version: 1,
    entityId: 'box',
    targets: [
      { kind: 'point', pointId: grid.pointId(0) },
      { kind: 'edge', edgeId: grid.edgeId(grid.edgeFor(0, 3)) },
    ],
  });
  const index = indexViewport(doc, 0.15, 0.2);
  const points: string[] = [],
    edges: string[] = [];
  index.markers({ x: -1, y: -1 }, { x: 4, y: 3 }, (m) => {
    const p = locationPoint(m.location, 0.15, 0.2);
    if (m.location.mode === 'point') points.push(index.pick(p, 'all')!.sharedPointId!);
    if (m.location.mode === 'shared') edges.push(index.pick(p, 'all')!.sharedEdgeId!);
  });
  assert.deepEqual(points, Array(4).fill(grid.pointId(0)));
  assert.deepEqual(edges, Array(2).fill(grid.edgeId(grid.edgeFor(0, 3))));
  assert.deepEqual(index.destination({ x: 0, y: 0 }, index.byId.get('box')!, { x: 1, y: 0 }), {
    x: 3,
    y: 0,
    mode: 'tile',
  });
  assert.equal(grid.materialized.size, 0);
});
