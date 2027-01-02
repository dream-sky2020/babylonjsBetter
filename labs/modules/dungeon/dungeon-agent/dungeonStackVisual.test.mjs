import test from 'node:test';
import assert from 'node:assert/strict';
import { FreeCamera, MeshBuilder, NullEngine, Scene, StandardMaterial, TransformNode, Vector3 } from '@babylonjs/core';
import { bindDungeonStackVisuals, identifyStackObject } from './dungeonStackVisual.ts';
import { validateVisualObjects } from '../../../../core/entity/components/visual-objects.component.ts';

test('视觉对象兼容旧地图，保留显式关闭并拒绝非布尔值', () => {
  const body = { name: 'body', kind: 'sphere', diameter: 1, color: '#ffffff', offset: [0, 0, 0] };
  const component = { version: 1, objects: [body, { ...body, name: 'shadow', followStackPriority: false }] };
  const saved = JSON.parse(JSON.stringify(component));
  assert.deepEqual(validateVisualObjects(saved), []);
  assert.equal(saved.objects[1].followStackPriority, false);
  saved.objects[1].followStackPriority = 'false';
  assert.match(validateVisualObjects(saved).join(), /followStackPriority/);
});

test('长方体视觉对象要求宽高深均为正的有限数', () => {
  const box = { name: 'crate', kind: 'box', width: 15, height: 0.6, depth: 7, color: '#e6a249', offset: [4, 0.3, 0] };
  const check = object => validateVisualObjects({ version: 1, objects: [object] });
  assert.deepEqual(check(box), []);
  for (const field of ['width', 'height', 'depth']) {
    for (const invalid of [undefined, 0, -1, Infinity, NaN]) {
      assert.ok(check({ ...box, [field]: invalid }).length);
    }
  }
});

for (const alpha of [1, 0.5]) {
  test(`同一实体仅开启跟随的模型随优先级切换，分开后恢复默认顺序 (alpha=${alpha})`, async () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    new FreeCamera('camera', new Vector3(0, 0, -5), scene);
    const draws = [];
    const actors = new Map();
    const world = { actors, occupantIdsByTile: [new Set(['b', 'a']), new Set()] };
    const release = bindDungeonStackVisuals(scene, () => world);
    try {
      for (const id of ['b', 'a', 'fixed']) {
        if (id !== 'fixed') actors.set(id, { id, kind: 'agent', enabled: true, tileIndex: 0, stackPriority: 0 });
        const mesh = MeshBuilder.CreateBox(id, {}, scene);
        mesh.material = new StandardMaterial(id, scene);
        mesh.material.alpha = alpha;
        mesh.onBeforeDrawObservable.add(() => draws.push(id));
        if (id === 'b') identifyStackObject(mesh, id);
        else {
          const model = new TransformNode(id, scene);
          mesh.parent = model;
          identifyStackObject(model, 'a', id !== 'fixed');
        }
      }
      await scene.whenReadyAsync();
      const render = () => {
        draws.length = 0;
        scene.render();
        return [...draws];
      };
      assert.deepEqual(render(), ['a', 'fixed', 'b']);
      actors.get('a').stackPriority = 5;
      assert.deepEqual(render(), ['b', 'fixed', 'a']);
      actors.get('a').stackPriority = -5;
      assert.deepEqual(render(), ['a', 'fixed', 'b']);
      actors.get('a').tileIndex = 1;
      world.occupantIdsByTile[0].delete('a');
      world.occupantIdsByTile[1].add('a');
      assert.deepEqual(render(), ['b', 'a', 'fixed']);
    } finally {
      release();
      scene.dispose();
      engine.dispose();
    }
  });
}
