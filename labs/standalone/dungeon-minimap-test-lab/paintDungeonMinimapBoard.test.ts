import assert from 'node:assert/strict';
import test from 'node:test';
import { paintDungeonMinimapBoard } from './paintDungeonMinimapBoard.ts';

test('a click changes one cell and is idempotent when repeated', () => {
  const cell = { x: 2, y: 1 };
  const empty = new Set<number>();
  const filled = paintDungeonMinimapBoard(empty, 8, cell, cell, true);
  assert.deepEqual(filled, new Set([10]));
  assert.equal(paintDungeonMinimapBoard(filled, 8, cell, cell, true), filled);
  assert.deepEqual(paintDungeonMinimapBoard(filled, 8, cell, cell, false), empty);
});

test('sparse pointer samples paint and erase all intermediate cells', () => {
  const initial = new Set([2]);
  const from = { x: 1, y: 1 }, to = { x: 6, y: 1 };
  const filled = paintDungeonMinimapBoard(initial, 8, from, to, true);
  assert.deepEqual(filled, new Set([2, 9, 10, 11, 12, 13, 14]));
  assert.deepEqual(paintDungeonMinimapBoard(filled, 8, to, from, false), initial);
});

test('a steep stroke stays continuous, including when drawn upwards', () => {
  const from = { x: 3, y: 6 }, to = { x: 1, y: 0 };
  const filled = paintDungeonMinimapBoard(new Set(), 8, from, to, true);
  assert.deepEqual(filled, new Set([51, 43, 34, 26, 18, 9, 1]));
});
