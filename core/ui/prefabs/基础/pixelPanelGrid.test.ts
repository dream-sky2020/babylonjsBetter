import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getPixelPanelGrid } from './pixelPanelGrid.ts';

const assembly = { naturalWidth: 96, naturalHeight: 96 };

test('边段放不满一个图块时保留图块大小，只显示中间一段', () => {
  const { x, y } = getPixelPanelGrid(assembly, 32, 2, 150, 140, 150, 140);
  assert.deepEqual(x.output, [0, 64, 86, 150]);
  assert.deepEqual(y.output, [0, 64, 76, 140]);
  assert.deepEqual(x.tileSize, [64, 64, 64]);
  assert.deepEqual(y.tileSize, x.tileSize);
  assert.equal(x.tileOrigin[1], 43);
  assert.equal(y.tileOrigin[1], 38);
});

test('两角放不下时省略边段，各角从外侧按原倍率绘制', () => {
  const { x, y } = getPixelPanelGrid(assembly, 32, 4, 81, 40, 81, 40);
  assert.deepEqual(x.tileSize, [128, 128, 128]);
  assert.deepEqual(y.tileSize, x.tileSize);
  assert.deepEqual(x.output, [0, 41, 41, 81]);
  assert.deepEqual(y.output, [0, 20, 20, 40]);
  assert.equal(x.tileOrigin[2] + x.tileSize[2], 81);
  assert.equal(y.tileOrigin[2] + y.tileSize[2], 40);
});

test('编辑器缩小时仍以同一倍率绘制两个轴的图块', () => {
  const { x, y } = getPixelPanelGrid(assembly, 32, 2, 600, 140, 300, 70);
  assert.equal(x.tileSize[0], 32);
  assert.equal(y.tileSize[0], x.tileSize[0]);
  assert.deepEqual(y.output, [0, 32, 38, 70]);
});
