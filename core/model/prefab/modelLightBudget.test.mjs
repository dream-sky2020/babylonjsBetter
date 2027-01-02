import assert from 'node:assert/strict';
import test from 'node:test';
import { limitModelLights, modelLightBudget } from './modelLightBudget.ts';

function engineFor(vertex, fragment, bindings = 24) {
  const gl = {
    MAX_VERTEX_UNIFORM_BLOCKS: 0, MAX_FRAGMENT_UNIFORM_BLOCKS: 1, MAX_UNIFORM_BUFFER_BINDINGS: 2,
    getParameter: key => [vertex, fragment, bindings][key],
  };
  return { supportsUniformBuffers: true, getRenderingCanvas: () => ({ getContext: () => gl }) };
}

test('glTF 导入后按较小的 WebGL 块预算限制灯光，保留较低的材质设置', () => {
  const budget = modelLightBudget(engineFor(12, 16));
  assert.equal(budget, 8);
  assert.equal(modelLightBudget(engineFor(16, 14)), 10);
  assert.equal(modelLightBudget(engineFor(24, 24, 16)), 12);
  const materials = [{maxSimultaneousLights: 15}, {maxSimultaneousLights: 4}, {}];
  limitModelLights(materials, budget);
  assert.deepEqual(materials, [{maxSimultaneousLights: 8}, {maxSimultaneousLights: 4}, {}]);
});

test('非 UBO 和 WebGPU 保留现有上限，无法查询 WebGL 上下文时用保守预算', () => {
  assert.equal(modelLightBudget({supportsUniformBuffers: false}), Infinity);
  assert.equal(modelLightBudget({supportsUniformBuffers: true, isWebGPU: true}), Infinity);
  assert.equal(modelLightBudget({supportsUniformBuffers: true, getRenderingCanvas: () => null}), 8);
});
