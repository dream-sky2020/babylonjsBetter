import { regularGrid, type RegularGrid } from './dungeonMapDocument.regular.ts';
import type { IEntityContainer } from '../entity/entity.types.ts';
import type {
  DungeonMapData,
  DungeonMapEdgeEndpoint,
  DungeonMapSharedPointSides,
} from '../map/dungeonMap.types.ts';
import { DungeonMapDocumentQuery, dungeonMapSpatialTargetKey } from './dungeonMapDocument.query.ts';
import {
  DUNGEON_MAP_DIRECTION_ORDER,
  type DungeonMapDocumentV2,
  type DungeonMapSpatialTarget,
} from './dungeonMapDocument.types.ts';

// Only for read-only viewport adapters. Stored documents and exported snapshots stay plain.
const views = new WeakMap<object, {
  regular: RegularGrid; document: DungeonMapDocumentV2; attached: DungeonMapDocumentQuery['indexes']['attached'];
}>();
export const viewportGrid = (map: {tiles: object}) => views.get(map.tiles);

function rows<T>(lazy: boolean, count: number, get: (index: number)=>T): T[] {
  if (!lazy) return Array.from({length:count}, (_,i)=>get(i));
  const cache = new Map<number,T>();
  const index = (k: PropertyKey) => typeof k==='string' && Number.isInteger(+k)
    && +k>=0 && +k<count && String(+k)===k ? +k : -1;
  const target: T[] = [];
  // Setting Array.length to the grid size can allocate a backing store even for holes.
  return new Proxy(target, {
    has: (array,k) => index(k)>=0 || Reflect.has(array,k),
    get(array,k,receiver) {
      if (k==='length') return count;
      const i=index(k);
      if (i<0) return Reflect.get(array,k,receiver);
      const hit=cache.get(i);
      if (hit!==undefined) return hit;
      const row=get(i);
      if (cache.size>=4096) cache.delete(cache.keys().next().value!);
      cache.set(i,row);
      return row;
    },
  });
}

export function viewportLookup<T extends {id:string}>(list: readonly T[] | undefined, index?: (id:string)=>number) {
  if (!index || !list) return new Map((list??[]).map(row=>[row.id,row]));
  return {get:(id:string)=>list[index(id)],has:(id:string)=>index(id)>=0};
}

const materializeContainer = (
  query: DungeonMapDocumentQuery,
  target: DungeonMapSpatialTarget,
): IEntityContainer | undefined => {
  if (!query.indexes.entityIdsBySpatialTarget.has(dungeonMapSpatialTargetKey(target))) return undefined;
  const container = query.getContainerAt(target);
  return container.entities.length > 0 ? container : undefined;
};

/**
 * 为尚未迁移的画布与游戏消费者生成只读旧结构投影。
 * 返回值是派生快照；对它的任何修改都不会写回 V2 文档。
 */
export const projectDungeonMapDocumentToLegacyMap = (
  document: DungeonMapDocumentV2,
  viewport = false,
): DungeonMapData => {
  const query = new DungeonMapDocumentQuery(document);
  const { grid } = document;
  const r = viewport ? regularGrid(grid) : undefined;
  const positionOf = (id:string) => {
    const i = query.indexes.tileIndexById.get(id)!;
    return {x:i%grid.width, y:Math.floor(i/grid.width)};
  };
  const tiles = rows(!!r, r?.count ?? grid.tileIds.length, tileIndex => {
    const tileId=r?.tileId(tileIndex) ?? grid.tileIds[tileIndex];
    const x = tileIndex % grid.width;
    const y = Math.floor(tileIndex / grid.width);
    const edges = Object.fromEntries(DUNGEON_MAP_DIRECTION_ORDER.map((direction, directionIndex) => {
      const sideId = r?.sideId(tileIndex*4+directionIndex) ?? grid.tileSides[tileIndex][directionIndex];
      return [direction, {
        id: sideId,
        coordinates: { type: 'tile-edge' as const, x, y, direction },
        data: materializeContainer(query, { kind: 'side', sideId }),
      }];
    })) as DungeonMapData['tiles'][number]['edges'];
    return {
      x,
      y,
      coordinates: { type: 'tile' as const, x, y },
      edges,
      data: materializeContainer(query, { kind: 'tile', tileId }),
    };
  });

  const sideById = query.indexes.sideById;
  const sharedEdges = rows(!!r, r?.edgeCount ?? grid.edges.length, i => {
    const edge=r?.edge(i) ?? grid.edges[i];
    const sides = edge.sideIds.map((sideId): DungeonMapEdgeEndpoint => {
      const side = sideById.get(sideId)!;
      const position = positionOf(side.tileId)!;
      return { ...position, direction: side.direction };
    }) as [DungeonMapEdgeEndpoint] | [DungeonMapEdgeEndpoint, DungeonMapEdgeEndpoint];
    return {
      id: edge.id,
      sides,
      edge: {
        id: edge.id,
        coordinates: { type: 'shared-edge' as const, sides },
        data: materializeContainer(query, { kind: 'edge', edgeId: edge.id }),
      },
    };
  });

  const sharedPoints = rows(!!r, r?.pointCount ?? grid.points.length, i => {
    const point=r?.point(i) ?? grid.points[i];
    const sides = point.corners.map(({ tileId, corner }) => {
      const position = positionOf(tileId)!;
      return { ...position, corner };
    }) as unknown as DungeonMapSharedPointSides;
    return {
      id: point.id,
      gridX: point.gridX,
      gridY: point.gridY,
      positions: structuredClone(point.positions),
      sides,
      point: {
        id: point.id,
        coordinates: {
          type: 'shared-point' as const,
          gridX: point.gridX,
          gridY: point.gridY,
          positions: structuredClone(point.positions),
        },
        data: materializeContainer(query, { kind: 'point', pointId: point.id }),
      },
    };
  });

  if (r) views.set(tiles,{regular:r,document,attached:query.indexes.attached});
  return {
    id: document.identity.id,
    coordinates: { type: 'map', x: 0, y: 0, width: grid.width, height: grid.height },
    width: grid.width,
    height: grid.height,
    topologyMode: grid.topologyMode,
    tiles,
    sharedEdges,
    sharedPoints,
    data: materializeContainer(query, { kind: 'map' }),
    ...(document.legacy?.markers ? { markers: structuredClone(document.legacy.markers) } : {}),
    ...(document.metadata ? { metadata: structuredClone(document.metadata) } : {}),
  };
};
