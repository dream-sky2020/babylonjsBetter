import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveDungeonMinimapOffset } from './dungeonMinimapPlacement.ts';

const node = { x: 880, y: 16, width: 384, height: 384 };
const canvas = { width: 1280, height: 720 };
const defaultPosition = { centered: false, offsetX: 0, offsetY: 0 };

test('preserves the preset location and keeps the top right anchor when resized', () => {
  assert.deepEqual(resolveDungeonMinimapOffset(node, node, canvas, defaultPosition), { left: 0, top: 0 });
  assert.deepEqual(resolveDungeonMinimapOffset(node, { width: 576, height: 576 }, canvas, defaultPosition), { left: -192, top: 0 });
});

test('positions the scaled map around the canvas center and applies offsets relative to it', () => {
  assert.deepEqual(resolveDungeonMinimapOffset(node, { width: 576, height: 576 }, canvas, {
    centered: true, offsetX: -20, offsetY: 30,
  }), { left: -548, top: 86 });
});

test('manual offsets clamp to the visible bounds', () => {
  assert.deepEqual(resolveDungeonMinimapOffset(node, node, canvas, {
    centered: false, offsetX: -1280, offsetY: 1280,
  }), { left: -880, top: 320 });
});
