import type { DungeonAgentCommands } from '../../../../core/dungeon-agent/dungeonAgentControl.ts';
import {
  normalizeDungeonAgentControllerParameters,
  type DungeonAgentControllerRegistry,
} from '../../../../core/dungeon-agent/dungeonAgent.controllers.ts';
import type { DungeonRuntime } from '../../../../core/dungeon-runtime/dungeonRuntime.types.ts';
import { bindServiceActions } from '../../../kit/serviceActions.ts';
import { readMotion, validateMotion } from '../../../../core/dungeon-actions/pushMotion.ts';
import type { PushPolicy } from '../../../../core/entity/components/spatial-body.component.ts';
import { DUNGEON_PLAYER_TARGET_ID } from '../../../../core/dungeon-interaction/dungeonActorAction.ts';
import { agents, playerPolicies } from './dungeon.service-actions.ts';

function policyPatch(input: Readonly<Record<string, unknown>>, agent: boolean): PushPolicy | undefined {
  const patch: PushPolicy = readMotion(input, agent);
  const errors = validateMotion(patch);
  if (errors.length) throw Error(errors.join(' '));
  if (input.pushStrategy !== undefined) patch.pushStrategy = input.pushStrategy as PushPolicy['pushStrategy'];
  if (input.pushPriority !== undefined) patch.pushPriority = input.pushPriority as number;
  if (agent && input.receivedPushStrategy !== undefined)
    patch.receivedPushStrategy = input.receivedPushStrategy as PushPolicy['receivedPushStrategy'];
  return Object.keys(patch).length ? patch : undefined;
}

export function playerPushActions(runtime: (id?: number) => DungeonRuntime, changed: () => void) {
  function apply(id?: number, patch?: PushPolicy) {
    const session = runtime(id);
    const player = session.traversal.body(DUNGEON_PLAYER_TARGET_ID);
    if (!player?.enabled || session.movementResolver.isBusy(player.id)) throw Error('玩家不可用或正在移动。');
    player.pushPolicyOverride = patch ? { ...player.pushPolicyOverride, ...patch } : undefined;
    changed();
    return true;
  }
  return bindServiceActions(playerPolicies, {
    'player.set-push-policy': (p, o) => {
      const patch = policyPatch(p, false);
      if (!patch) throw Error('请指定推动策略或优先级。');
      return apply(o.sessionId, patch);
    },
    'player.reset-push-policy': (_, o) => apply(o.sessionId),
  });
}

type Change = PushPolicy & {
  resetPushPolicy?: boolean;
  entityId: string;
  controllerId?: string;
  parameters?: Record<string, unknown>;
  tileId?: string;
  facing?: DungeonRuntime['playerFacing'];
  stackPriority?: number;
  resetController?: boolean;
  resetFacing?: boolean;
  resetPosition?: boolean;
  resetStackPriority?: boolean;
};
type Session = { commands: DungeonAgentCommands; registry: DungeonAgentControllerRegistry; changed(): void };

export function configureAgents({ commands, registry, changed }: Session, changes: Change[]) {
  const { traversal: world, movementResolver: engine, agentIndexByEntityId, agents: rows } = commands.state;
  const seen = new Set<string>();
  const plans = changes.map((change) => {
    const { entityId: id, controllerId, tileId } = change;
    if (seen.has(id)) throw Error('重复的 Agent ' + id);
    seen.add(id);
    const agent = rows[agentIndexByEntityId.get(id) ?? -1];
    const body = world.body(id);
    if (!agent?.enabled || !body?.enabled || !world.actors.has(id)) throw Error('Agent 不可用 ' + id);
    if (agent.movement || engine.isBusy(id)) throw Error(id + ' 正在移动，请稍后重试。');
    if (
      (change.resetController && controllerId) ||
      (change.resetPosition && tileId) ||
      (change.resetFacing && change.facing) ||
      (change.resetStackPriority && change.stackPriority !== undefined) ||
      (change.parameters && !controllerId)
    )
      throw Error(id + ' 的设置冲突或缺少控制器。');
    const policy = policyPatch(change, true);
    if (policy && change.resetPushPolicy) throw Error(id + ' 不能同时设置和恢复推动规则。');
    const controller = controllerId ? registry.get(controllerId) : undefined;
    if (controllerId && !controller) throw Error('找不到控制器 ' + controllerId);
    const parameters = controller
      ? normalizeDungeonAgentControllerParameters(controller, change.parameters ?? {})
      : undefined;
    const to = change.resetPosition
      ? agent.binding.initialTileIndex
      : tileId
        ? world.map.topology.tileIndexById.get(tileId)
        : undefined;
    if ((tileId || change.resetPosition) && (to === undefined || to < 0 || !world.map.topology.tileIds[to]))
      throw Error(id + ' 的落点无效。');
    return {
      change,
      policy,
      agent,
      body,
      controller,
      parameters,
      landing: to === undefined ? undefined : { actorId: id, to },
    };
  });
  // Only moving members vacate their old cells. Validate all final cells before committing any changes.
  const moves = plans.flatMap((plan) => (plan.landing ? [plan.landing] : []));
  const moving = new Set(moves.map((m) => m.actorId));
  for (const [index, { actorId: id, to }] of moves.entries()) {
    if (
      world.landingBlockers(to, id).some((other) => !moving.has(other))
    )
      throw Error(id + ' 的落点被占用。');
    if (engine.placementReserved(id,to,moving))
      throw Error(id + ' 的落点已被预约。');
    for (const peer of moves.slice(0, index)) {
      if (
        world.placementConflict(id,to,peer.actorId,peer.to)
      )
        throw Error('组内落点冲突 ' + id + ' / ' + peer.actorId);
    }
  }
  if (moves.length) world.commitGroup(moves);
  for (const { change, policy, agent, controller, parameters, landing, body } of plans) {
    const id = change.entityId;
    if (controller) commands.setController(id, controller, parameters);
    else if (change.resetController) commands.resetController(id);
    // commitGroup updates occupancy. Teleport also synchronizes spatial poses and clears navigation.
    if (landing) commands.teleport(id, landing.to);
    if (change.resetFacing) agent.facing = agent.binding.gridAgent.initialFacing;
    else if (change.facing) agent.facing = change.facing;
    if (change.resetStackPriority) agent.stackPriorityOverride = undefined;
    else if (change.stackPriority !== undefined) agent.stackPriorityOverride = change.stackPriority;
    if (change.resetPushPolicy) body.pushPolicyOverride = undefined;
    else if (policy) body.pushPolicyOverride = { ...body.pushPolicyOverride, ...policy };
    if (landing) engine.projectBody(body);
  }
  changed();
  return true;
}

export function agentActions(session: (loadId?: number) => Session) {
  return bindServiceActions(agents, {
    'agent.set-push-policy': (p, o) => {
      const patch = policyPatch(p, true);
      if (!patch) throw Error('请指定推动策略或优先级。');
      return configureAgents(session(o.sessionId), [{ entityId: p.entityId as string, ...patch }]);
    },
    'agent.reset-push-policy': (p, o) =>
      configureAgents(session(o.sessionId), [{ entityId: p.entityId as string, resetPushPolicy: true }]),
    'agent.configure-group': (p, o) => configureAgents(session(o.sessionId), p.agents as Change[]),
    'agent.reset': (
      { entityIds, resetController, resetPosition, resetFacing, resetStackPriority, resetPushPolicy },
      o,
    ) =>
      configureAgents(
        session(o.sessionId),
        (entityIds as string[]).map(
          (entityId) =>
            ({
              entityId,
              resetController,
              resetPosition,
              resetFacing,
              resetStackPriority,
              resetPushPolicy,
            }) as Change,
        ),
      ),
    'agent.set-controller': ({ entityId, controllerId, parameters }, o) =>
      configureAgents(session(o.sessionId), [{ entityId, controllerId, parameters } as Change]),
    'agent.reset-controller': (p, o) =>
      configureAgents(session(o.sessionId), [{ entityId: p.entityId as string, resetController: true }]),
    'agent.set-stack-priority': (p, o) =>
      configureAgents(session(o.sessionId), [
        { entityId: p.entityId as string, stackPriority: p.priority as number },
      ]),
    'agent.reset-stack-priority': (p, o) =>
      configureAgents(session(o.sessionId), [{ entityId: p.entityId as string, resetStackPriority: true }]),
  });
}
