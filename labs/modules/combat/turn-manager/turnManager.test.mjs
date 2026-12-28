import assert from 'node:assert/strict';
import test from 'node:test';
import { LabState } from '../../../kit/lab-state/LabState.ts';
import { LabMemoryRegistry } from '../../../kit/shared-memory/LabMemory.ts';
import { editTeamList, selectCurrentTeam, TURN_MANAGER_MEMORY } from './turnManager.memory.ts';

test('manual changes move team IDs in both directions without advancing the turn', () => {
  const original = { ...TURN_MANAGER_MEMORY.create(), turnOrder: ['a','b','c'], currentTeam: 'b', pendingTeams: ['a','b','c'] };
  const first = editTeamList(original, 'actedTeams', ['b']);
  assert.deepEqual(first, { ...original, actedTeams: ['b'], pendingTeams: ['a','c'] });
  assert.deepEqual(editTeamList(first, 'pendingTeams', ['a','b','c']), original);
  const replaced = editTeamList(first, 'actedTeams', ['a']);
  assert.deepEqual(replaced.pendingTeams, ['c']);
  assert.deepEqual(editTeamList(replaced, 'actedTeams', []).pendingTeams, ['c']);
});

test('reject conflicting writes and repair older checkpoints', async () => {
  const registry = new LabMemoryRegistry();
  const labState = new LabState({ labId: 'combat-ui-lab' });
  const { data, unregister } = TURN_MANAGER_MEMORY.register({ memory: registry.scope('turn-manager'), labState });
  const conflict = { ...data.current, actedTeams: ['a'], pendingTeams: ['a','b'] };
  assert.throws(() => data.replace(conflict));
  const snapshot = JSON.parse(JSON.stringify(await labState.captureCheckpoint()));
  snapshot.modules['turn-manager']['turn-manager'].data = conflict;
  await labState.restoreCheckpoint(snapshot);
  assert.deepEqual(data.current, { ...conflict, pendingTeams: ['b'] });
  unregister();
  labState.dispose();
  registry.dispose();
});

test('current and next team IDs persist independently and old saves default to no next team', async () => {
  const registry = new LabMemoryRegistry();
  const labState = new LabState({ labId: 'combat-ui-lab' });
  const { data, unregister } = TURN_MANAGER_MEMORY.register({ memory: registry.scope('turn-manager'), labState });
  data.replace({ ...data.current, currentTeam: 'player', nextTeam: 'enemy' });
  const saved = JSON.parse(JSON.stringify(await labState.captureCheckpoint()));
  data.replace(TURN_MANAGER_MEMORY.create());
  await labState.restoreCheckpoint(saved);
  assert.equal(data.current.currentTeam, 'player');
  assert.equal(data.current.nextTeam, 'enemy');
  delete saved.modules['turn-manager']['turn-manager'].data.nextTeam;
  await labState.restoreCheckpoint(saved);
  assert.equal(data.current.currentTeam, 'player');
  assert.equal(data.current.nextTeam, '');
  unregister();
  labState.dispose();
  registry.dispose();
});

test('selecting a team splits the order and never wraps after the last team', () => {
  const turn = { ...TURN_MANAGER_MEMORY.create(), round: 5, phase: 'TeamActing', turnOrder: ['enemy', 'npc', 'player'] };
  const first = selectCurrentTeam(turn, 'enemy');
  assert.deepEqual(first, { ...turn, currentTeam: 'enemy', nextTeam: 'npc', pendingTeams: ['npc', 'player'] });
  const middle = selectCurrentTeam(first, 'npc');
  assert.deepEqual(middle, { ...turn, currentTeam: 'npc', nextTeam: 'player', actedTeams: ['enemy'], pendingTeams: ['player'] });
  const last = selectCurrentTeam(middle, 'player');
  assert.deepEqual(last, { ...turn, currentTeam: 'player', actedTeams: ['enemy', 'npc'] });
  assert.deepEqual(selectCurrentTeam(last, ''), { ...turn, pendingTeams: turn.turnOrder });
  assert.deepEqual(editTeamList(last, 'turnOrder', ['player','npc']), {
    ...turn, turnOrder: ['player','npc'], currentTeam: 'player', nextTeam: 'npc', pendingTeams: ['npc'],
  });
  assert.deepEqual(editTeamList(last, 'turnOrder', ['enemy']), { ...turn, turnOrder: ['enemy'], pendingTeams: ['enemy'] });
});
