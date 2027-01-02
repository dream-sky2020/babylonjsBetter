import { blocksCell, cellConflict, indexCells, projectCells, solidCell, type CoveredCell } from './spatialCells.ts';
import { offsetTile } from '../dungeon-space/dungeonCells.ts';
import { getDungeonMovementDirectionVector } from '../dungeon-movement/dungeonMovement.direction.ts';
import { AGENT_COLLISION_LAYER, PLAYER_COLLISION_LAYER, DEFAULT_COLLISION_LAYER, shouldBodiesBlock, shouldCollidersCollide } from './dungeonCollisionFilter.ts';
import { sparseOccupants, sparseReservations, reserve, release, peekBucket, validSlot } from './sparseBuckets.ts';
import { regularGrid } from '../map-document/dungeonMapDocument.regular.ts';
import type { DungeonObstacleBinding } from '../dungeon-obstacle/dungeonObstacle.ts';
import { installSpatialDefinitions, spatialBodyFor, type SpatialState, type SpatialBody } from '../dungeon-spatial/dungeonSpatialState.ts';
import type { DungeonRuntimeMap } from '../dungeon-runtime/dungeonRuntimeMap.ts';
import { DUNGEON_MAP_DIRECTION_ORDER } from '../map-document/index.ts';
import type { DungeonMapDirection } from '../map/index.ts';
import { allCorners, CORNERS, type DungeonCorner, type OpenCorners } from '../dungeon-space/index.ts';
import {
  getDungeonDiagonalCornerIndex, getDungeonDiagonalAxes,
  getDungeonMovementDirectionsForMode,
  isDungeonDiagonalDirection,
  resolveDungeonMovementProfile,
  type DungeonMovementDirection,
} from '../dungeon-movement/dungeonMovement.direction.ts';

export const DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID = '$dungeon-player';

export type DungeonTraversalActor = {
  id: string;
  kind: 'player' | 'agent' | 'dynamic';
  /** -1 represents an explicitly allowed off-map actor with no tile occupancy. */
  tileIndex: number;
  enabled: boolean;
  blocksMovement: boolean;
  stackPriority?: number;
  pushMotion?: import('../dungeon-actions/pushMotion.ts').PushMotion;
  pushPriority?: number;
  pushStrategy?: import('../entity/components/spatial-body.component.ts').PushStrategy;
  collisionLayer?: number;
  collisionMask?: number;
  /** 旧调用方缺省按 center；整格 Actor 还会阻挡侧邻格的斜向切角。 */
  openCorners?: OpenCorners;
  movementProfileId: string;
};

/** 离散的通行状态变化；连续的显示位置不属于此通知。 */
export type DungeonTraversalChange = Readonly<{
  kind: 'actor-registered' | 'actor-unregistered' | 'actor-moved' | 'actor-profile-changed'
    | 'path-reservations-changed' | 'obstacle-state-changed';
  actorId?: string;
  requestId?: string;
  obstacleId?: string;
  fromTileIndex?: number;
  toTileIndex?: number;
  tileIndices?: readonly number[];
}>;

export type DungeonTraversalBlockedReason =
  | 'direction-not-supported'
  | 'map-boundary'
  | 'movement-obstacle'
  | 'corner-blocked'
  | 'occupied';

export type DungeonTraversalInspection = Readonly<{
  toTileIndex?: number;
  blockedReason?: DungeonTraversalBlockedReason;
  blockingEntityIds: readonly string[];
}>;

export type DungeonTraversalInspectionOptions = Readonly<{
  /** Passive displacement may use a direction unavailable to voluntary movement; collision rules still apply. */
  ignoreDirectionMode?: boolean;
  ignoreBodyIds?: readonly string[];
  ignoreDynamicOccupancy?: boolean;
  allowOccupiedTileIndex?: number;
  checkStaticObstacles?: boolean;
  /** 仅供斜向分解检查使用：最终目标格索引。 */
  diagonalTargetTileIndex?: number;
  sideCorner?: DungeonCorner;
  movingCell?: CoveredCell;
  /** 是否让侧邻格中的 Actor 参与切角检查。 */
  checkDiagonalCornerOccupancy?: boolean;
}>;

export type DungeonDirectionalTraversalInspection = Readonly<{
  direction: DungeonMovementDirection;
  requestedSteps: number;
  traversedSteps: number;
  /** 包含起点以及每个成功通过的格子。 */
  tileIndices: readonly number[];
  blockedReason?: DungeonTraversalBlockedReason;
  blockingEntityIds: readonly string[];
}>;

export type DungeonTraversalStorage = {
  actors: Map<string, DungeonTraversalActor>;
  bodies?: SpatialState['bodies']; colliders?: SpatialState['colliders'];
  bodyIdByEntity?: SpatialState['bodyIdByEntity']; bodyIdsBySide?: SpatialState['bodyIdsBySide'];

  occupantIdsByTile: ReadonlyArray<Set<string>>;
  pathReservationsByTile: ReadonlyArray<Map<string, number>>;
  pathReservationTileIndicesByActor: Map<string, Set<number>>;
};

/** Enabled occupants from bottom to top. Equal priorities use stable entity ID order. */
export function getDungeonStackAt(
  world: Pick<DungeonTraversalStorage, 'actors' | 'occupantIdsByTile'>, tileIndex: number,
): string[] {
  const ids = peekBucket(world.occupantIdsByTile, tileIndex);
  if (!ids) return [];
  const entries: DungeonTraversalActor[] = [];
  for (const id of ids) {
    const actor = world.actors.get(id);
    if (actor?.enabled) entries.push(actor);
  }
  entries.sort((a, b) => (a.stackPriority ?? 0) - (b.stackPriority ?? 0)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return entries.map(actor => actor.id);
}

export class DungeonSpatialWorld {
  getStackAt(tileIndex: number) { return getDungeonStackAt(this, tileIndex); }

  readonly map: DungeonRuntimeMap;
  readonly obstacles: readonly DungeonObstacleBinding[];
  private readonly obstacleBindingByEntity: Map<string, DungeonObstacleBinding>;
  obstacleStates: ReadonlyMap<string, boolean>;
  readonly spatial: SpatialState;
  /** Legacy descriptor view backed by the unified index, not another obstacle world. */
  readonly obstacleIndex: { findTile(x: number, y: number): DungeonObstacleBinding[]; findStep(from: {tileX:number;tileY:number}, to: {tileX:number;tileY:number}, direction: DungeonMapDirection): DungeonObstacleBinding[] };
  body(entityId: string) { return spatialBodyFor(this.spatial, entityId); }
  private readonly characterEntityIds: ReadonlySet<string>;

  isCharacter(entityId: string): boolean {
    const body = this.body(entityId);
    return !!body && (body.kind === 'player' || body.kind === 'agent'
      || this.characterEntityIds.has(entityId));
  }

  cellsAt(actorId: string, anchor: number) {
    const body = this.body(actorId);
    if (!body) return new Map<number, CoveredCell>();
    if (body.tileIndex === anchor && body.coverage) return body.coverage;
    return projectCells(this.map.document.grid, this.spatial, body, anchor);
  }

  reservedTiles(actorId: string, anchor: number) {
    return [...this.cellsAt(actorId, anchor).values()].filter(solidCell).map(c => c.tile);
  }

  getOccupiedTiles(actorId: string): number[] {
    return [...(this.body(actorId)?.coverage?.keys() ?? [])];
  }

  reindex(body: SpatialBody) {
    indexCells(this.map.document.grid, this.spatial, this.occupantIdsByTile, body);
  }

  landingBlockers(tile: number, actorId: string): string[] {
    const found = new Set<string>();
    const actor = this.body(actorId);
    for (const cell of this.cellsAt(actorId, tile).values()) {
      if (cell.tile < 0) throw new RangeError('占用范围超出地图边界。');
      if (!actor?.enabled) continue;
      for (const id of peekBucket(this.occupantIdsByTile, cell.tile) ?? []) {
        if (id !== actorId && blocksCell(this.map.document.grid, cell.colliders, this.body(id)!, cell.tile)) found.add(id);
      }
    }
    return [...found];
  }

  placementConflict(a: string, toA: number, b: string, toB: number) {
    if (!this.body(a)?.enabled || !this.body(b)?.enabled || a === b) return false;
    const right = this.cellsAt(b, toB);
    for (const cell of this.cellsAt(a, toA).values()) {
      const peer = right.get(cell.tile);
      if (peer && cellConflict(cell, peer)) return true;
    }
    return false;
  }

  private blocksStep(actorId: string, id: string, tile: number, options: DungeonTraversalInspectionOptions, corner?: DungeonCorner) {
    if (actorId === id) return false;
    const body = this.body(id);
    if (!body) return true;
    const moving = options.movingCell?.colliders;
    if (!moving) return this.shouldActorsBlock(actorId, id, corner);
    if (body.tileIndex < 0) return body.enabled && moving.some(a =>
      body.colliderIds.some(key => shouldCollidersCollide(a, this.spatial.colliders.get(key)!)));
    // Legacy single-cell actors can add filters without changing their indexed location.
    if (body.coverage?.size === 1 && body.tileIndex === tile &&
        body.colliderIds.length !== body.coverage.get(tile)?.colliders.length) {
      return body.colliderIds.some(key => {
        const collider = this.spatial.colliders.get(key);
        return collider && (!collider.cells || collider.cells.some(p => !p.x && !p.y)) &&
          (!corner || !collider.openCorners[corner]) && moving.some(own => shouldCollidersCollide(own,collider));
      });
    }
    return blocksCell(this.map.document.grid, moving, body, tile, corner);
  }

  commitGroup(members: readonly { actorId: string; to: number }[]): void {
    const ids = new Set(members.map(member => member.actorId));
    for (const member of members) {
      if (!validSlot(this.occupantIdsByTile, member.to) || !this.body(member.actorId)) throw new Error('协同提交目标无效。');
      if (this.landingBlockers(member.to, member.actorId).some(id => !ids.has(id)) ||
          members.some(peer => this.placementConflict(member.actorId,member.to,peer.actorId,peer.to))) throw new Error('协同提交目标被占用。');
    }
    const previous = members.map(member => ({...member, from: this.body(member.actorId)!.tileIndex})).filter(m => m.from !== m.to);
    for (const member of previous) {
      const body = this.body(member.actorId)!;
      body.tileIndex = member.to;
      this.reindex(body);
    }
    for (const member of previous) this.changed({ kind:'actor-moved',actorId:member.actorId,fromTileIndex:member.from,toTileIndex:member.to });
  }
  private staticAt(tileIndex: number): SpatialBody[] {
    const ids = peekBucket(this.occupantIdsByTile, tileIndex);
    if (!ids?.size) return [];
    return [...ids].map(id => this.body(id)!)
      .filter(body => body?.enabled && body.coverage?.get(tileIndex) && solidCell(body.coverage.get(tileIndex)!) && body.source === 'map' && body.kind === 'dynamic');
  }
  private descriptor(body: SpatialBody): DungeonObstacleBinding {
    const binding = this.obstacleBindingByEntity.get(body.entityId);
    return binding ?? { entity: { id: body.entityId, entityType: 'spatial-object', components: [] },
      component: { id: body.bodyId, type: 'movement-obstacle', version: 1, activeByDefault: body.initialEnabled, openCorners: body.openCorners },
      placement: { kind: 'tile', tileX: body.logicalPosition.tileX, tileY: body.logicalPosition.tileY } };
  }
  readonly storage: DungeonTraversalStorage;
  get actors() { return this.storage.actors; }
  get occupantIdsByTile() { return this.storage.occupantIdsByTile; }
  /** 寻路使用的软预约；不参与移动 Commit 或抢占。 */
  get pathReservationsByTile() { return this.storage.pathReservationsByTile; }
  /** @deprecated 使用 pathReservationsByTile；保留给现有调用方兼容。 */
  get reservationsByTile() { return this.storage.pathReservationsByTile; }
  /** 反向索引让单个 Actor 清理预约时只访问其实际路线，而不扫描整张地图。 */
  private get pathReservationTileIndicesByActor() { return this.storage.pathReservationTileIndicesByActor; }
  private readonly changeListeners = new Set<(change: DungeonTraversalChange) => void>();

  subscribe(listener: (change: DungeonTraversalChange) => void): () => void {
    this.changeListeners.add(listener);
    return () => { this.changeListeners.delete(listener); };
  }

  private changed(change: DungeonTraversalChange): void {
    this.changeListeners.forEach((listener) => {
      try { listener(change); } catch (error) { console.error('Dungeon 通行状态监听失败。', error); }
    });
  }

  notifyObstacleStateChanged(obstacleId: string): void {
    const body = this.body(obstacleId); if (body) body.enabled = this.obstacleStates.get(obstacleId) ?? body.enabled;
    this.changed({ kind: 'obstacle-state-changed', obstacleId });
  }

  setActorMovementProfile(actorId: string, movementProfileId: string): void {
    const actor = this.actors.get(actorId);
    if (!actor) throw new Error(`不存在通行 Actor“${actorId}”。`);
    if (actor.movementProfileId === movementProfileId) return;
    actor.movementProfileId = movementProfileId;
    this.changed({ kind: 'actor-profile-changed', actorId, toTileIndex: actor.tileIndex });
  }

  constructor(
    map: DungeonRuntimeMap,
    obstacles: readonly DungeonObstacleBinding[] = [],
    obstacleStates: ReadonlyMap<string, boolean> = new Map(),
    storage?: DungeonTraversalStorage,
  ) {
    this.map = map;
    this.characterEntityIds = new Set(map.document.entities
      .filter(entity => entity.entityType === 'dungeon-agent').map(entity => entity.id));
    this.obstacles = obstacles;
    this.obstacleBindingByEntity = new Map(obstacles.map(binding => [binding.entity.id, binding]));
    this.obstacleStates = obstacleStates;

    this.storage = storage ?? {
      actors: new Map(), pathReservationTileIndicesByActor: new Map(),
      occupantIdsByTile: sparseOccupants(map.width * map.height),
      pathReservationsByTile: sparseReservations<number>(map.width * map.height),
    };
    this.spatial = Object.assign(this.storage, {
      bodies: this.storage.bodies ??= new Map(), colliders: this.storage.colliders ??= new Map(),
      bodyIdByEntity: this.storage.bodyIdByEntity ??= new Map(), bodyIdsBySide: this.storage.bodyIdsBySide ??= new Map(),
    });
    installSpatialDefinitions(this.spatial, this.actors, this.occupantIdsByTile, map, map.spatialDefinitions ?? []);
    this.obstacleIndex = {
      findTile: (x, y) => this.staticAt(y * map.width + x).map(body => this.descriptor(body)),
      findStep: (from, to, direction) => {
        const a = from.tileY * map.width + from.tileX, b = to.tileY * map.width + to.tileX;
        const opposite = { north: 'south', east: 'west', south: 'north', west: 'east' } as const;
        const ids = new Set([...(this.spatial.bodyIdsBySide.get(a + ':' + direction) ?? []),
          ...(this.spatial.bodyIdsBySide.get(b + ':' + opposite[direction]) ?? [])]);
        return [...this.staticAt(b), ...[...ids].map(id => this.spatial.bodies.get(id)!)
          .filter(body => body.enabled && body.blocksMovement)].map(body => this.descriptor(body));
      },
    };
    // Descriptor-only callers are converted into ordinary bodies once, at registration.
    for (const binding of obstacles) {
      if (this.body(binding.entity.id)) continue;
      const p = binding.placement;
      if (p.kind === 'tile' && p.tileX >= 0 && p.tileX < map.width && p.tileY >= 0 && p.tileY < map.height) this.registerActor({ id: binding.entity.id, kind: 'dynamic', tileIndex: p.tileY * map.width + p.tileX,
        enabled: obstacleStates.get(binding.entity.id) ?? binding.component.activeByDefault, blocksMovement: true,
        openCorners: binding.component.openCorners ?? allCorners(false), movementProfileId: 'ground' });
      const body = this.body(binding.entity.id);
      if (body) { body.source = 'map'; body.mobility = 'fixed'; }
    }
    if (this.occupantIdsByTile.length !== map.width * map.height
      || this.pathReservationsByTile.length !== map.width * map.height) {
      throw new RangeError('通行存储的占位表尺寸与地图不一致。');
    }
  }

  registerActor(actor: DungeonTraversalActor): void {
    const existing = this.body(actor.id);
    if (existing && existing.source === 'map' && existing.kind === 'dynamic') {
      existing.kind = actor.kind; existing.source = 'actor'; return;
    }
    if (this.actors.has(actor.id)) throw new Error(`通行 Actor ID 重复：“${actor.id}”。`);
    if (!Number.isInteger(actor.tileIndex) || !validSlot(this.occupantIdsByTile, actor.tileIndex)) {
      throw new RangeError(`通行 Actor“${actor.id}”的格子索引无效。`);
    }
    const collisionLayer = actor.collisionLayer ?? (actor.kind === 'player' ? PLAYER_COLLISION_LAYER
      : actor.kind === 'agent' ? AGENT_COLLISION_LAYER : DEFAULT_COLLISION_LAYER);
    const collisionMask = actor.collisionMask;
    if (actor.enabled && actor.blocksMovement) {
      const conflicts = this.blockingOccupants(actor.tileIndex, actor.id).filter(id => {
        const body = this.body(id);
        return !body || body.coverage?.get(actor.tileIndex)?.colliders.some(c => shouldCollidersCollide(
          { response: 'block', collisionLayer, collisionMask }, c));
      });
      if (conflicts.length) {
        throw new Error(`格子“${this.map.topology.tileIds[actor.tileIndex]}”已被 ${conflicts.join('、')} 占据。`);
      }
    }
    const stored: SpatialBody = { ...actor, bodyId: actor.id + ':body', entityId: actor.id,
      mobility: 'movable', pushable: actor.kind !== 'player', facing: 'south', source: 'actor',
      logicalPosition: { tileX: actor.tileIndex % this.map.width, tileY: Math.floor(actor.tileIndex / this.map.width) },
      pose: { x: actor.tileIndex % this.map.width, y: Math.floor(actor.tileIndex / this.map.width) },
      initialTileIndex: actor.tileIndex, initialEnabled: actor.enabled, colliderIds: [], onPlayerPush: 'block',
    };
    Object.defineProperty(stored, 'tileIndex', { enumerable: true, get: () => stored.logicalPosition.tileX < 0 || stored.logicalPosition.tileY < 0 ? -1 : stored.logicalPosition.tileY * this.map.width + stored.logicalPosition.tileX,
      set: value => { stored.logicalPosition = { tileX: value < 0 ? -1 : value % this.map.width, tileY: value < 0 ? -1 : Math.floor(value / this.map.width) }; } });
    this.spatial.bodies.set(stored.bodyId, stored); this.spatial.bodyIdByEntity.set(actor.id, stored.bodyId);
    const colliderId = stored.bodyId + ':collider'; stored.colliderIds.push(colliderId);
    this.spatial.colliders.set(colliderId, { id: colliderId, type: 'spatial-collider', version: 2, bodyId: stored.bodyId,
      collisionLayer, collisionMask, response: actor.blocksMovement ? 'block' : 'trigger', openCorners: { ...(actor.openCorners ?? allCorners(true)) } });
    Object.defineProperty(stored, 'openCorners', {
      enumerable: true,
      get: () => this.spatial.colliders.get(colliderId)!.openCorners,
      set: value => { this.spatial.colliders.get(colliderId)!.openCorners = value; },
    });
    Object.defineProperty(stored,'blocksMovement',{enumerable:true,get:()=>stored.colliderIds.some(id=>{const c=this.spatial.colliders.get(id);return c?.enabled!==false&&c?.response==='block';}),
      set:value=>{for(const id of stored.colliderIds){const c=this.spatial.colliders.get(id);if(c)c.response=value?'block':'trigger';}}});
    this.actors.set(stored.id, stored);
    this.reindex(stored);
    this.changed({ kind: 'actor-registered', actorId: stored.id, toTileIndex: stored.tileIndex });
  }

  unregisterActor(actorId: string): void {
    const actor = this.actors.get(actorId);
    if (!actor) return;
    for (const tile of this.getOccupiedTiles(actorId)) release(this.occupantIdsByTile, tile, actorId);
    this.clearReservations(actorId);
    this.actors.delete(actorId);
    const body = this.body(actorId);
    if (body) {
      body.colliderIds.forEach(id => this.spatial.colliders.delete(id));
      for (const key of body.indexedSides ?? []) this.spatial.bodyIdsBySide.get(key)?.delete(body.bodyId);
      if (body.tileIndex < 0) {
        for (const ids of this.spatial.bodyIdsByPoint?.values() ?? []) ids.delete(body.bodyId);
      }
      this.spatial.bodies.delete(body.bodyId); this.spatial.bodyIdByEntity.delete(actorId);
    }
    this.changed({ kind: 'actor-unregistered', actorId, fromTileIndex: actor.tileIndex });
  }

  moveActor(actorId: string, toTileIndex: number, requestId?: string, options: { allowOutsideMap?: boolean; ignoreDynamicOccupancy?: boolean; preservePose?: boolean } = {}): void {
    const actor = this.actors.get(actorId);
    if (!actor) throw new Error(`不存在通行 Actor“${actorId}”。`);
    if ((!Number.isInteger(toTileIndex) || !validSlot(this.occupantIdsByTile, toTileIndex)) && !(options.allowOutsideMap && toTileIndex === -1)) {
      throw new RangeError(`通行 Actor“${actorId}”的目标格子索引无效。`);
    }
    if (this.cellsAt(actorId,toTileIndex).has(-1)) throw new RangeError('占用范围超出地图边界。');
    if (actor.enabled && actor.blocksMovement && !options.ignoreDynamicOccupancy) {
      const conflicts = this.landingBlockers(toTileIndex, actorId);
      if (conflicts.length) {
        throw new Error(`格子“${this.map.topology.tileIds[toTileIndex]}”已被 ${conflicts.join('、')} 占据。`);
      }
    }
    const fromTileIndex = actor.tileIndex;
    actor.tileIndex = toTileIndex;
    const movedBody = this.body(actorId); if (movedBody) {
      movedBody.presentationOffset=undefined;
      if (!options.preservePose) {
        movedBody.pose = {x:movedBody.logicalPosition.tileX,y:movedBody.logicalPosition.tileY};
      }
    }
    this.reindex(this.body(actorId)!);
    if (fromTileIndex !== toTileIndex) {
      this.changed({ kind: 'actor-moved', actorId, requestId, fromTileIndex, toTileIndex });
    }
  }

  /** Front queries follow the particular occupied cell that touches the target. */
  inspectContact(actorId: string, cell: CoveredCell, facing: DungeonMapDirection, owner: string) {
    return this.inspectCardinalStep(actorId,cell.tile,facing,{
      ignoreBodyIds:[owner], ignoreDynamicOccupancy:true, movingCell:cell,
    });
  }

  private inspectCardinalStep(
    actorId: string,
    fromTileIndex: number,
    direction: DungeonMapDirection,
    options: DungeonTraversalInspectionOptions = {},
  ): DungeonTraversalInspection {
    const directionIndex = DUNGEON_MAP_DIRECTION_ORDER.indexOf(direction);
    const toTileIndex = regularGrid(this.map.document.grid)?.neighbor(fromTileIndex,directionIndex) ?? this.map.topology.neighborTileIndices[fromTileIndex * 4 + directionIndex];
    if (toTileIndex < 0) return { blockedReason: 'map-boundary', blockingEntityIds: [] };
    if (options.checkStaticObstacles ?? true) {
      const from = { tileX: fromTileIndex % this.map.width, tileY: Math.floor(fromTileIndex / this.map.width) };
      const to = { tileX: toTileIndex % this.map.width, tileY: Math.floor(toTileIndex / this.map.width) };
      const foundObstacles = this.obstacleIndex.findStep(from, to, direction).filter(binding => !options.ignoreBodyIds?.includes(binding.entity.id)
        && this.blocksStep(actorId, binding.entity.id, toTileIndex, options));
      const checkingSideTile = options.diagonalTargetTileIndex !== undefined
        && toTileIndex !== options.diagonalTargetTileIndex;
      const obstacles = checkingSideTile
        ? foundObstacles.filter(({ placement, entity }) =>
          placement.kind !== 'tile' || this.blocksStep(actorId, entity.id, toTileIndex, options, options.sideCorner)
        )
        : foundObstacles;
      if (obstacles.length) {
        return {
          toTileIndex,
          blockedReason: 'movement-obstacle',
          blockingEntityIds: obstacles.map(({ entity }) => entity.id),
        };
      }
    }
    if (options.checkDiagonalCornerOccupancy
      && options.diagonalTargetTileIndex !== undefined
      && toTileIndex !== options.diagonalTargetTileIndex) {
      const occupants = this.blockingOccupants(toTileIndex, actorId, options).filter((occupantId) => {
        if (options.ignoreBodyIds?.includes(occupantId)) return false;
        return this.blocksStep(actorId, occupantId, toTileIndex, options, options.sideCorner);
      });
      if (occupants.length) {
        return { toTileIndex, blockedReason: 'occupied', blockingEntityIds: occupants };
      }
    }
    if (!options.ignoreDynamicOccupancy && options.allowOccupiedTileIndex !== toTileIndex) {
      const occupants = this.blockingOccupants(toTileIndex, actorId, options).filter(id => !options.ignoreBodyIds?.includes(id));
      if (occupants.length) {
        return { toTileIndex, blockedReason: 'occupied', blockingEntityIds: occupants };
      }
    }
    return { toTileIndex, blockingEntityIds: [] };
  }

  movementBlockers(actorId: string): ReadonlySet<string> {
    const actor = this.actors.get(actorId);
    if (!actor?.enabled || actor.tileIndex < 0) return new Set();
    const profile = resolveDungeonMovementProfile(actor.movementProfileId);
    return new Set(getDungeonMovementDirectionsForMode(profile.directionMode).flatMap(direction =>
      this.inspectStep(actorId, actor.tileIndex, direction).blockingEntityIds));
  }

  inspectStep(actorId: string, from: number, direction: DungeonMovementDirection,
    options: DungeonTraversalInspectionOptions = {}): DungeonTraversalInspection {
    const actor = this.body(actorId);
    if (!actor || !actor.enabled) return this.inspectCell(actorId,from,direction,options);
    const grid = this.map.document.grid;
    if (actor.coverage?.size === 1 && actor.coverage.has(actor.tileIndex)) {
      return this.inspectCell(actorId,from,direction,{...options,movingCell:actor.coverage.get(actor.tileIndex)});
    }
    const cells = this.cellsAt(actorId, from);
    const single = cells.size === 1 && cells.get(from);
    if (single) return this.inspectCell(actorId,from,direction,{...options, movingCell:single});
    const toTileIndex = offsetTile(grid,from,getDungeonMovementDirectionVector(direction));
    if (toTileIndex < 0 || cells.has(-1) || this.cellsAt(actorId,toTileIndex).has(-1))
      return {blockedReason:'map-boundary',blockingEntityIds:[]};
    const ids = new Set<string>();
    let blockedReason: DungeonTraversalBlockedReason | undefined;
    for (const cell of cells.values()) {
      const step = this.inspectCell(actorId, cell.tile, direction, {...options, movingCell:cell});
      blockedReason ??= step.blockedReason;
      for (const id of step.blockingEntityIds) ids.add(id);
    }
    return {toTileIndex, blockedReason, blockingEntityIds:[...ids]};
  }

  private inspectCell(
    actorId: string,
    fromTileIndex: number,
    direction: DungeonMovementDirection,
    options: DungeonTraversalInspectionOptions = {},
  ): DungeonTraversalInspection {
    if (!validSlot(this.occupantIdsByTile, fromTileIndex)) return { blockedReason: 'map-boundary', blockingEntityIds: [] };
    const actor = this.actors.get(actorId);
    const profile = resolveDungeonMovementProfile(actor?.movementProfileId ?? 'ground');
    if (isDungeonDiagonalDirection(direction) && profile.directionMode !== 'eight-way' && !options.ignoreDirectionMode) {
      return { blockedReason: 'direction-not-supported', blockingEntityIds: [] };
    }
    if (!isDungeonDiagonalDirection(direction)) {
      return this.inspectCardinalStep(actorId, fromTileIndex, direction, options);
    }

    const cornerIndex = getDungeonDiagonalCornerIndex(direction);
    const byPoint = this.spatial.bodyIdsByPoint;
    if (byPoint?.size && options.checkStaticObstacles !== false) {
      const pointId = this.map.document.grid.tilePoints[fromTileIndex][cornerIndex];
      const blockers = [...(byPoint.get(pointId) ?? [])].map(id => this.spatial.bodies.get(id)?.id)
        .filter((id): id is string => !!id && !options.ignoreBodyIds?.includes(id) && this.blocksStep(actorId, id, -1, options));
      if (blockers.length) return { blockedReason: 'corner-blocked', blockingEntityIds: blockers };
    }
    const [horizontal, vertical] = getDungeonDiagonalAxes(direction);
    const neighbor = (tileIndex: number, cardinalDirection: DungeonMapDirection): number => (
      regularGrid(this.map.document.grid)?.neighbor(tileIndex,DUNGEON_MAP_DIRECTION_ORDER.indexOf(cardinalDirection)) ??
      this.map.topology.neighborTileIndices[
        tileIndex * 4 + DUNGEON_MAP_DIRECTION_ORDER.indexOf(cardinalDirection)
      ]
    );
    const horizontalSide = neighbor(fromTileIndex, horizontal);
    const verticalSide = neighbor(fromTileIndex, vertical);
    const rawHorizontalTarget = horizontalSide < 0 ? -1 : neighbor(horizontalSide, vertical);
    const rawVerticalTarget = verticalSide < 0 ? -1 : neighbor(verticalSide, horizontal);
    const diagonalTargetTileIndex = rawHorizontalTarget >= 0 ? rawHorizontalTarget
      : rawVerticalTarget >= 0 ? rawVerticalTarget : undefined;
    if (diagonalTargetTileIndex !== undefined) {
      if (options.checkStaticObstacles ?? true) {
        const targetX = diagonalTargetTileIndex % this.map.width;
        const targetY = Math.floor(diagonalTargetTileIndex / this.map.width);
        const targetObstacles = this.obstacleIndex.findTile(targetX, targetY).filter(binding => !options.ignoreBodyIds?.includes(binding.entity.id)
        && this.blocksStep(actorId, binding.entity.id, diagonalTargetTileIndex, options));
        if (targetObstacles.length) {
          return {
            toTileIndex: diagonalTargetTileIndex,
            blockedReason: 'movement-obstacle',
            blockingEntityIds: targetObstacles.map(({ entity }) => entity.id),
          };
        }
      }
    }
    const staticOptions: DungeonTraversalInspectionOptions = {
      ...options,
      ignoreDynamicOccupancy: true,
      allowOccupiedTileIndex: undefined,
      diagonalTargetTileIndex,
      checkDiagonalCornerOccupancy: !options.ignoreDynamicOccupancy,
    };
    const inspectRoute = (
      first: DungeonMapDirection,
      second: DungeonMapDirection,
    ): readonly [DungeonTraversalInspection, DungeonTraversalInspection | undefined] => {
      const firstStep = this.inspectCardinalStep(actorId, fromTileIndex, first, {
        ...staticOptions,
        // Clockwise NW, NE, SE, SW. Mirror the crossed corner across the first edge.
        sideCorner: CORNERS[cornerIndex ^ (first === horizontal ? 1 : 3)],
      });
      if (firstStep.blockedReason || firstStep.toTileIndex === undefined) return [firstStep, undefined];
      return [firstStep, this.inspectCardinalStep(actorId, firstStep.toTileIndex, second, staticOptions)];
    };
    const horizontalRoute = inspectRoute(horizontal, vertical);
    const verticalRoute = inspectRoute(vertical, horizontal);
    const routeTarget = (route: readonly [DungeonTraversalInspection, DungeonTraversalInspection | undefined]) => (
      route[0].blockedReason || route[1]?.blockedReason ? undefined : route[1]?.toTileIndex
    );
    const horizontalTarget = routeTarget(horizontalRoute);
    const verticalTarget = routeTarget(verticalRoute);
    const targetsAgree = horizontalTarget !== undefined && verticalTarget !== undefined
      && horizontalTarget === verticalTarget;
    const oneRouteTarget = horizontalTarget ?? verticalTarget;
    const staticAllowed = profile.cornerPolicy === 'allow'
      ? oneRouteTarget !== undefined
      : profile.cornerPolicy === 'allow-if-one-route'
        ? oneRouteTarget !== undefined
        : targetsAgree;
    const toTileIndex = targetsAgree ? horizontalTarget : oneRouteTarget;
    if (!staticAllowed || toTileIndex === undefined) {
      const inspections = [...horizontalRoute, ...verticalRoute].filter(
        (inspection): inspection is DungeonTraversalInspection => !!inspection,
      );
      const isBoundary = inspections.some(({ blockedReason }) => blockedReason === 'map-boundary');
      return {
        ...(toTileIndex === undefined ? {} : { toTileIndex }),
        blockedReason: isBoundary && oneRouteTarget === undefined ? 'map-boundary' : 'corner-blocked',
        blockingEntityIds: [...new Set(inspections.flatMap(({ blockingEntityIds }) => blockingEntityIds))],
      };
    }
    if (!options.ignoreDynamicOccupancy && options.allowOccupiedTileIndex !== toTileIndex) {
      const occupants = this.blockingOccupants(toTileIndex, actorId, options).filter(id => !options.ignoreBodyIds?.includes(id));
      if (occupants.length) {
        return { toTileIndex, blockedReason: 'occupied', blockingEntityIds: occupants };
      }
    }
    return { toTileIndex, blockingEntityIds: [] };
  }

  /**
   * 无副作用检查沿同一方向连续移动指定格数；任一步受阻即返回已通过距离与阻挡详情。
   * 循环地图会继续遵守编译后的拓扑接缝。
   */
  inspectDirection(
    actorId: string,
    fromTileIndex: number,
    direction: DungeonMovementDirection,
    steps = 1,
    options: DungeonTraversalInspectionOptions = {},
  ): DungeonDirectionalTraversalInspection {
    if (!Number.isInteger(steps) || steps < 1) throw new RangeError('连续通行检查格数必须是正整数。');
    const tileIndices = [fromTileIndex];
    let cursor = fromTileIndex;
    for (let step = 0; step < steps; step += 1) {
      const inspection = this.inspectStep(actorId, cursor, direction, {
        ...options,
        allowOccupiedTileIndex: step === steps - 1 ? options.allowOccupiedTileIndex : undefined,
      });
      if (inspection.blockedReason || inspection.toTileIndex === undefined) {
        return {
          direction,
          requestedSteps: steps,
          traversedSteps: step,
          tileIndices,
          blockedReason: inspection.blockedReason ?? 'map-boundary',
          blockingEntityIds: inspection.blockingEntityIds,
        };
      }
      cursor = inspection.toTileIndex;
      tileIndices.push(cursor);
    }
    return {
      direction,
      requestedSteps: steps,
      traversedSteps: steps,
      tileIndices,
      blockingEntityIds: [],
    };
  }

  /** 返回能够完整连续移动 steps 格的方向；不会修改占位或预约。 */
  getLegalDirections(
    actorId: string,
    fromTileIndex: number,
    steps = 1,
    options: DungeonTraversalInspectionOptions = {},
  ): DungeonMovementDirection[] {
    const actor = this.actors.get(actorId);
    const profile = resolveDungeonMovementProfile(actor?.movementProfileId ?? 'ground');
    return getDungeonMovementDirectionsForMode(profile.directionMode).filter((direction) => (
      !this.inspectDirection(actorId, fromTileIndex, direction, steps, options).blockedReason
    ));
  }

  /** Unknown owners (legacy reservations and anonymous probes) remain conservative. */
  shouldActorsBlock(a: string, b: string, corner?: DungeonCorner): boolean {
    if (a === b) return false;
    const left = this.body(a), right = this.body(b);
    if (!right) return true;
    if (!left) return !corner || !right.openCorners?.[corner];
    return shouldBodiesBlock(this.spatial, left, right, corner);
  }

  blockingOccupants(tileIndex: number, excludeActorId?: string, options: DungeonTraversalInspectionOptions = {}): string[] {
    const ids = peekBucket(this.occupantIdsByTile, tileIndex);
    if (!ids?.size) return [];
    return [...ids].filter((actorId) => {
      if (actorId === excludeActorId) return false;
      const actor = this.actors.get(actorId);
      const body = this.body(actorId);
      return actor?.enabled === true && actor.blocksMovement && !(body?.source === 'map' && body.kind === 'dynamic')
        && !!body?.coverage?.get(tileIndex) && solidCell(body.coverage.get(tileIndex)!)
        && (excludeActorId === undefined || this.blocksStep(excludeActorId, actorId, tileIndex, options));
    });
  }

  clearReservations(actorId: string): void {
    const tileIndices = this.pathReservationTileIndicesByActor.get(actorId);
    if (!tileIndices) return;
    tileIndices.forEach((tileIndex) => release(this.pathReservationsByTile, tileIndex, actorId));
    this.pathReservationTileIndicesByActor.delete(actorId);
    this.changed({ kind: 'path-reservations-changed', actorId, tileIndices: [...tileIndices] });
  }

  replaceReservations(actorId: string, tileIndices: readonly number[], startIndex: number): void {
    const previous = this.pathReservationTileIndicesByActor.get(actorId);
    const next = new Map<number, number>();
    for (let index = startIndex; index < tileIndices.length; index += 1) {
      const tileIndex = tileIndices[index];
      const cells = this.body(actorId) ? this.reservedTiles(actorId,tileIndex) : [tileIndex];
      for (const tile of cells) if (validSlot(this.pathReservationsByTile,tile) && !next.has(tile)) next.set(tile, index - startIndex + 1);
    }
    if ((previous?.size ?? 0) === next.size
      && [...next].every(([tileIndex, distance]) => previous?.has(tileIndex)
        && peekBucket(this.pathReservationsByTile,tileIndex)?.get(actorId) === distance)) return;
    previous?.forEach((tileIndex) => { if (!next.has(tileIndex)) release(this.pathReservationsByTile, tileIndex, actorId); });
    this.pathReservationTileIndicesByActor.delete(actorId);
    const reservedTileIndices = new Set(next.keys());
    next.forEach((distance, tileIndex) => reserve(this.pathReservationsByTile, tileIndex, actorId, distance));
    if (reservedTileIndices.size) this.pathReservationTileIndicesByActor.set(actorId, reservedTileIndices);
    if (previous?.size || reservedTileIndices.size) {
      this.changed({ kind: 'path-reservations-changed', actorId,
        tileIndices: [...new Set([...(previous ?? []), ...reservedTileIndices])] });
    }
  }

  reservationCount(tileIndex: number, excludeActorId?: string): number {
    if (excludeActorId && this.body(excludeActorId)) {
      const owners = new Set<string>();
      for (const tile of this.reservedTiles(excludeActorId,tileIndex)) {
        for (const owner of peekBucket(this.pathReservationsByTile,tile)?.keys() ?? []) {
          if (this.shouldActorsBlock(excludeActorId,owner)) owners.add(owner);
        }
      }
      return owners.size;
    }
    const reservations = peekBucket(this.pathReservationsByTile, tileIndex);
    if (!reservations) return 0;
    if (excludeActorId === undefined) return reservations.size;
    let count = 0;
    for (const owner of reservations.keys()) if (this.shouldActorsBlock(excludeActorId, owner)) count++;
    return count;
  }
}

export const createDungeonSpatialWorld = (
  map: DungeonRuntimeMap,
  obstacles: readonly DungeonObstacleBinding[] = [],
  obstacleStates: ReadonlyMap<string, boolean> = new Map(),
  storage?: DungeonTraversalStorage,
): DungeonSpatialWorld => new DungeonSpatialWorld(map, obstacles, obstacleStates, storage);
