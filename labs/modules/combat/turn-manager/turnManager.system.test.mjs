import assert from 'node:assert/strict';
import test from 'node:test';
import { LabState } from '../../../kit/lab-state/LabState.ts';
import { LabMemoryRegistry } from '../../../kit/shared-memory/LabMemory.ts';
import { createTurnManagerSystem } from './turnManager.system.ts';

test('run and restore turns without a panel or overlay', async t => {
  const registry = new LabMemoryRegistry();
  const labState = new LabState({ labId: 'combat-ui-lab' });
  const system = createTurnManagerSystem({ memory: registry.scope('turn-manager'), labState });
  t.after(() => { system.dispose(); labState.dispose(); registry.dispose(); });
  assert.deepEqual(system.current.turnOrder, system.teams().map(team => team.id));
  const phases = [];
  const off = system.subscribe(turn => phases.push(turn.phase));
  system.nextPhase();
  const saved = await labState.captureCheckpoint();
  system.nextPhase();
  assert.equal(system.current.currentTeam, 'player');
  await labState.restoreCheckpoint(saved);
  assert.deepEqual(phases, ['NotStarted', 'RoundStart', 'TeamTurnStart', 'RoundStart']);
  off();
  system.setRound(0);
  assert.equal(system.current.round, 1);
  system.setRound(Number.MAX_SAFE_INTEGER);
  system.setPhase('RoundEnd');
  system.nextPhase();
  assert.equal(system.current.phase, 'RoundEnd');
  assert.equal(phases.length, 4);
});
