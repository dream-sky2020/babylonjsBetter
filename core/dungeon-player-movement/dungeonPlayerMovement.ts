import { resolvePushTargets } from '../dungeon-actions/dungeonActionGroup.ts';
import type { DungeonMapDirection } from '../map';
import { DEFAULT_SWAP_DURATION_SECONDS } from '../dungeon-actions/dungeonActionGroup.ts';
import type {
  DungeonRuntime,
  DungeonRuntimePlayerPosition,
  DungeonRuntimeWorldPosition,
} from '../dungeon-runtime';
import { getDungeonRuntimeNeighbor } from '../dungeon-runtime/dungeonRuntimeMap.ts';
import { DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID, type DungeonTraversalBlockedReason } from '../dungeon-traversal/index.ts';
import { createDungeonMovementAttemptId, isDungeonMovementArbitrationRejection, type DungeonMovementAttemptOutcome } from '../dungeon-movement/dungeonMovementAttempt.ts';
import {
  getDungeonMovementDirectionCost,
  getDungeonMovementDirectionVector,
  getDungeonMovementDirectionYaw,
  resolveDungeonCardinalFacing,
  resolveDungeonMovementProfile,
  isDungeonDiagonalDirection,
  getDungeonDiagonalAxes,
  type DungeonMovementDirection,
} from '../dungeon-movement/index.ts';

const DIRECTION_YAWS: Readonly<Record<DungeonMapDirection, number>> = {
  north: Math.PI, east: Math.PI / 2, south: 0, west: -Math.PI / 2,
};

const CLOCKWISE_DIRECTIONS: readonly DungeonMapDirection[] = ['north', 'east', 'south', 'west'];

export type DungeonPlayerTurn = 'left' | 'back' | 'right';
export type DungeonPlayerRelativeMovement = 'forward' | 'backward' | 'left' | 'right';
export const DUNGEON_PLAYER_MOVEMENT_TIMING_MODES = ['world-units-per-second', 'seconds-per-tile'] as const;
export type DungeonPlayerMovementTimingMode = typeof DUNGEON_PLAYER_MOVEMENT_TIMING_MODES[number];
export const DUNGEON_PLAYER_TURN_TIMING_MODES = ['radians-per-second', 'seconds-per-turn'] as const;
export type DungeonPlayerTurnTimingMode = typeof DUNGEON_PLAYER_TURN_TIMING_MODES[number];

export type DungeonPlayerMovementOptions = {
  /** A scripted step rejects a blocked landing without contact takeover, push, swap or bump animation. */
  scriptedStep?: boolean;
  /** Synchronous rule hook using the existing inspection; true consumes the blocked attempt. */
  onBlockedAttempt?: (inspection: DungeonPlayerMovementResult, attemptId: number) => boolean;
  onMovementAttemptResolved?: (attempt: DungeonPlayerMovementAttemptResolution) => void;
  /** 默认开启；开启后目标格超出地图尺寸时拒绝移动。 */
  restrictToMapBounds?: boolean;
  /** 默认开启；关闭后忽略静态阻碍、动态占位和移动预约。 */
  restrictMovementObstacles?: boolean;
  /** 移动计时模式；默认按世界单位/秒。 */
  movementTimingMode?: DungeonPlayerMovementTimingMode;
  /** 世界单位/秒，默认 6；仅用于 world-units-per-second。 */
  movementSpeed?: number;
  /** 每跨越一格所需秒数，默认 1；仅用于 seconds-per-tile。 */
  movementSecondsPerTile?: number;
  /** Optional minimum swap duration; zero (default) follows movement timing exactly. */
  swapDurationSeconds?: number;
  pushStrategy?: import('../entity/components/spatial-body.component.ts').PushStrategy;
  swapSidestep?: boolean;
  /** In world-speed mode, ignore the cosmetic sidestep when computing swap duration. */
  swapIgnorePresentationDistance?: boolean;
  /** 转向计时模式；默认按弧度/秒。 */
  turnTimingMode?: DungeonPlayerTurnTimingMode;
  /** 弧度/秒，默认一秒旋转一整圈；仅用于 radians-per-second。 */
  turnSpeed?: number;
  /** 每次转向动作所需秒数，默认 0.25；仅用于 seconds-per-turn。 */
  turnSecondsPerAction?: number;
  /** 开启后跳过位置和转向插值并立即完成移动。 */
  teleport?: boolean;
  /** 默认开启；关闭时只移动位置，不把玩家朝向改为移动方向。 */
  faceMovementDirection?: boolean;
  /** 把逻辑格子坐标转换成连续 3D 世界坐标。 */
  resolveWorldPosition(position: DungeonRuntimePlayerPosition): readonly [number, number, number];
};

export type DungeonPlayerMovementResult = {
  handled?: boolean;
  actionId?: string;
  actionKind?: 'push' | 'swap';
  actionDurationSeconds?: number;
  interactionFailure?: { kind: 'push' | 'swap'; reason: string; blockingEntityIds: readonly string[] };
  started: boolean;
  completed: boolean;
  direction: DungeonMovementDirection;
  from: DungeonRuntimePlayerPosition;
  to: DungeonRuntimePlayerPosition;
  blockedReason?: 'direction-not-supported' | 'map-boundary' | 'movement-obstacle' | 'movement-in-progress';
  blockedObstacleIds?: readonly string[];
  traversalBlockedReason?: DungeonTraversalBlockedReason;
};

export type DungeonPlayerContactResponse = Readonly<{
  kind: 'push' | 'swap' | 'guide';
  entityIds: readonly string[];
  requestedDirection: DungeonMovementDirection;
  requestedTo: DungeonRuntimePlayerPosition;
  candidateDirection?: DungeonMovementDirection;
  candidateTo?: DungeonRuntimePlayerPosition;
  reason?: string;
  blockingEntityIds?: readonly string[];
}>;

export type DungeonPlayerMovementAttemptResolution = DungeonPlayerMovementResult & {
  attemptId: number;
  outcome: DungeonMovementAttemptOutcome;
  contactResponse?: DungeonPlayerContactResponse;
};

export type DungeonPlayerMovementInspectionOptions = Pick<
  DungeonPlayerMovementOptions,
  'restrictToMapBounds' | 'restrictMovementObstacles'
>;

const insideMap = (runtime: DungeonRuntime, position: DungeonRuntimePlayerPosition): boolean => (
  position.tileX >= 0 && position.tileX < runtime.map.width && position.tileY >= 0 && position.tileY < runtime.map.height
);
const positionIndex = (runtime: DungeonRuntime, position: DungeonRuntimePlayerPosition): number => (
  insideMap(runtime, position) ? position.tileY * runtime.map.width + position.tileX : -1
);
/** Boundary steps use coordinates, never a flattened out-of-range index that can alias another row. */
const inspectBoundaryStep = (runtime: DungeonRuntime, direction: DungeonMovementDirection, options: DungeonPlayerMovementInspectionOptions): DungeonPlayerMovementResult => {
  const from = { ...runtime.playerPosition };
  const offset = getDungeonMovementDirectionVector(direction);
  const to = { tileX: from.tileX + offset.x, tileY: from.tileY + offset.y };
  const result: DungeonPlayerMovementResult = { started: false, completed: false, direction, from, to };
  const profile = resolveDungeonMovementProfile(runtime.traversal.actors.get(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID)?.movementProfileId ?? 'ground');
  if (isDungeonDiagonalDirection(direction) && profile.directionMode !== 'eight-way') return { ...result, blockedReason: 'direction-not-supported' };
  if (!insideMap(runtime, to) && (options.restrictToMapBounds ?? true)) return { ...result, blockedReason: 'map-boundary' };
  if (options.restrictMovementObstacles === false) return result;
  const inspectLeg = (start: DungeonRuntimePlayerPosition, end: DungeonRuntimePlayerPosition, leg: DungeonMapDirection): string[] => {
    const index = positionIndex(runtime, end);
    const ids = runtime.traversal.obstacleIndex.findStep(start, end, leg).filter(binding => runtime.traversal.shouldActorsBlock(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID, binding.entity.id)).map(binding => binding.entity.id);
    if (index >= 0) {
      ids.push(...runtime.traversal.blockingOccupants(index, DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID));
    }
    return ids;
  };
  let blocking: string[];
  if (isDungeonDiagonalDirection(direction)) {
    const [horizontal, vertical] = getDungeonDiagonalAxes(direction);
    const h = { tileX: to.tileX, tileY: from.tileY }, v = { tileX: from.tileX, tileY: to.tileY };
    blocking = [...inspectLeg(from, h, horizontal), ...inspectLeg(h, to, vertical), ...inspectLeg(from, v, vertical), ...inspectLeg(v, to, horizontal)];
  } else blocking = inspectLeg(from, to, direction);
  return blocking.length ? { ...result, blockedReason: 'movement-obstacle', blockedObstacleIds: [...new Set(blocking)] } : result;
};

/** 无副作用地检查一次移动意图，供上层在阻挡动画开始前接管该操作。 */
export const inspectDungeonPlayerMovement = (
  runtime: DungeonRuntime,
  direction: DungeonMovementDirection,
  options: DungeonPlayerMovementInspectionOptions = {},
): DungeonPlayerMovementResult => {
  const from = { ...runtime.playerPosition };
  const offset = getDungeonMovementDirectionVector(direction);
  const coordinateDestination = { tileX: from.tileX + offset.x, tileY: from.tileY + offset.y };
  if (runtime.playerMovement || runtime.movementResolver.isBusy(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID)) {
    return { started: false, completed: false, direction, from, to: coordinateDestination, blockedReason: 'movement-in-progress' };
  }
  if (!insideMap(runtime, from)) return inspectBoundaryStep(runtime, direction, options);
  const restrictStatic = options.restrictMovementObstacles ?? true;
  const fromTileIndex = from.tileY * runtime.map.width + from.tileX;
  const traversal = runtime.traversal.inspectStep(
    DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID,
    fromTileIndex,
    direction,
    { checkStaticObstacles: restrictStatic, ignoreDynamicOccupancy: !restrictStatic },
  );
  const to = traversal.toTileIndex === undefined ? coordinateDestination : {
    tileX: traversal.toTileIndex % runtime.map.width,
    tileY: Math.floor(traversal.toTileIndex / runtime.map.width),
  };
  if (traversal.blockedReason) {
    if (traversal.blockedReason === 'map-boundary' && options.restrictToMapBounds === false) return inspectBoundaryStep(runtime, direction, options);
    const blockedReason = traversal.blockedReason === 'map-boundary'
      ? 'map-boundary'
      : traversal.blockedReason === 'direction-not-supported'
        ? 'direction-not-supported'
        : 'movement-obstacle';
    if (blockedReason !== 'map-boundary' || (options.restrictToMapBounds ?? true)) {
      return {
        started: false, completed: false, direction, from, to, blockedReason,
        blockedObstacleIds: traversal.blockingEntityIds, traversalBlockedReason: traversal.blockedReason,
      };
    }
  }
  return { started: false, completed: false, direction, from, to };
};

export type DungeonPlayerMovementUpdateResult = {
  active: boolean;
  completed: boolean;
  movementProgress: number;
  turnProgress: number;
  /** 本次更新实际用于当前格步的时间。 */
  consumedSeconds: number;
  /** 当前格步完成后尚未消费的帧时间，可立即用于续接下一格。 */
  remainingSeconds: number;
};

export type DungeonPlayerTurnOptions = {
  /** 转向计时模式；默认按弧度/秒。 */
  turnTimingMode?: DungeonPlayerTurnTimingMode;
  /** 弧度/秒，默认一秒旋转一整圈；仅用于 radians-per-second。 */
  turnSpeed?: number;
  /** 每次转向动作所需秒数，默认 0.25；仅用于 seconds-per-turn。 */
  turnSecondsPerAction?: number;
  /** 开启后立即完成转向。 */
  teleport?: boolean;
};

export type DungeonPlayerTurnResult = {
  started: boolean;
  completed: boolean;
  turn: DungeonPlayerTurn;
  fromFacing: DungeonMapDirection;
  toFacing: DungeonMapDirection;
  blockedReason?: 'movement-in-progress';
};

const assertPositiveSpeed = (value: number, label: string): number => {
  if (!Number.isFinite(value) || value <= 0) throw new RangeError(`${label}必须是大于 0 的有限数值。`);
  return value;
};
const assertNonnegativeDuration = (value: number, label: string): number => {
  if (!Number.isFinite(value) || value < 0) throw new RangeError(`${label}必须是非负有限数值。`);
  return value;
};

const distance3d = (from: DungeonRuntimeWorldPosition, to: DungeonRuntimeWorldPosition): number => Math.hypot(
  to[0] - from[0], to[1] - from[1], to[2] - from[2],
);

const shortestAngleDelta = (from: number, to: number): number => {
  const fullTurn = Math.PI * 2;
  return ((to - from + Math.PI) % fullTurn + fullTurn) % fullTurn - Math.PI;
};

const lerp = (from: number, to: number, progress: number) => from + (to - from) * progress;

const BLOCKED_ATTEMPT_DISTANCE_RATIO = 0.22;
const BLOCKED_ATTEMPT_TILE_DURATION_RATIO = 0.35;

const resolveMovementDuration = (
  distance: number,
  direction: DungeonMovementDirection,
  options: DungeonPlayerMovementOptions,
): number => options.movementTimingMode === 'seconds-per-tile'
  ? assertPositiveSpeed(options.movementSecondsPerTile ?? 1, '每格移动耗时')
    * getDungeonMovementDirectionCost(direction)
  : distance / assertPositiveSpeed(options.movementSpeed ?? 6, '移动速度');

const resolveTurnDuration = (
  yawDelta: number,
  options: DungeonPlayerTurnOptions,
): number => {
  if (Math.abs(yawDelta) <= Number.EPSILON) return 0;
  return options.turnTimingMode === 'seconds-per-turn'
    ? assertPositiveSpeed(options.turnSecondsPerAction ?? 0.25, '每次转向耗时')
    : Math.abs(yawDelta) / assertPositiveSpeed(options.turnSpeed ?? Math.PI * 2, '转向速度');
};

/**
 * 随格步发生的转向不能比位移本身更晚结束，否则玩家会先停在目标格，
 * 再等待剩余旋转时间，破坏连续移动的匀速感。独立原地转向仍使用完整转向时长。
 */
const resolveStepTurnDuration = (
  yawDelta: number,
  movementDurationSeconds: number,
  options: DungeonPlayerMovementOptions,
): number => Math.min(movementDurationSeconds, resolveTurnDuration(yawDelta, options));

const beginClearPlayerStep = (
  runtime: DungeonRuntime,
  inspection: DungeonPlayerMovementResult,
  options: DungeonPlayerMovementOptions,
): { accepted: true; result: DungeonPlayerMovementResult }
  | { accepted: false; reason?: string; blockingEntityIds: readonly string[] } => {
  const { direction, from, to } = inspection;
  const fromWorldPosition: DungeonRuntimeWorldPosition = [...runtime.playerWorldPosition];
  const stepVector = getDungeonMovementDirectionVector(direction);
  const crossedSeam = insideMap(runtime,from) && insideMap(runtime,to)
    && (Math.abs(to.tileX-from.tileX)>1 || Math.abs(to.tileY-from.tileY)>1);
  const resolvedTarget = options.resolveWorldPosition(crossedSeam
    ? {tileX:from.tileX+stepVector.x,tileY:from.tileY+stepVector.y} : to);
  const toWorldPosition: DungeonRuntimeWorldPosition = [resolvedTarget[0], resolvedTarget[1], resolvedTarget[2]];
  const targetFacing = (options.faceMovementDirection ?? true)
    ? resolveDungeonCardinalFacing(direction) : runtime.playerFacing;
  const targetYaw = (options.faceMovementDirection ?? true)
    ? getDungeonMovementDirectionYaw(direction) : DIRECTION_YAWS[targetFacing];
  const yawDelta = shortestAngleDelta(runtime.playerWorldRotationY, targetYaw);
  const movementDurationSeconds = resolveMovementDuration(
    distance3d(fromWorldPosition, toWorldPosition), direction, options,
  );
  const turnDurationSeconds = resolveStepTurnDuration(yawDelta, movementDurationSeconds, options);
  if (options.teleport) {
    runtime.movementResolver.cancelActor(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID);
    runtime.traversal.moveActor(
      DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID,
      positionIndex(runtime, to),
      undefined,
      { allowOutsideMap: true, ignoreDynamicOccupancy: options.restrictMovementObstacles === false },
    );
    runtime.playerPosition = { ...to };
    runtime.playerWorldPosition = [...toWorldPosition];
    runtime.playerFacing = targetFacing;
    runtime.playerWorldRotationY += yawDelta;
    runtime.playerMovement = null;
    return { accepted: true, result: { started: true, completed: true, direction, from, to } };
  }
  const requestResult = runtime.movementResolver.requestMove({
    actorId: DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID,
    direction,
    durationSeconds: movementDurationSeconds,
    commitProgress: runtime.movementResolver.config.commitProgress,
    basePriority: runtime.movementResolver.config.playerBasePriority,
    progressWeight: runtime.movementResolver.config.progressWeight,
    checkStaticObstacles: options.restrictMovementObstacles ?? true,
    ignoreDynamicOccupancy: options.restrictMovementObstacles === false,
    ...(!insideMap(runtime, from) || !insideMap(runtime, to) ? { outsideMapStep: { toTileIndex: positionIndex(runtime, to) } } : {}),
  });
  if (!requestResult.accepted || !requestResult.request) {
    return { accepted: false, reason: requestResult.blockedReason, blockingEntityIds: requestResult.blockingEntityIds };
  }
  runtime.playerMovement = {
    kind: 'move',
    requestId: requestResult.request.id,
    direction,
    targetFacing,
    from,
    to,
    fromWorldPosition,
    toWorldPosition,
    fromWorldRotationY: runtime.playerWorldRotationY,
    toWorldRotationY: runtime.playerWorldRotationY + yawDelta,
    elapsedSeconds: 0,
    movementDurationSeconds,
    turnDurationSeconds,
  };
  return { accepted: true, result: { started: true, completed: false, direction, from, to } };
};

/**
 * 验证一次格步移动并创建运行时过渡。该函数不会在非瞬移模式下立刻提交目标格，
 * 调用方需要每帧调用 updateDungeonPlayerMovement()。
 */
export const startDungeonPlayerMovement = (
  runtime: DungeonRuntime,
  direction: DungeonMovementDirection,
  options: DungeonPlayerMovementOptions,
): DungeonPlayerMovementResult => {
  const inspection = inspectDungeonPlayerMovement(runtime, direction, options);
  let interactionFailure: DungeonPlayerMovementResult['interactionFailure'];
  let contactResponse: DungeonPlayerContactResponse | undefined;
  const { from, to } = inspection;
  if (inspection.blockedReason && (options.scriptedStep || inspection.blockedReason === 'movement-in-progress')) return inspection;
  const contactId = inspection.blockedReason === 'map-boundary' || inspection.blockedReason === 'movement-obstacle'
    ? createDungeonMovementAttemptId() : undefined;
  const report = (outcome: DungeonMovementAttemptOutcome, result = inspection) =>
    options.onMovementAttemptResolved?.({ ...result, attemptId: contactId ?? createDungeonMovementAttemptId(), outcome,
      ...(contactResponse ? { contactResponse } : {}) });
  if (contactId !== undefined && options.onBlockedAttempt?.(inspection, contactId)) {
    report('claimed');
    return { ...inspection, handled: true };
  }
  if (inspection.blockedReason === 'movement-obstacle') {
    const guides = (inspection.blockedObstacleIds ?? []).map(id => runtime.traversal.body(id))
      .filter(body => body?.enabled && body.blocksMovement && runtime.traversal.shouldActorsBlock(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID, body.id) && body.onPlayerPush === 'guide');
    if (guides.length) {
      const destinationDirections = new Set(guides.flatMap(body => {
        const output = body?.guideDirections?.[direction];
        return output ? [output] : [];
      }));
      contactResponse = {
        kind: 'guide', entityIds: guides.flatMap(body => body ? [body.entityId] : []),
        requestedDirection: direction, requestedTo: to,
        reason: destinationDirections.size ? 'guide-conflict' : 'guide-unconfigured',
      };
      if (destinationDirections.size === 1) {
        const [candidateDirection] = destinationDirections;
        const candidate = inspectDungeonPlayerMovement(runtime, candidateDirection, options);
        contactResponse = { ...contactResponse, candidateDirection, candidateTo: candidate.to,
          reason: candidate.traversalBlockedReason ?? candidate.blockedReason, blockingEntityIds: candidate.blockedObstacleIds };
        if (!candidate.blockedReason) {
          const step = beginClearPlayerStep(runtime, candidate, options);
          if (step.accepted === true) {
            report('guide-started', { ...step.result, blockedObstacleIds: inspection.blockedObstacleIds });
            return step.result;
          }
          contactResponse = { ...contactResponse, reason: step.reason ?? 'movement-obstacle', blockingEntityIds: step.blockingEntityIds };
        }
      }
    }
  }
  if (inspection.blockedReason === 'movement-obstacle' && !contactResponse && !options.teleport) {
    const world = runtime.traversal;
    const pushOptions = { playerContact: true, pushStrategy: options.pushStrategy };
    const selection = resolvePushTargets(world, DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID, positionIndex(runtime, to), pushOptions);
    const target = selection.blockers.length === 1 ? selection.blockers[0] : selection.targets[0];
    const actionKind = target?.onPlayerPush;
    if (target && (actionKind === 'swap' || actionKind === 'push')) {
      const offset = getDungeonMovementDirectionVector(direction);
      const candidateTo = actionKind === 'swap' ? from : isDungeonDiagonalDirection(direction) ? undefined
        : getDungeonRuntimeNeighbor(runtime.map, to, direction) ?? { tileX: to.tileX + offset.x, tileY: to.tileY + offset.y };
      contactResponse = { kind: actionKind, entityIds: actionKind === 'push' && selection.targets.length
        ? selection.targets.map(body => body.entityId) : [target.entityId], requestedDirection: direction,
        requestedTo: to, candidateDirection: direction, candidateTo };
    }
    if (target && (actionKind === 'swap' || actionKind === 'push' && !isDungeonDiagonalDirection(direction))) {
      // The group validates each participant separately. Walls still block the approach.
      const step = world.inspectStep(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID, positionIndex(runtime, from), direction,
        { ignoreBodyIds: actionKind === 'push' ? selection.blockers.map(b => b.id) : [target.id] });
      if (!step.blockedReason) {
        const walkingTileSeconds = resolveMovementDuration(distance3d(
          [...options.resolveWorldPosition(from)], [...options.resolveWorldPosition(to)]), direction, options);
        const duration = actionKind === 'swap'
          ? assertNonnegativeDuration(options.swapDurationSeconds ?? DEFAULT_SWAP_DURATION_SECONDS, '换位最短耗时')
          : Math.max(.08, walkingTileSeconds);
        const result = actionKind === 'push'
          ? runtime.movementResolver.requestPush(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID, direction, duration, pushOptions)
          : runtime.movementResolver.requestSwap(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID, target.id, duration,
            walkingTileSeconds, options.movementTimingMode !== 'seconds-per-tile' && !options.swapIgnorePresentationDistance,
            {sidestep:options.swapSidestep, basePriority:runtime.movementResolver.config.playerBasePriority,
              progressWeight:runtime.movementResolver.config.progressWeight});
        if (result.accepted) {
          report(actionKind === 'swap' ? 'swap-started' : 'push-started');
          if (options.faceMovementDirection ?? true) {
            runtime.playerFacing = resolveDungeonCardinalFacing(direction);
            runtime.playerWorldRotationY = getDungeonMovementDirectionYaw(direction);
          }
          const group = result.actionId && runtime.movementResolver.storage.groups?.get(result.actionId);
          const stayed = group && group.members[0].from === group.members[0].to;
          return { started: true, completed: false, direction, from,
            to: stayed ? from : to, actionId: result.actionId,
            actionKind, actionDurationSeconds: result.durationSeconds ?? duration };
        }
        interactionFailure = { kind: actionKind, reason: result.reason ?? 'blocked', blockingEntityIds: result.blockingEntityIds };
      } else {
        interactionFailure = { kind: actionKind, reason: step.blockedReason, blockingEntityIds: step.blockingEntityIds };
      }
    }
    if (contactResponse) contactResponse = { ...contactResponse,
      reason: interactionFailure?.reason ?? 'direction-not-supported', blockingEntityIds: interactionFailure?.blockingEntityIds };
  }
  // Action admission failed before a physical interaction began. Report the
  // executor's decision without staging a misleading collision animation.
  if (interactionFailure?.kind === 'swap'
    && (interactionFailure.reason === 'movement-in-progress' || interactionFailure.reason === 'priority-conflict')) {
    report('arbitration-rejected');
    return { ...inspection, interactionFailure };
  }
  const startBlockedAttempt = (
    blockedReason: 'map-boundary' | 'movement-obstacle' | 'direction-not-supported',
    blockedObstacleIds?: readonly string[],
  ): DungeonPlayerMovementResult => {
    if (options.teleport) {
      return { started: false, completed: false, direction, from, to, blockedReason, blockedObstacleIds };
    }
    const fromWorldPosition: DungeonRuntimeWorldPosition = [...runtime.playerWorldPosition];
    const resolvedTarget = options.resolveWorldPosition(to);
    const attemptedWorldPosition: DungeonRuntimeWorldPosition = [
      lerp(fromWorldPosition[0], resolvedTarget[0], BLOCKED_ATTEMPT_DISTANCE_RATIO),
      lerp(fromWorldPosition[1], resolvedTarget[1], BLOCKED_ATTEMPT_DISTANCE_RATIO),
      lerp(fromWorldPosition[2], resolvedTarget[2], BLOCKED_ATTEMPT_DISTANCE_RATIO),
    ];
    const targetFacing = (options.faceMovementDirection ?? true)
      ? resolveDungeonCardinalFacing(direction) : runtime.playerFacing;
    const targetYaw = (options.faceMovementDirection ?? true)
      ? getDungeonMovementDirectionYaw(direction) : DIRECTION_YAWS[targetFacing];
    const yawDelta = shortestAngleDelta(runtime.playerWorldRotationY, targetYaw);
    const attemptDistance = distance3d(fromWorldPosition, attemptedWorldPosition) * 2;
    const movementDurationSeconds = options.movementTimingMode === 'seconds-per-tile'
      ? assertPositiveSpeed(options.movementSecondsPerTile ?? 1, '每格移动耗时')
        * BLOCKED_ATTEMPT_TILE_DURATION_RATIO
      : attemptDistance / assertPositiveSpeed(options.movementSpeed ?? 6, '移动速度');
    runtime.playerMovement = {
      kind: 'blocked',
      direction,
      targetFacing,
      from,
      to: from,
      fromWorldPosition,
      toWorldPosition: attemptedWorldPosition,
      fromWorldRotationY: runtime.playerWorldRotationY,
      toWorldRotationY: runtime.playerWorldRotationY + yawDelta,
      elapsedSeconds: 0,
      movementDurationSeconds,
      turnDurationSeconds: resolveStepTurnDuration(yawDelta, movementDurationSeconds, options),
      blockedObstacleIds,
    };
    return { started: true, completed: false, direction, from, to, blockedReason, blockedObstacleIds };
  };
  if (inspection.blockedReason === 'map-boundary'
    || inspection.blockedReason === 'movement-obstacle'
    || inspection.blockedReason === 'direction-not-supported') {
    if (contactId !== undefined) report(isDungeonMovementArbitrationRejection(interactionFailure?.reason) ? 'arbitration-rejected' : 'blocked', {
      ...inspection, blockedObstacleIds: interactionFailure?.blockingEntityIds ?? inspection.blockedObstacleIds,
    });
    return { ...startBlockedAttempt(inspection.blockedReason, inspection.blockedObstacleIds),
      ...(interactionFailure ? { interactionFailure } : {}) };
  }
  const step = beginClearPlayerStep(runtime, inspection, options);
  if (step.accepted === true) return step.result;
  report(isDungeonMovementArbitrationRejection(step.reason) ? 'arbitration-rejected' : 'blocked', {
    ...inspection, blockedObstacleIds: step.blockingEntityIds,
  });
  if (options.scriptedStep) return { ...inspection, blockedReason: 'movement-obstacle', blockedObstacleIds: step.blockingEntityIds };
  return startBlockedAttempt(step.reason === 'map-boundary' ? 'map-boundary' : 'movement-obstacle', step.blockingEntityIds);
};

const resolveTurnFacing = (
  facing: DungeonMapDirection,
  turn: DungeonPlayerTurn,
): DungeonMapDirection => {
  const currentIndex = CLOCKWISE_DIRECTIONS.indexOf(facing);
  const offset = turn === 'left' ? -1 : turn === 'right' ? 1 : 2;
  return CLOCKWISE_DIRECTIONS[(currentIndex + offset + CLOCKWISE_DIRECTIONS.length) % CLOCKWISE_DIRECTIONS.length];
};

/** 创建一次原地转向；使用相同的逐帧更新函数推进连续旋转。 */
export const startDungeonPlayerTurn = (
  runtime: DungeonRuntime,
  turn: DungeonPlayerTurn,
  options: DungeonPlayerTurnOptions = {},
): DungeonPlayerTurnResult => {
  const fromFacing = runtime.playerFacing;
  const toFacing = resolveTurnFacing(fromFacing, turn);
  if (runtime.playerMovement || runtime.movementResolver.isBusy(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID)) {
    return { started: false, completed: false, turn, fromFacing, toFacing, blockedReason: 'movement-in-progress' };
  }
  const yawDelta = shortestAngleDelta(runtime.playerWorldRotationY, DIRECTION_YAWS[toFacing]);
  const position = { ...runtime.playerPosition };
  const worldPosition: DungeonRuntimeWorldPosition = [...runtime.playerWorldPosition];
  runtime.playerMovement = {
    kind: 'turn',
    direction: toFacing,
    targetFacing: toFacing,
    from: position,
    to: position,
    fromWorldPosition: worldPosition,
    toWorldPosition: [...worldPosition],
    fromWorldRotationY: runtime.playerWorldRotationY,
    toWorldRotationY: runtime.playerWorldRotationY + yawDelta,
    elapsedSeconds: 0,
    movementDurationSeconds: 0,
    turnDurationSeconds: resolveTurnDuration(yawDelta, options),
  };
  if (options.teleport) {
    updateDungeonPlayerMovement(runtime, Number.POSITIVE_INFINITY);
    return { started: true, completed: true, turn, fromFacing, toFacing };
  }
  return { started: true, completed: false, turn, fromFacing, toFacing };
};

/** 每帧推进当前移动过程，并在位置和转向都结束后提交权威格子位置与朝向。 */
export const updateDungeonPlayerMovement = (
  runtime: DungeonRuntime,
  deltaSeconds: number,
): DungeonPlayerMovementUpdateResult => {
  const movement = runtime.playerMovement;
  if (!movement) {
    return {
      active: false,
      completed: false,
      movementProgress: 1,
      turnProgress: 1,
      consumedSeconds: 0,
      remainingSeconds: deltaSeconds,
    };
  }
  if ((!Number.isFinite(deltaSeconds) && deltaSeconds !== Number.POSITIVE_INFINITY) || deltaSeconds < 0) {
    throw new RangeError('移动帧时间必须是非负数。');
  }
  if ((movement.kind === 'move' || movement.kind === 'rollback') && movement.requestId) {
    if (deltaSeconds === Number.POSITIVE_INFINITY) {
      throw new RangeError('仲裁移动不支持无限帧时间；瞬移应在开始移动时处理。');
    }
    const activeRequest = runtime.movementResolver.getActiveRequest(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID);
    if (activeRequest?.state === 'rollback') movement.kind = 'rollback';
    const advance = movement.positionCompleted
      ? {
        active: false, completed: true, committed: false, rolledBack: movement.kind === 'rollback',
        visualProgress: movement.kind === 'rollback' ? 0 : 1,
        consumedSeconds: 0, remainingSeconds: deltaSeconds,
      }
      : runtime.movementResolver.advanceActor(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID, deltaSeconds);
    if (!activeRequest && !advance.completed && !movement.positionCompleted) {
      const body=runtime.traversal.body?.(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID);
      runtime.playerMovement=null;
      if(body) {
        runtime.playerPosition={tileX:body.logicalPosition.tileX,tileY:body.logicalPosition.tileY};
        if(runtime.movementResolver.worldPositionFor)runtime.playerWorldPosition=runtime.movementResolver.worldPositionFor(body.pose.x,body.pose.y);
      }
      return {active:false,completed:false,movementProgress:1,turnProgress:1,
        consumedSeconds:0,remainingSeconds:deltaSeconds};
    }
    const rotationConsumedSeconds = Math.min(
      deltaSeconds,
      Math.max(0, movement.turnDurationSeconds - movement.elapsedSeconds),
    );
    const consumedSeconds = Math.max(advance.consumedSeconds, rotationConsumedSeconds);
    movement.elapsedSeconds += consumedSeconds;
    if (advance.state === 'rollback') movement.kind = 'rollback';
    if (advance.committed) {
      runtime.playerPosition = { ...movement.to };
      runtime.playerFacing = movement.targetFacing;
    }
    if (advance.completed) movement.positionCompleted = true;
    const positionProgress = movement.positionCompleted
      ? movement.kind === 'rollback' ? 0 : 1
      : advance.visualProgress;
    const turnProgress = movement.turnDurationSeconds <= 0
      ? 1 : Math.min(1, movement.elapsedSeconds / movement.turnDurationSeconds);
    runtime.playerWorldPosition = [
      lerp(movement.fromWorldPosition[0], movement.toWorldPosition[0], positionProgress),
      lerp(movement.fromWorldPosition[1], movement.toWorldPosition[1], positionProgress),
      lerp(movement.fromWorldPosition[2], movement.toWorldPosition[2], positionProgress),
    ];
    runtime.playerWorldRotationY = lerp(movement.fromWorldRotationY, movement.toWorldRotationY, turnProgress);
    const completed = movement.positionCompleted === true && turnProgress >= 1;
    if (completed) {
      if (movement.kind === 'rollback') runtime.playerPosition = { ...movement.from };
      runtime.playerFacing = movement.targetFacing;
      runtime.playerMovement = null;
      const body=runtime.traversal.body?.(DUNGEON_PLAYER_TRAVERSAL_ACTOR_ID);
      if(body&&runtime.movementResolver.worldPositionFor)runtime.playerWorldPosition=runtime.movementResolver.worldPositionFor(body.pose.x,body.pose.y);
    }
    return {
      active: !completed,
      completed,
      movementProgress: positionProgress,
      turnProgress,
      consumedSeconds,
      remainingSeconds: completed ? Math.max(0, deltaSeconds - consumedSeconds) : 0,
    };
  }
  const totalDurationSeconds = Math.max(movement.movementDurationSeconds, movement.turnDurationSeconds);
  const secondsUntilComplete = Math.max(0, totalDurationSeconds - movement.elapsedSeconds);
  const consumedSeconds = deltaSeconds === Number.POSITIVE_INFINITY
    ? secondsUntilComplete
    : Math.min(deltaSeconds, secondsUntilComplete);
  movement.elapsedSeconds += consumedSeconds;
  const movementProgress = movement.movementDurationSeconds <= 0
    ? 1 : Math.min(1, movement.elapsedSeconds / movement.movementDurationSeconds);
  const turnProgress = movement.turnDurationSeconds <= 0
    ? 1 : Math.min(1, movement.elapsedSeconds / movement.turnDurationSeconds);
  const positionProgress = movement.kind === 'blocked'
    ? (movementProgress <= 0.5 ? movementProgress * 2 : (1 - movementProgress) * 2)
    : movementProgress;
  runtime.playerWorldPosition = movement.kind === 'turn'
    ? [...movement.fromWorldPosition]
    : [
      lerp(movement.fromWorldPosition[0], movement.toWorldPosition[0], positionProgress),
      lerp(movement.fromWorldPosition[1], movement.toWorldPosition[1], positionProgress),
      lerp(movement.fromWorldPosition[2], movement.toWorldPosition[2], positionProgress),
    ];
  runtime.playerWorldRotationY = lerp(movement.fromWorldRotationY, movement.toWorldRotationY, turnProgress);
  const completed = movementProgress >= 1 && turnProgress >= 1;
  if (completed) {
    runtime.playerPosition = { ...movement.to };
    runtime.playerFacing = movement.targetFacing;
    runtime.playerMovement = null;
  }
  const remainingSeconds = completed
    ? deltaSeconds === Number.POSITIVE_INFINITY
      ? 0
      : Math.max(0, deltaSeconds - consumedSeconds)
    : 0;
  return {
    active: !completed,
    completed,
    movementProgress,
    turnProgress,
    consumedSeconds,
    remainingSeconds,
  };
};

/** 兼容需要立即完成单步移动的调用；新运行时应使用 start + update。 */
export const moveDungeonPlayer = (
  runtime: DungeonRuntime,
  direction: DungeonMovementDirection,
  options: DungeonPlayerMovementOptions,
): DungeonPlayerMovementResult => startDungeonPlayerMovement(runtime, direction, { ...options, teleport: true });

export const resolveDungeonPlayerRelativeMovementDirection = (
  facing: DungeonMapDirection,
  movement: DungeonPlayerRelativeMovement,
): DungeonMapDirection => {
  const currentIndex = CLOCKWISE_DIRECTIONS.indexOf(facing);
  const offset = movement === 'forward' ? 0 : movement === 'right' ? 1 : movement === 'backward' ? 2 : -1;
  return CLOCKWISE_DIRECTIONS[(currentIndex + offset + CLOCKWISE_DIRECTIONS.length) % CLOCKWISE_DIRECTIONS.length];
};

/** 按玩家当前朝向执行前进、后退或横移；不会改变玩家朝向。 */
export const startDungeonPlayerRelativeMovement = (
  runtime: DungeonRuntime,
  movement: DungeonPlayerRelativeMovement,
  options: DungeonPlayerMovementOptions,
): DungeonPlayerMovementResult => startDungeonPlayerMovement(
  runtime,
  resolveDungeonPlayerRelativeMovementDirection(runtime.playerFacing, movement),
  { ...options, faceMovementDirection: false },
);
