import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createServer } from 'vite';
import { JSDOM } from 'jsdom';
import { parseDungeonMapDocumentV3 } from '../../../core/map-document/dungeonMapDocument.storageV3.ts';
import { createDungeonRuntime, setDungeonRuntimePlayerPosition } from '../../../core/dungeon-runtime/dungeonRuntime.ts';
import { DungeonAgentSystem } from '../../../core/dungeon-agent/dungeonAgentSystem.ts';
import { createDungeonAgentControl } from '../../../core/dungeon-agent/dungeonAgentControl.ts';
import { createDefaultDungeonAgentControllerRegistry } from '../../../core/dungeon-agent/dungeonAgent.controllers.ts';
import { resolveDungeonDocumentPlayerSpawn } from '../../../core/dungeon-player-spawn/dungeonPlayerSpawn.document.ts';
import { startDungeonPlayerMovement } from '../../../core/dungeon-player-movement/dungeonPlayerMovement.ts';
import { allocateDungeonAgentStorage } from '../../modules/dungeon/dungeon-agent/dungeonAgentStorage.memory.ts';
import { readDungeonEntityVisuals } from '../../../core/dungeon-visual-object/dungeonVisualDocument.ts';

test('红蓝球自动相遇、穿过、折返，手动固定后支持 A/B 推动并同步重启', async () => {
  const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true, include: [] }, resolve: { alias: { '@': path.resolve('.') } } });
  const dom = new JSDOM('<main></main>');
  const previous = globalThis.document;
  globalThis.document = dom.window.document;
  try {
    const { stackBallDemo } = await server.ssrLoadModule('/labs/composable/dungeon-interaction-lab/stackBallDemo.ts');
    const doc = parseDungeonMapDocumentV3(JSON.parse(fs.readFileSync('config/dungeonMapPresets/dungeon_interaction_test.json')));
    const spawn = resolveDungeonDocumentPlayerSpawn(doc, { 'interaction-main-ground':
      JSON.parse(fs.readFileSync('config/sceneEnvironmentPresets/interaction-main-ground.json')) });
    const red = 'stack-ball-west', blue = 'stack-ball-east';
    const visuals = readDungeonEntityVisuals(doc);
    assert.deepEqual(visuals.errors, []);
    const objects = [red, blue].map(id => visuals.definitions.get(id).objects[0]);
    assert.ok(objects.every(o => o.kind === 'sphere' && o.followStackPriority));
    assert.notEqual(objects[0].color, objects[1].color);
    for (const strategy of ['top-only', 'all']) {
      const runtime = createDungeonRuntime(doc, spawn);
      const data = allocateDungeonAgentStorage(1, doc.identity.presetKey, runtime);
      const system = new DungeonAgentSystem(runtime, createDefaultDungeonAgentControllerRegistry(), data.storage);
      const control = createDungeonAgentControl(() => ({ system, loadId: 1, map: runtime.map }));
      const root = document.createElement('div');
      let refresh;
      const dispose = stackBallDemo.setup({
        scheduler: { register(task) { refresh = task.run; return () => { refresh = undefined; }; } },
        ui: { addPanel: () => ({ root, content: root }) }, services: { get: () => control },
        memory: { acquire: () => ({ current: data.state, markChanged() {} }) },
        communication: { request() {}, publish() {} },
      });
      const [stack, patrol] = root.querySelectorAll('button');
      const origin = 14 * runtime.map.width + 7;
      const order = () => runtime.traversal.getStackAt(origin);
      const tick = n => { for (let i = 0; i < n; i++) system.update(0.1); };
      const positions = () => [red, blue].map(id => runtime.traversal.body(id).tileIndex - origin);
      const waitAt = (left, right) => {
        for (let i = 0; i < 75; i++) {
          const [r, b] = positions();
          if (r === left && b === right && ![red, blue].some(id => runtime.movementResolver.isBusy(id))) return;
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
      stack.click();
      data.state.agents.get(blue).stackPriorityOverride = 20;
      tick(100);
      assert.deepEqual(order(), [red, blue]);
      refresh();
      assert.match(root.textContent, /蓝球在上/);
      setDungeonRuntimePlayerPosition(runtime, { tileX: 7, tileY: 13 });
      const attempt = startDungeonPlayerMovement(runtime, 'south', {
        pushStrategy: strategy, movementTimingMode: 'seconds-per-tile', movementSecondsPerTile: 0.2,
        resolveWorldPosition: p => [p.tileX, 0, p.tileY],
      });
      assert.equal(attempt.actionKind, 'push');
      runtime.movementResolver.tick(1);
      assert.deepEqual(positions(), strategy === 'all' ? [16, 16] : [0, 16]);
      assert.equal(runtime.playerPosition.tileY, strategy === 'all' ? 14 : 13);
      if (strategy === 'all') {
        stack.click();
        assert.deepEqual(positions(), [16, 16]);
        setDungeonRuntimePlayerPosition(runtime, { tileX: 7, tileY: 13 });
      }
      patrol.click();
      assert.deepEqual(positions(), [-2, 2]);
      waitAt(0, 0);
      assert.deepEqual(order(), [red, blue]);
      waitAt(2, -2);
      dispose();
      assert.equal(refresh, undefined);
    }
  } finally {
    globalThis.document = previous;
    dom.window.close();
    await server.close();
  }
});
