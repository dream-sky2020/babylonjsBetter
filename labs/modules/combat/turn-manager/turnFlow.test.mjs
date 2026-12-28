import assert from 'node:assert/strict';
import test from 'node:test';
import { advancePhase } from './turnFlow.ts';
import { TURN_MANAGER_MEMORY } from './turnManager.memory.ts';

test('each click advances one phase in the configured order, then waits at round end', () => {
  const order = ['enemy','player','neutral','ally'];
  const roster = new Set(order);
  let turn = { ...TURN_MANAGER_MEMORY.create(), turnOrder: order };
  const step = phase => {
    turn = advancePhase(turn, roster);
    assert.equal(turn.phase, phase);
  };
  step('RoundStart');
  assert.deepEqual(turn.pendingTeams, order);
  for (const [index, id] of order.entries()) {
    for (const phase of ['TeamTurnStart','TeamActing','TeamTurnEnd']) {
      step(phase);
      assert.equal(turn.currentTeam, id);
      assert.equal(turn.nextTeam, order[index + 1] ?? '');
      assert.deepEqual(turn.actedTeams, order.slice(0, index + Number(phase === 'TeamTurnEnd')));
      assert.deepEqual(turn.pendingTeams, order.slice(index + 1));
    }
  }
  step('RoundEnd');
  assert.equal(turn.round, 1);
  assert.equal(turn.currentTeam, '');
  assert.equal(turn.nextTeam, '');
  assert.deepEqual(turn.actedTeams, order);
  step('RoundStart');
  assert.equal(turn.round, 2);
  assert.deepEqual(turn.actedTeams, []);
  assert.deepEqual(turn.pendingTeams, order);
});

test('skip missing teams, handle empty rounds, and stop when finished', () => {
  const start = { ...TURN_MANAGER_MEMORY.create(), phase: 'RoundStart', turnOrder: ['a','removed','b'] };
  const roster = new Set(['a','b']);
  assert.equal(advancePhase(start, new Set()).phase, 'RoundEnd');
  const first = advancePhase(start, roster);
  assert.equal(first.nextTeam, 'b');
  roster.delete('a');
  assert.equal(advancePhase(first, roster).currentTeam, 'b');
  const finished = { ...start, phase: 'Finished' };
  assert.equal(advancePhase(finished, roster), finished);
});
