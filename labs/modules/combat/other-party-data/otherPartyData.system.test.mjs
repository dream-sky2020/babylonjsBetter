import assert from 'node:assert/strict';
import test from 'node:test';
import { LabState } from '../../../kit/lab-state/LabState.ts';
import { LabMemoryRegistry } from '../../../kit/shared-memory/LabMemory.ts';
import { createOtherPartyDataSystem } from './otherPartyData.system.ts';
import { createTurnManagerSystem } from '../turn-manager/turnManager.system.ts';

test('roster updates reach the turn system and restore without a DOM', async t => {
  const registry = new LabMemoryRegistry();
  const labState = new LabState({ labId: 'combat-ui-lab' });
  let restored;
  const teams = createOtherPartyDataSystem({ memory: registry.scope('other-party-data'), labState },
    value => { restored = value; });
  const turns = createTurnManagerSystem({ memory: registry.scope('turn-manager'), labState });
  t.after(() => { turns.dispose(); teams.dispose(); labState.dispose(); registry.dispose(); });
  const initial = turns.teams().length;
  teams.add('player', '重复');
  teams.add('  guest  ', '  客队 ');
  teams.add('guest', '重复');
  assert.equal(turns.teams().length, initial + 1);
  assert.equal(teams.rename('guest', '  '), '客队');
  teams.rename('guest', '队友');
  const checkpoint = await labState.captureCheckpoint();
  teams.remove('guest');
  assert.equal(turns.teams().length, initial);
  await labState.restoreCheckpoint(checkpoint);
  assert.deepEqual(restored.队伍.at(-1), { id: 'guest', 名称: '队友' });
  assert.equal(turns.teams().at(-1).名称, '队友');
});
