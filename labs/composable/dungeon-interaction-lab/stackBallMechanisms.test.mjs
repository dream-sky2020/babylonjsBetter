import { buildPushPreview } from '../../../core/dungeon-actions/pushPlan.ts';
import { resolveParameters } from '../../../core/dungeon-actions/pushMotion.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { agentActions, playerPushActions } from '../../modules/dungeon/dungeon-map-loader/agentActions.ts';
import { LabServiceRegistry } from '../../kit/labServiceRegistry.ts';
import { createDungeonInteractionControl } from '../../../core/dungeon-interaction/dungeonInteractionControl.ts';
import { validateDungeonMapDocumentV2 } from '../../../core/map-document/dungeonMapDocument.validation.ts';
import { parseDungeonMapDocumentV3 } from '../../../core/map-document/dungeonMapDocument.storageV3.ts';
import {
  createDungeonRuntime,
  setDungeonRuntimePlayerPosition,
} from '../../../core/dungeon-runtime/dungeonRuntime.ts';
import { DungeonAgentSystem } from '../../../core/dungeon-agent/dungeonAgentSystem.ts';
import { createDungeonAgentControl } from '../../../core/dungeon-agent/dungeonAgentControl.ts';
import { createDefaultDungeonAgentControllerRegistry } from '../../../core/dungeon-agent/dungeonAgent.controllers.ts';
import { resolveDungeonDocumentPlayerSpawn } from '../../../core/dungeon-player-spawn/dungeonPlayerSpawn.document.ts';
import { startDungeonPlayerMovement } from '../../../core/dungeon-player-movement/dungeonPlayerMovement.ts';
import { allocateDungeonAgentStorage } from '../../modules/dungeon/dungeon-agent/dungeonAgentStorage.memory.ts';
import { readDungeonEntityVisuals } from '../../../core/dungeon-visual-object/dungeonVisualDocument.ts';

test('红蓝球自动相遇、穿过、折返，手动固定后支持 A/B 推动并同步重启', () => {
  const doc = parseDungeonMapDocumentV3(
    JSON.parse(fs.readFileSync('config/dungeonMapPresets/dungeon_interaction_test.json')),
  );
  assert.deepEqual(validateDungeonMapDocumentV2(doc), []);
  const spawn = resolveDungeonDocumentPlayerSpawn(doc, {
    'interaction-main-ground': JSON.parse(
      fs.readFileSync('config/sceneEnvironmentPresets/interaction-main-ground.json'),
    ),
  });
  const red = 'stack-ball-west',
    blue = 'stack-ball-east';
  const visuals = readDungeonEntityVisuals(doc);
  assert.deepEqual(visuals.errors, []);
  const objects = [red, blue].map((id) => visuals.definitions.get(id).objects[0]);
  assert.ok(objects.every((o) => o.kind === 'geometry' && o.geometry.primitive === 'sphere' && o.followStackPriority));
  assert.notEqual(objects[0].color, objects[1].color);
  for (const strategy of ['top-only', 'all']) {
    const { runtime, system, services, press, data, commitCount } = fixture(doc, spawn);
    const origin = 14 * runtime.map.width + 7;
    const order = () => runtime.traversal.getStackAt(origin);
    const tick = (n) => {
      for (let i = 0; i < n; i++) system.update(0.1);
    };
    const positions = () => [red, blue].map((id) => runtime.traversal.body(id).tileIndex - origin);
    const waitAt = (left, right) => {
      for (let i = 0; i < 75; i++) {
        const [r, b] = positions();
        if (r === left && b === right && ![red, blue].some((id) => runtime.movementResolver.isBusy(id))) return;
        tick(1);
      }
      assert.fail(`未按时到达 ${left},${right}，实际 ${positions()}`);
    };
    assert.deepEqual(positions(), [-2, 2]);
    for (let lap = 0; lap < 2; lap++) {
      waitAt(0, 0);
      assert.deepEqual(order(), [blue, red]);
      tick(22);
      assert.deepEqual(order(), [blue, red]);
      waitAt(2, -2);
      waitAt(0, 0);
      waitAt(-2, 2);
    }
    assert.throws(
      () =>
        services.invokeAction('agent.configure-group', {
          agents: [
            { entityId: red, tileId: 'tile:7,14', controllerId: 'stationary' },
            { entityId: blue, controllerId: 'missing' },
          ],
        }),
      /控制器/,
    );
    assert.deepEqual(positions(), [-2, 2]);
    assert.throws(() => services.invokeAction('agent.reset', { entityIds: [red, red] }), /重复/);
    assert.throws(
      () => services.invokeAction('agent.set-stack-priority', { entityId: blue, priority: 1.5 }),
      /优先级/,
    );
    const reserved = runtime.traversal.pathReservationsByTile[origin];
    reserved.set('$dungeon-player', 1);
    assert.throws(() => press(6), /预约/);
    reserved.delete('$dungeon-player');
    assert.equal(system.state.agents[system.state.agentIndexByEntityId.get(red)].controllerOverride, undefined);
    assert.deepEqual(positions(), [-2, 2]);
    assert.equal(commitCount(), 0);
    assert.equal(press(6), true);
    assert.equal(services.invokeAction('agent.set-stack-priority', { entityId: blue, priority: 20 }), true);
    tick(100);
    assert.deepEqual(order(), [red, blue]);
    setDungeonRuntimePlayerPosition(runtime, { tileX: 7, tileY: 13 });
    const attempt = startDungeonPlayerMovement(runtime, 'south', {
      pushStrategy: strategy,
      movementTimingMode: 'seconds-per-tile',
      movementSecondsPerTile: 0.2,
      resolveWorldPosition: (p) => [p.tileX, 0, p.tileY],
    });
    assert.equal(attempt.actionKind, 'push');
    assert.throws(() => press(8), /移动/);
    runtime.movementResolver.tick(1);
    assert.deepEqual(positions(), strategy === 'all' ? [16, 16] : [0, 16]);
    assert.equal(runtime.playerPosition.tileY, strategy === 'all' ? 14 : 13);
    if (strategy === 'all') {
      assert.throws(() => press(6), /占用/);
      assert.deepEqual(positions(), [16, 16]);
      setDungeonRuntimePlayerPosition(runtime, { tileX: 7, tileY: 13 });
    }
    assert.equal(press(8), true);
    assert.deepEqual(positions(), [-2, 2]);
    waitAt(0, 0);
    assert.deepEqual(order(), [red, blue]);
    waitAt(2, -2);
    assert.equal(commitCount(), 3);
    assert.equal(services.invokeAction('agent.reset-stack-priority', { entityId: blue }), true);
    assert.equal(data.state.agents.get(blue).stackPriorityOverride, undefined);
    assert.equal(
      services.invokeAction('agent.set-controller', { entityId: red, controllerId: 'stationary' }),
      true,
    );
    assert.equal(
      system.state.agents[system.state.agentIndexByEntityId.get(red)].controllerOverride.controllerId,
      'stationary',
    );
    assert.equal(services.invokeAction('agent.reset-controller', { entityId: red }), true);
    assert.equal(system.state.agents[system.state.agentIndexByEntityId.get(red)].controllerOverride, undefined);
  }
});

function fixture(doc, spawn) {
  const runtime = createDungeonRuntime(doc, spawn);
  const data = allocateDungeonAgentStorage(1, doc.identity.presetKey, runtime);
  const system = new DungeonAgentSystem(runtime, createDefaultDungeonAgentControllerRegistry(), data.storage);
  const control = createDungeonAgentControl(() => ({ system, loadId: 1, map: runtime.map }));
  const registry = new LabServiceRegistry();
  registry.setPhase('setup');
  let commits = 0;
  registry.scope('dungeon-map-loader', new Set()).set(
    'agent-control',
    control,
    agentActions(() => ({
      commands: control.acquire(1),
      registry: system.registry,
      changed() {
        commits++;
      },
    })),
  );
  registry.scope('dungeon-map-loader', new Set()).set(
    'actor-control',
    {},
    playerPushActions(
      () => runtime,
      () => {
        commits++;
      },
    ),
  );
  registry.setPhase('ready');
  const services = registry.scope('dungeon-map-action-executor', new Set());
  const interactions = createDungeonInteractionControl(() => ({
    loadId: 1,
    map: runtime.map,
    world: runtime.traversal,
    facing: () => undefined,
    moving: (id) => runtime.movementResolver.isBusy(id),
  }));
  const press = (tileX, tileY = 12) => {
    const [match] = interactions.find({
      loadId: 1,
      trigger: 'interact',
      position: { tileX, tileY },
      facing: 'south',
    });
    assert.equal(match.action.type, 'service');
    assert.ok(!match.once);
    return services.invokeAction(match.action.commandId, match.action.parameters, { sessionId: 1 });
  };

  return { runtime, system, services, press, data, commands: control.acquire(1), commitCount: () => commits };
}

test('南侧两组可独立切换和复位，玩家强化覆盖目标，恢复后重新按实体仲裁', () => {
  const doc = parseDungeonMapDocumentV3(
    JSON.parse(fs.readFileSync('config/dungeonMapPresets/dungeon_interaction_test.json')),
  );
  const spawn = resolveDungeonDocumentPlayerSpawn(doc, {
    'interaction-main-ground': JSON.parse(
      fs.readFileSync('config/sceneEnvironmentPresets/interaction-main-ground.json'),
    ),
  });
  const { runtime, press, services } = fixture(doc, spawn);
  function push(x, all) {
    const tag = x === 3 ? 'west' : 'east';
    setDungeonRuntimePlayerPosition(runtime, { tileX: x, tileY: 13 });
    const result = startDungeonPlayerMovement(runtime, 'south', {
      movementTimingMode: 'seconds-per-tile',
      movementSecondsPerTile: 0.2,
      resolveWorldPosition: (p) => [p.tileX, 0, p.tileY],
    });
    assert.equal(result.actionKind, 'push');
    runtime.movementResolver.tick(1);
    const y = (part) => runtime.traversal.body('push-' + tag + '-' + part).logicalPosition.tileY;
    assert.deepEqual([y('top'), y('base'), runtime.playerPosition.tileY], all ? [15, 15, 14] : [15, 14, 13]);
    setDungeonRuntimePlayerPosition(runtime, { tileX: x + 1, tileY: 12 });
    assert.equal(press(x + 1), true);
    assert.deepEqual([y('top'), y('base')], [14, 14]);
  }
  push(3, false);
  push(11, true);
  press(2);
  press(10);
  push(3, true);
  push(11, false);
  push(3, false);
  push(11, true);
  press(6, 17);
  push(3, true);
  press(8, 17);
  push(3, false);
  const id = 'push-west-base';
  press(2);
  services.invokeAction('agent.reset-push-policy', { entityId: id });
  push(3, false);
  assert.throws(
    () =>
      services.invokeAction('agent.configure-group', {
        agents: [
          { entityId: id, pushPriority: 99 },
          { entityId: 'push-west-top', resetPushPolicy: true, pushPriority: 0 },
        ],
      }),
    /同时/,
  );
  assert.throws(
    () => services.invokeAction('agent.set-push-policy', { entityId: id, pushPriority: 0.5 }),
    /优先级/,
  );
  assert.throws(() => services.invokeAction('player.set-push-policy', { pushStrategy: 'inherit' }), /策略/);
  assert.equal(runtime.traversal.body(id).pushPolicyOverride, undefined);
  services.invokeAction('agent.configure-group', {
    agents: [{ entityId: id, receivedPushStrategy: 'all', pushPriority: 50, pushStrategy: 'top-only' }],
  });
  push(3, true);
});

test('五个运动机关走地图指令，持续接触跨格、松开归位、冲击原地及惯性逐格衰减', () => {
  const doc = parseDungeonMapDocumentV3(
    JSON.parse(fs.readFileSync('config/dungeonMapPresets/dungeon_interaction_test.json')),
  );
  const spawn = resolveDungeonDocumentPlayerSpawn(doc, {
    'interaction-main-ground': JSON.parse(
      fs.readFileSync('config/sceneEnvironmentPresets/interaction-main-ground.json'),
    ),
  });
  const { runtime, press, services, commands } = fixture(doc, spawn);
  const engine = runtime.movementResolver,
    world = runtime.traversal;
  engine.worldPositionFor = (x, y) => [x, 0, y];
  const player = world.body('$dungeon-player'),
    top = world.body('push-east-top'),
    base = world.body('push-east-base');
  function select(x) {
    setDungeonRuntimePlayerPosition(runtime, { tileX: x, tileY: 10 });
    assert.equal(press(x, 10), true);
    setDungeonRuntimePlayerPosition(runtime, { tileX: 11, tileY: 13 });
  }
  function push() {
    const result = startDungeonPlayerMovement(runtime, 'south', {
      movementTimingMode: 'seconds-per-tile',
      movementSecondsPerTile: 0.4,
      resolveWorldPosition: (p) => [p.tileX, 0, p.tileY],
    });
    assert.equal(result.actionKind, 'push');
    return engine.storage.groups.get(result.actionId);
  }
  // The default east stack and the blue switch both start at full shared speed.
  setDungeonRuntimePlayerPosition(runtime, { tileX: 11, tileY: 13 });
  for (const useSwitch of [false, true]) {
    if (useSwitch) select(8);
    for (let tile = 0; tile < 2; tile++) {
      const group = push();
      assert.equal(group.motion.mode, 'sync');
      assert.equal(group.duration, 0.4);
      for (let frame = 1; frame <= 24; frame++) {
        engine.tick(1 / 60);
        const y = 13 + tile + frame / 24;
        for (const body of [player, top, base]) {
          const expected = body === player ? y : y + 1;
          assert.ok(Math.abs(body.pose.y - expected) < 1e-8);
          assert.ok(Math.abs(body.worldPosition[2] - expected) < 1e-8);
          assert.equal(body.presentationOffset, undefined);
        }
      }
      assert.equal(group.status, 'completed');
    }
    engine.tick(0.5);
    assert.equal(player.pose.y, 15);
    assert.equal(top.pose.y, 16);
    assert.equal(base.pose.y, 16);
  }
  select(9);
  assert.equal(push().motion.mode, 'step');
  engine.tick(1);
  assert.deepEqual([player.logicalPosition.tileY, top.logicalPosition.tileY], [14, 15]);
  select(10);
  const first = push();
  assert.equal(first.motion.mode, 'continuous');
  const contact = first.duration * first.segmentEndProgress[0];
  engine.tick(contact);
  const spacing = () => top.worldPosition[2] - player.worldPosition[2];
  const distance = spacing();
  assert.ok(distance > 0 && distance < 1);
  engine.tick(first.duration - contact);
  assert.ok(Math.abs(spacing() - distance) < 1e-6);
  const second = push();
  assert.equal(second.motion.resumed, true);
  assert.ok(Math.abs(second.duration - 0.4) < 1e-6);
  engine.tick(0.2);
  assert.ok(Math.abs(spacing() - distance) < 1e-6);
  engine.tick(0.2);
  assert.ok(Math.abs(spacing() - distance) < 1e-6);
  engine.tick(1);
  assert.equal(spacing(), 1);
  assert.equal(player.presentationOffset, undefined);
  select(11);
  assert.equal(push().motion.mode, 'impulse');
  engine.tick(1);
  assert.deepEqual(
    [player.logicalPosition.tileY, top.logicalPosition.tileY, base.logicalPosition.tileY],
    [13, 15, 15],
  );
  select(12);
  const slides = [];
  const off = engine.subscribeGroupCompleted((g) => slides.push(g));
  assert.equal(push().motion.mode, 'inertia');
  engine.tick(2);
  off();
  assert.deepEqual(
    slides.map((g) => g.motion.slide),
    [0, 1, 2],
  );
  assert.ok(slides[2].duration > slides[1].duration);
  assert.deepEqual(
    [player.logicalPosition.tileY, top.logicalPosition.tileY, base.logicalPosition.tileY],
    [13, 17, 17],
  );
  select(12);
  world.moveActor('push-west-top', 16 * runtime.map.width + 11);
  const obstacle = world.body('push-west-top');
  world.spatial.colliders.get(obstacle.colliderIds[0]).collisionLayer = 1;
  world.spatial.colliders.get(obstacle.colliderIds[0]).collisionMask = 0xffffffff;
  push();
  engine.tick(2);
  assert.deepEqual([top.logicalPosition.tileY, base.logicalPosition.tileY], [15, 15]);
  assert.throws(() => services.invokeAction('player.set-push-policy', { pushSpeed: 0 }), /速度/);
  assert.throws(
    () => services.invokeAction('agent.set-push-policy', { entityId: top.id, pushSlideTiles: 33 }),
    /格数/,
  );
  assert.throws(
    () =>
      services.invokeAction('agent.configure-group', {
        agents: [{ entityId: top.id, receivedPushMode: 'unknown' }],
      }),
    /模式/,
  );
  commands.teleport('push-west-top', 13 * runtime.map.width + 2);
  select(10);
  services.invokeAction('player.set-push-policy', {
    pushPriority: 90,
    pushMode: 'impulse',
    pushSpeed: 2,
    pushStrategy: 'all',
  });
  assert.equal(push().motion.mode, 'impulse');
  engine.tick(1);
  press(8, 17);
  press(12);
  assert.equal(top.pushPolicyOverride, undefined);
  setDungeonRuntimePlayerPosition(runtime, { tileX: 12, tileY: 12 });
  services.invokeAction('agent.set-push-policy', {
    entityId: 'test-push-agent',
    pushStrategy: 'all',
    pushMode: 'continuous',
    pushPriority: 80,
  });
  commands.teleport('test-push-agent', 13 * runtime.map.width + 11);
  const start = commands.push('test-push-agent', 'south', 0.4);
  assert.ok(start.accepted);
  const next = [];
  const unsubscribe = engine.subscribeGroupCompleted((group) => {
    if (group.id === start.actionId) next.push(commands.push('test-push-agent', 'south', 0.4));
  });
  engine.tick(2);
  unsubscribe();
  assert.equal(engine.storage.groups.get(next[0].actionId).motion.resumed, true);
  assert.deepEqual(
    [world.body('test-push-agent').logicalPosition.tileY, top.logicalPosition.tileY, base.logicalPosition.tileY],
    [15, 16, 16],
  );
});
test('运动预览逐帧匹配五套预设及服务自定义参数的实际显示位置', () => {
  const doc = parseDungeonMapDocumentV3(
    JSON.parse(fs.readFileSync('config/dungeonMapPresets/dungeon_interaction_test.json')),
  );
  const spawn = resolveDungeonDocumentPlayerSpawn(doc, {
    'interaction-main-ground': JSON.parse(
      fs.readFileSync('config/sceneEnvironmentPresets/interaction-main-ground.json'),
    ),
  });
  for (const [mode, overrides] of [
    ['step', {}],
    ['continuous', {}],
    ['sync', {}],
    ['impulse', {}],
    ['inertia', {}],
    [
      'sync',
      { pushPause: 0.2, pushFollowDelay: 0.12, pushCurve: 'easeOut', pushSpeed: 0.75, pushApproachDistance: 0.2 },
    ],
    ['step', { pushKeepContact: true, pushCurve: 'easeInOut', pushContactSpeed: 2, pushReleaseSpeed: 0.6 }],
    [
      'step',
      {
        pushFollow: false,
        pushGlide: true,
        pushSlideTiles: 4,
        pushTargetSpeed: 2,
        pushDeceleration: 0.6,
        pushMinSpeed: 0.35,
        pushCurve: 'easeIn',
      },
    ],
  ]) {
    const { runtime, services } = fixture(doc, spawn);
    services.invokeAction('agent.configure-group', {
      agents: ['push-east-top', 'push-east-base'].map((entityId) => ({
        entityId,
        receivedPushMode: mode,
        ...overrides,
      })),
    });
    const engine = runtime.movementResolver;
    engine.worldPositionFor = (x, y) => [x, 0, y];
    setDungeonRuntimePlayerPosition(runtime, { tileX: 11, tileY: 13 });
    const profile = resolveParameters(mode, overrides);
    const count = profile.pushFollow && !profile.pushGlide ? 2 : 1;
    const preview = buildPushPreview(profile, 0.6, 0.45, count);
    function push() {
      const action = startDungeonPlayerMovement(runtime, 'south', {
        movementTimingMode: 'seconds-per-tile',
        movementSecondsPerTile: 0.6,
        resolveWorldPosition: (p) => [p.tileX, 0, p.tileY],
      });
      assert.equal(action.actionKind, 'push');
    }
    let remaining = count - 1;
    engine.subscribeGroupCompleted(() => {
      if (remaining > 0) {
        remaining--;
        push();
      }
    });
    push();
    for (let frame = 1; frame <= 120; frame++) {
      engine.tick(preview.duration / 120);
      const pos = preview.sample((frame * preview.duration) / 120);
      for (const id of ['$dungeon-player', 'push-east-top', 'push-east-base']) {
        const y = runtime.traversal.body(id).worldPosition[2] - 13;
        const expected = id === '$dungeon-player' ? pos.actor : pos.target;
        assert.ok(
          Math.abs(y - expected) < 1e-6,
          mode + ' ' + id + ' frame ' + frame + ' expected ' + expected + ' got ' + y,
        );
      }
    }
  }
});
