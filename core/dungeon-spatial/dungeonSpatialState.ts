import { occupy } from './sparseBuckets.ts';
import { regularGrid } from '../map-document/dungeonMapDocument.regular.ts';
import type { DungeonRuntimeMap } from '../dungeon-runtime/dungeonRuntimeMap.ts';
import type { DungeonTraversalActor } from '../dungeon-traversal/dungeonTraversal.ts';
import type { SpatialBodyDefinition } from './dungeonSpatialDefinition.ts';
import type { ISpatialColliderComponent } from '../entity/components/spatial-collider.component.ts';
import type { PlayerGuideDirections, PlayerPushResponse } from '../entity/components/spatial-interaction.component.ts';

export type SpatialBody = DungeonTraversalActor & {
  bodyId: string; entityId: string; mobility: 'fixed' | 'movable'; pushable: boolean;
  facing: string; pose: { x: number; y: number }; logicalPosition: { tileX: number; tileY: number };
  /** Derived presentation only; excluded from occupancy, colliders and saves. */
  presentationOffset?: { x: number; y: number };
  colliderIds: string[]; source: 'map' | 'actor';
  initialTileIndex: number; initialEnabled: boolean;
  onPlayerPush: PlayerPushResponse;
  guideDirections?: PlayerGuideDirections;
  indexedSides?: string[];
  boundaries?: { ax: number; ay: number; bx: number; by: number }[];
  worldPosition?: [number, number, number]; worldRotationY?: number;
};
export type SpatialCollider = ISpatialColliderComponent & { bodyId: string };
export type CellKey = number | string;
export type SpatialState = {
  bodies: Map<string, SpatialBody>; colliders: Map<string, SpatialCollider>;
  bodyIdByEntity: Map<string, string>; bodyIdsBySide: Map<string, Set<string>>;
  bodyIdsByCell?: Map<CellKey, Set<string>>; cellsByBody?: Map<string, CellKey[]>;
  width?: number; height?: number; wrapX?: boolean; wrapY?: boolean;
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
      onPlayerPush: definition.interaction?.enabled === false ? 'block' : definition.interaction?.onPlayerPush ?? 'block',
      guideDirections: definition.interaction?.enabled !== false && definition.interaction?.onPlayerPush === 'guide'
        ? definition.interaction.guideDirections : undefined,
      enabled, initialEnabled: enabled,
      get blocksMovement() { return this.colliderIds.some(id => { const c=state.colliders.get(id);return c?.enabled!==false&&c?.response==='block'; }); },
      set blocksMovement(value) { for(const id of this.colliderIds){const c=state.colliders.get(id);if(c)c.response=value?'block':'trigger';} },
      spatialFootprint: definition.colliders.some(c => c.enabled !== false && c.response === 'block' && c.footprint === 'full-tile') ? 'full-tile' : 'center',
      movementProfileId: definition.initial.movementProfileId, facing: definition.initial.initialFacing,
      logicalPosition: { tileX: location.x, tileY: location.y }, pose: { ...location },
      get tileIndex() { return tile < 0 && anchor.kind !== 'tile' ? -1 : this.logicalPosition.tileY * map.width + this.logicalPosition.tileX; },
      set tileIndex(index) { this.logicalPosition = { tileX: index < 0 ? -1 : index % map.width, tileY: index < 0 ? -1 : Math.floor(index / map.width) }; },
      initialTileIndex: tile, colliderIds: definition.colliders.map(c => c.id), source: 'map',
      boundaries: sideIds.map(sideId => {
        const side = sides.get(sideId)!;
        const index = (map.topology.tileIndexById.get(side.tileId) ?? -1), x = index % map.width, y = Math.floor(index / map.width);
        return side.direction === 'north' ? { ax: x-.5, ay: y-.5, bx: x+.5, by: y-.5 }
          : side.direction === 'south' ? { ax: x-.5, ay: y+.5, bx: x+.5, by: y+.5 }
          : side.direction === 'west' ? { ax: x-.5, ay: y-.5, bx: x-.5, by: y+.5 }
          : { ax: x+.5, ay: y-.5, bx: x+.5, by: y+.5 };
      }),
    };
    state.bodies.set(body.bodyId, body); state.bodyIdByEntity.set(body.entityId, body.bodyId);
    actors.set(body.id, body); if (tile >= 0) occupy(occupancy,tile,body.id);
    for (const c of definition.colliders) state.colliders.set(c.id, { ...c, bodyId: body.bodyId });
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
