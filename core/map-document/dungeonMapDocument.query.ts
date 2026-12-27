import { regularGrid } from './dungeonMapDocument.regular.ts';
import type { IEntity, IEntityContainer } from '../entity/entity.types.ts';
import type { DungeonMapDirection } from '../map/dungeonMap.types.ts';
import {
  DUNGEON_MAP_DIRECTION_ORDER,
  type DungeonMapDocumentComponent,
  type DungeonMapDocumentEdge,
  type DungeonMapDocumentEntity,
  type DungeonMapDocumentPoint,
  type DungeonMapDocumentSide,
  type DungeonMapDocumentV2,
  type DungeonMapSpatialAttachmentComponent,
  type DungeonMapSpatialTarget,
} from './dungeonMapDocument.types.ts';

export const dungeonMapSpatialTargetKey = (target: DungeonMapSpatialTarget): string => {
  if (target.kind === 'map') return 'map';
  if (target.kind === 'tile') return `tile:${target.tileId}`;
  if (target.kind === 'side') return `side:${target.sideId}`;
  if (target.kind === 'edge') return `edge:${target.edgeId}`;
  return `point:${target.pointId}`;
};

export type DungeonMapDocumentIndexes = {
  entityById: ReadonlyMap<string, DungeonMapDocumentEntity>;
  componentById: ReadonlyMap<string, DungeonMapDocumentComponent>;
  componentsByEntity: ReadonlyMap<string, ReadonlyMap<string, readonly DungeonMapDocumentComponent[]>>;
  entityIdsBySpatialTarget: ReadonlyMap<string, readonly string[]>;
  attachmentRows: ReadonlyMap<string, number | readonly number[]>;
  attached: {tiles: ReadonlySet<number>; edges: ReadonlySet<number>; points: ReadonlySet<number>};
  tileIndexById: ReadonlyMap<string, number>;
  sideById: ReadonlyMap<string, DungeonMapDocumentSide>;
  edgeById: ReadonlyMap<string, DungeonMapDocumentEdge>;
  pointById: ReadonlyMap<string, DungeonMapDocumentPoint>;
};

// Only immutable Store snapshots participate. One cache per Store avoids retaining
// a complete set of derived maps for every undo entry. Mutable imports are always rebuilt.
type IndexCache = { document?: DungeonMapDocumentV2; indexes?: DungeonMapDocumentIndexes };
const snapshots = new WeakMap<DungeonMapDocumentV2, IndexCache>();
export function registerIndexSnapshot(document: DungeonMapDocumentV2, previous?: DungeonMapDocumentV2) {
  snapshots.set(document, (previous && snapshots.get(previous)) || {});
}

function indexAttachments(document: DungeonMapDocumentV2) {
  const regular = regularGrid(document.grid);
  const attached = {tiles:new Set<number>(), edges:new Set<number>(), points:new Set<number>()};
  const entityIdsBySpatialTarget = new Map<string, string[]>();
  const attachmentRows = new Map<string, number | number[]>();
  const rows = (document.components['spatial-attachment'] ?? []) as DungeonMapSpatialAttachmentComponent[];
  rows.forEach(({entityId,targets}, index) => {
    const previous = attachmentRows.get(entityId);
    if (previous === undefined) attachmentRows.set(entityId,index);
    else if (typeof previous === 'number') attachmentRows.set(entityId,[previous,index]);
    else previous.push(index);
    for (const target of targets) {
      const key = dungeonMapSpatialTargetKey(target);
      const ids = entityIdsBySpatialTarget.get(key);
      if (ids) {
        // A validated row has unique targets. Only split rows can repeat an owner.
        if (previous === undefined || !ids.includes(entityId)) ids.push(entityId);
        continue;
      }
      entityIdsBySpatialTarget.set(key,[entityId]);
      if (!regular) continue;
      if (target.kind==='tile') attached.tiles.add(regular.tileIndex(target.tileId));
      if (target.kind==='side') attached.tiles.add(Math.floor(regular.sideIndex(target.sideId)/4));
      if (target.kind==='edge') attached.edges.add(regular.edgeIndex(target.edgeId));
      if (target.kind==='point') attached.points.add(regular.pointIndex(target.pointId));
    }
  });
  return {entityIdsBySpatialTarget, attachmentRows, attached};
}

export function attachmentRow(indexes: DungeonMapDocumentIndexes, rows: DungeonMapSpatialAttachmentComponent[],
  entityId: string, key?: string): number {
  const indices = indexes.attachmentRows.get(entityId);
  if (indices === undefined) return -1;
  const matches = (i: number) => !key || rows[i].targets.some(t=>dungeonMapSpatialTargetKey(t)===key);
  return typeof indices === 'number' ? (matches(indices) ? indices : -1) : indices.find(matches) ?? -1;
}

export const createDungeonMapDocumentIndexes = (
  document: DungeonMapDocumentV2,
): DungeonMapDocumentIndexes => {
  const cache = snapshots.get(document);
  if (cache?.document === document && cache.indexes) return cache.indexes;
  const prev = cache?.document;
  const prior = cache?.indexes;
  const entityById = prior && prev?.entities === document.entities
    ? prior.entityById : new Map(document.entities.map(entity=>[entity.id,entity]));
  const componentById = new Map<string, DungeonMapDocumentComponent>();
  const componentsByEntity = new Map<string, Map<string, DungeonMapDocumentComponent[]>>();
  for (const table of Object.values(document.components)) for (const component of table) {
    componentById.set(component.id, component);
    const tables = componentsByEntity.get(component.entityId) ?? new Map();
    const components = tables.get(component.type) ?? [];
    components.push(component);
    tables.set(component.type, components);
    componentsByEntity.set(component.entityId, tables);
  }
  const sameGrid = prev?.grid === document.grid;
  const spatial = prior && sameGrid && prev?.components['spatial-attachment'] === document.components['spatial-attachment']
    ? prior : indexAttachments(document);
  const indexes: DungeonMapDocumentIndexes = {
    entityById, componentById, componentsByEntity,
    entityIdsBySpatialTarget: spatial.entityIdsBySpatialTarget,
    attached: spatial.attached,
    attachmentRows: spatial.attachmentRows,
    ...(regularGrid(document.grid)?.indexes ?? {
    tileIndexById: new Map(document.grid.tileIds.map((id, index) => [id, index])),
    sideById: new Map(document.grid.sides.map((side) => [side.id, side])),
    edgeById: new Map(document.grid.edges.map((edge) => [edge.id, edge])),
    pointById: new Map(document.grid.points.map((point) => [point.id, point])),
    }),
  };
  if (cache) { cache.document = document; cache.indexes = indexes; }
  return indexes;
};

export class DungeonMapDocumentQuery {
  readonly indexes: DungeonMapDocumentIndexes;
  readonly document: DungeonMapDocumentV2;

  constructor(document: DungeonMapDocumentV2) {
    this.document = document;
    this.indexes = createDungeonMapDocumentIndexes(document);
  }

  getEntity(entityId: string): DungeonMapDocumentEntity | undefined {
    return this.indexes.entityById.get(entityId);
  }

  /** 为 Inspector 生成直接来自标准化 ECS 表的只读实体快照。 */
  getEntitySnapshot(entityId: string): IEntity | undefined {
    const entity = this.getEntity(entityId);
    if (!entity) return undefined;
    const components = [...(this.indexes.componentsByEntity.get(entityId)?.values() ?? [])]
      .flat()
      .filter(({ type }) => type !== 'spatial-attachment')
      .map((source) => {
        const { entityId: ownerId, ...component } = source;
        void ownerId;
        return structuredClone(component);
      });
    return { ...structuredClone(entity), components };
  }

  getComponents<T extends DungeonMapDocumentComponent>(entityId: string, componentType: string): readonly T[] {
    return (this.indexes.componentsByEntity.get(entityId)?.get(componentType) ?? []) as readonly T[];
  }

  getEntitiesAt(target: DungeonMapSpatialTarget): readonly DungeonMapDocumentEntity[] {
    return (this.indexes.entityIdsBySpatialTarget.get(dungeonMapSpatialTargetKey(target)) ?? [])
      .map((entityId) => this.indexes.entityById.get(entityId))
      .filter((entity): entity is DungeonMapDocumentEntity => entity !== undefined);
  }

  getContainerAt(target: DungeonMapSpatialTarget): IEntityContainer {
    return {
      entities: this.getEntitiesAt(target)
        .map(({ id }) => this.getEntitySnapshot(id))
        .filter((entity): entity is IEntity => entity !== undefined),
    };
  }

  getTileIdAt(x: number, y: number): string | undefined {
    if (!Number.isInteger(x) || !Number.isInteger(y)
      || x < 0 || y < 0 || x >= this.document.grid.width || y >= this.document.grid.height) return undefined;
    const {grid} = this.document;
    const i = y * grid.width + x;
    return regularGrid(grid)?.tileId(i) ?? grid.tileIds[i];
  }

  getSide(tileId: string, direction: DungeonMapDirection): DungeonMapDocumentSide | undefined {
    const tileIndex = this.indexes.tileIndexById.get(tileId);
    const directionIndex = DUNGEON_MAP_DIRECTION_ORDER.indexOf(direction);
    if (tileIndex === undefined || directionIndex < 0) return undefined;
    const regular = regularGrid(this.document.grid);
    if (regular) return regular.side(tileIndex*4+directionIndex);
    const sideId = this.document.grid.tileSides[tileIndex]?.[directionIndex];
    return sideId ? this.indexes.sideById.get(sideId) : undefined;
  }

  getEdge(tileId: string, direction: DungeonMapDirection): DungeonMapDocumentEdge | undefined {
    const side = this.getSide(tileId, direction);
    return side ? this.indexes.edgeById.get(side.edgeId) : undefined;
  }

  getNeighborTileId(tileId: string, direction: DungeonMapDirection): string | undefined {
    const regular = regularGrid(this.document.grid);
    if (regular) {
      const i = regular.tileIndex(tileId), d = DUNGEON_MAP_DIRECTION_ORDER.indexOf(direction);
      const n = i < 0 || d < 0 ? -1 : regular.neighbor(i,d);
      return n < 0 ? undefined : regular.tileId(n);
    }
    const side = this.getSide(tileId, direction);
    const edge = side ? this.indexes.edgeById.get(side.edgeId) : undefined;
    if (!side || !edge || edge.sideIds.length !== 2) return undefined;
    const neighborSideId = edge.sideIds[0] === side.id ? edge.sideIds[1] : edge.sideIds[0];
    return this.indexes.sideById.get(neighborSideId)?.tileId;
  }
}
