import assert from 'node:assert/strict';
import test from 'node:test';
import { moveTeam } from './teamMove.ts';
import { selectCurrentTeam, TURN_MANAGER_MEMORY } from './turnManager.memory.ts';

const turn = selectCurrentTeam({ ...TURN_MANAGER_MEMORY.create(), turnOrder: ['a','b','c','d'] }, 'b');

test('reordering the main list preserves the current team and refreshes its neighbors', () => {
  const next = moveTeam(turn, 'turnOrder', 0, 'turnOrder', 4);
  assert.deepEqual(next.turnOrder, ['b','c','d','a']);
  assert.deepEqual(next.actedTeams, []);
  assert.deepEqual(next.pendingTeams, ['c','d','a']);
  assert.equal(next.currentTeam, 'b');
  assert.equal(moveTeam(next, 'turnOrder', 2, 'turnOrder', 1).nextTeam, 'd');
});

test('status transfers preserve ordering, exclusivity and the main list', () => {
  const empty = moveTeam(turn, 'actedTeams', 0, 'pendingTeams', 1);
  assert.deepEqual(empty.pendingTeams, ['c','a','d']);
  assert.deepEqual(empty.actedTeams, []);
  assert.deepEqual(moveTeam(empty, 'pendingTeams', 1, 'actedTeams', 0), turn);
  assert.deepEqual(moveTeam(empty, 'pendingTeams', 2, 'pendingTeams', 0).pendingTeams, ['d','c','a']);
  assert.equal(moveTeam(empty, 'pendingTeams', 0, 'turnOrder', 1), empty);
  assert.equal(moveTeam(empty, 'turnOrder', 1, 'turnOrder', 2), empty);
});
