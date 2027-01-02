import { combinedCorners } from '../dungeon-space/index.ts';
import { readMotion } from '../dungeon-actions/pushMotion.ts';
import type { PushPolicy, PushResponseStrategy } from '../entity/components/spatial-body.component.ts';
import { indexCells, type Coverage } from './spatialCells.ts';
import { regularGrid } from '../map-document/dungeonMapDocument.regular.ts';
import type { DungeonRuntimeMap } from '../dungeon-runtime/dungeonRuntimeMap.ts';
import type { DungeonTraversalActor } from '../dungeon-traversal/dungeonTraversal.ts';
import type { SpatialBodyDefinition } from './dungeonSpatialDefinition.ts';
import type { ISpatialColliderComponent } from '../entity/components/spatial-collider.component.ts';
import type { PlayerGuideDirections, PlayerPushResponse } from '../entity/components/spatial-interaction.component.ts';

export type SpatialPoint = { x: number; y: number };
export type SpatialBody = DungeonTraversalActor & {
  receivedPushStrategy?: PushResponseStrategy;
  pushPolicyOverride?: PushPolicy;
  bodyId: string; entityId: string; mobility: 'fixed' | 'movable'; pushable: boolean;
  facing: string; pose: { x: number; y: number }; logicalPosition: { tileX: number; tileY: number };
  /** Derived presentation only; excluded from occupancy, colliders and saves. */
  presentationOffset?: { x: number; y: number };
  colliderIds: string[]; source: 'map' | 'actor';
  initialTileIndex: number; initialEnabled: boolean;
  onPlayerPush: PlayerPushResponse;
  guideDirections?: PlayerGuideDirections;
  coverage?: Coverage;
  indexedSides?: string[];
  sideDirection?: import('../map/dungeonMap.types.ts').DungeonMapDirection;
  worldPosition?: [number, number, number]; worldRotationY?: number;
};
export type SpatialCollider = ISpatialColliderComponent & { bodyId: string };
export type SpatialState = {
  bodies: Map<string, SpatialBody>; colliders: Map<string, SpatialCollider>;
  bodyIdByEntity: Map<string, string>; bodyIdsBySide: Map<string, Set<string>>;
  bodyIdsByPoint?: Map<string, Set<string>>;
};

/** Populate externally supplied storage once; all query indexes refer to these same records. */
export function installSpatialDefinitions(state: SpatialState, actors: Map<string, DungeonTraversalActor>,
  occupancy: ReadonlyArray<Set<string>>, map: DungeonRuntimeMap, definitions: readonly SpatialBodyDefinition[]) {
  if (!definitions.length) return;
  const entities = new Map(map.document.entities.map(row=>[row.id,row]));
  const {grid} = map.document;
  const indexes = regularGrid(grid)?.indexes;
  const sides = indexes?.sideById ?? new Map(grid.sides.map(row=>[row.id,row]));
  const edges = indexes?.edgeById ?? new Map(grid.edges.map(row=>[row.id,row]));
  const points = indexes?.pointById ?? new Map(grid.points.map(row=>[row.id,row]));
  for (const definition of definitions) {
    if (state.bodies.has(definition.id)) continue;
    const entity = entities.get(definition.entityId)!;
    const anchor = definition.anchor;
    const tile = anchor.kind === 'tile' ? (map.topology.tileIndexById.get(anchor.tileId) ?? -1) : -1;
    const sideIds = anchor.kind === 'side' ? [anchor.sideId] : anchor.kind === 'edge'
      ? edges.get(anchor.edgeId)!.sideIds : [];
    const location = tile >= 0 ? { x: tile % map.width, y: Math.floor(tile / map.width) }
      : sideIds.length ? (() => {
        const side = sides.get(sideIds[0])!;
        const index = (map.topology.tileIndexById.get(side.tileId) ?? -1);
        return { x: index % map.width, y: Math.floor(index / map.width) };
      })() : (() => { const point = points.get(anchor.kind==='point' ? anchor.pointId : '')!;
        return { x: point.gridX - .5, y: point.gridY - .5 }; })();
    const enabled = entity.enabled !== false && definition.initial.enabled !== false && definition.initial.activeByDefault;
    const body: SpatialBody = {
      id: definition.entityId, entityId: definition.entityId, bodyId: definition.id, kind: 'dynamic',
      mobility: definition.initial.mobility, pushable: definition.initial.pushable, pushStrategy: definition.initial.pushStrategy ?? 'top-only',
      receivedPushStrategy: definition.initial.receivedPushStrategy ?? 'inherit',
      pushMotion: readMotion(definition.initial),
      pushPriority: definition.initial.pushPriority ?? 0,
      onPlayerPush: definition.interaction?.enabled === false ? 'block' : definition.interaction?.onPlayerPush ?? 'block',
      guideDirections: definition.interaction?.enabled !== false && definition.interaction?.onPlayerPush === 'guide'
        ? definition.interaction.guideDirections : undefined,
      enabled, initialEnabled: enabled,
      get blocksMovement() { return this.colliderIds.some(id => { const c=state.colliders.get(id);return c?.enabled!==false&&c?.response==='block'; }); },
      set blocksMovement(value) { for(const id of this.colliderIds){const c=state.colliders.get(id);if(c)c.response=value?'block':'trigger';} },
      get openCorners() { return combinedCorners(this.colliderIds.map(id => state.colliders.get(id)!)); },
      movementProfileId: definition.initial.movementProfileId, facing: definition.initial.initialFacing,
      logicalPosition: { tileX: location.x, tileY: location.y }, pose: { ...location },
      get tileIndex() { return tile < 0 && anchor.kind !== 'tile' ? -1 : this.logicalPosition.tileY * map.width + this.logicalPosition.tileX; },
      set tileIndex(index) { this.logicalPosition = { tileX: index < 0 ? -1 : index % map.width, tileY: index < 0 ? -1 : Math.floor(index / map.width) }; },
      initialTileIndex: tile, colliderIds: definition.colliders.map(c => c.id), source: 'map',
      sideDirection: sideIds.length ? sides.get(sideIds[0])!.direction : undefined,
    };
    state.bodies.set(body.bodyId, body); state.bodyIdByEntity.set(body.entityId, body.bodyId);
    actors.set(body.id, body);
    for (const c of definition.colliders) state.colliders.set(c.id, { ...c, openCorners: { ...c.openCorners }, bodyId: body.bodyId });
    if (tile >= 0) indexCells(grid, state, occupancy, body);
    if (anchor.kind === 'point') {
      const byPoint = state.bodyIdsByPoint ??= new Map();
      const ids = byPoint.get(anchor.pointId) ?? new Set<string>();
      ids.add(body.bodyId);
      byPoint.set(anchor.pointId, ids);
    }
    for (const sideId of sideIds) {
      const side = sides.get(sideId)!;
      const index = (map.topology.tileIndexById.get(side.tileId) ?? -1);
      const key = `${index}:${side.direction}`;
      (body.indexedSides ??= []).push(key);
      const ids = state.bodyIdsBySide.get(key) ?? new Set(); ids.add(body.bodyId); state.bodyIdsBySide.set(key, ids);
    }
  }
}

export const spatialBodyFor = (state: SpatialState, entityId: string) => state.bodies.get(state.bodyIdByEntity.get(entityId) ?? entityId);

export const spatialPresentationPose = (body: SpatialBody) => ({
  x: body.pose.x + (body.presentationOffset?.x ?? 0),
  y: body.pose.y + (body.presentationOffset?.y ?? 0),
});
