import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { serviceErrors } from '../../kit/serviceActions.ts';

test('地图和对话编辑器无需运行 Lab 即可发现服务、编辑组成员和保留自定义参数', async () => {
  const server = await createServer({
    configFile: false,
    publicDir: false,
    server: { middlewareMode: true, watch: null, hmr: false, ws: false },
    resolve: { alias: { '@': resolve('.') } },
    optimizeDeps: { noDiscovery: true, include: [] },
    esbuild: { jsx: 'automatic' },
  });
  try {
    const { catalog, needsReferenceMap, switchService } = await server.ssrLoadModule(
      '/labs/standalone/shared/serviceCatalog.ts',
    );
    for (const id of [
      'player.set-push-policy',
      'player.reset-push-policy',
      'agent.set-push-policy',
      'agent.reset-push-policy',
      'actor.teleport',
      'actor.move-step',
      'actor.set-facing',
      'obstacle.set-active',
      'skill-effect.play',
      'skill-effect.stop-group',
      'agent.configure-group',
      'agent.reset',
      'agent.set-controller',
      'agent.reset-controller',
      'agent.set-stack-priority',
      'agent.reset-stack-priority',
    ])
      assert.ok(catalog.has(id), id);
    assert.ok(needsReferenceMap('agent.configure-group'));
    assert.ok(serviceErrors(catalog.get('player.set-push-policy'), { pushContactSpeed: 0 }).length);
    assert.ok(
      serviceErrors(catalog.get('agent.set-push-policy'), { entityId: 'guard', pushMode: 'invalid' }).length,
    );
    assert.deepEqual(
      serviceErrors(catalog.get('agent.configure-group'), {
        agents: [{ entityId: 'guard', receivedPushMode: 'inertia', pushSlideTiles: 3, pushDeceleration: 0.35 }],
      }),
      [],
    );
    assert.equal(needsReferenceMap('skill-effect.play'), false);
    assert.deepEqual(switchService('custom.first', 'custom.second', { foo: true }), { foo: true });
    assert.deepEqual(switchService('actor.teleport', 'agent.reset', { tileId: 'old' }), {
      resetController: true,
      resetFacing: true,
      resetPosition: true,
      resetStackPriority: false,
      resetPushPolicy: false,
    });
    assert.ok(
      serviceErrors(catalog.get('agent.configure-group'), {
        agents: [{ entityId: 'agent', resetFacing: 'false' }],
      }).length,
    );
    assert.ok(serviceErrors(catalog.get('obstacle.set-active'), { entityId: 'wall' }).length);
    const { DungeonKnownServiceParameters, DungeonServiceIdField } = await server.ssrLoadModule(
      '/labs/standalone/shared/ServiceParameters.tsx',
    );
    const map = {
      entities: [{ id: 'guard', name: '守卫', entityType: 'dungeon-agent' }],
      grid: { width: 1, tileIds: ['tile:0,0'] },
    };
    const props = {
      id: 'agent.configure-group',
      parameters: { agents: [{ entityId: 'guard', tileId: 'tile:0,0', controllerId: 'stationary' }] },
      map,
      onChange() {},
    };
    const fields = renderToStaticMarkup(createElement(DungeonKnownServiceParameters, props));
    for (const text of ['守卫', 'stationary', '修改落点', '添加一项', '原始参数 JSON'])
      assert.ok(fields.includes(text), text);
    const picker = renderToStaticMarkup(createElement(DungeonServiceIdField, { value: props.id, onChange() {} }));
    for (const text of ['搜索服务', '批量配置 Agent', '播放特效', 'dungeon-map-loader'])
      assert.ok(picker.includes(text), text);
  } finally {
    await server.close();
  }
});
