import assert from 'node:assert/strict';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { LabState } from '../../../kit/lab-state/LabState.ts';
import { LabMemoryRegistry } from '../../../kit/shared-memory/LabMemory.ts';
import { definePersistentLabData } from '../../../kit/shared-memory/definePersistentLabData.ts';
import { partyDataLabModule } from './partyData.labModule.ts';
import { PARTY_DATA_MEMORY } from './partyData.memory.ts';

test('party-data shares one name within each Lab and restores it through checkpoints', async (t) => {
  const mount = () => {
    const memory = new LabMemoryRegistry();
    const labState = new LabState({ labId: 'party-data-test' });
    const { window } = new JSDOM('<body><section><div></div></section></body>');
    const root = window.document.querySelector('section');
    const ui = {
      addPanel(id, title, options) {
        assert.deepEqual([id, title, options.category], ['party-data', '队伍数据', 'modules']);
        return { root, content: root.firstElementChild };
      },
    };
    const unregister = partyDataLabModule.setup({ memory: memory.scope(partyDataLabModule.id), labState, ui, services: new Map() });
    t.after(() => {
      unregister();
      assert.deepEqual(labState.inspect(), []);
      assert.equal(root.isConnected, false);
      labState.dispose();
      memory.dispose();
      window.close();
    });
    const data = memory.scope('consumer').acquire(PARTY_DATA_MEMORY);
    return { memory, labState, data, name: root.querySelector('input'), window };
  };

  const original = mount();
  const reload = mount();
  assert.deepEqual(original.memory.inspectValue('party-data'), { id: 'player', 名称: '玩家队伍', sharedInventory: { potion: 3, antidote: 1 }, characters: [] });
  assert.equal(original.name.value, '玩家队伍');
  original.name.value = '远征队';
  original.name.dispatchEvent(new original.window.Event('change'));
  assert.equal(original.data.current.名称, '远征队');
  const checkpoint = JSON.parse(JSON.stringify(await original.labState.captureCheckpoint()));
  assert.deepEqual(checkpoint.modules['party-data']['party-data'].data, { id: 'player', 名称: '远征队', sharedInventory: { potion: 3, antidote: 1 }, characters: [] });
  assert.equal(reload.data.current.名称, '玩家队伍');
  await reload.labState.restoreCheckpoint(checkpoint);
  assert.equal(reload.data.current.名称, '远征队');
  assert.equal(reload.name.value, '远征队');
  assert.deepEqual(reload.memory.inspectValue('party-data'), { id: 'player', 名称: '远征队', sharedInventory: { potion: 3, antidote: 1 }, characters: [] });
  for (const sharedInventory of [{ elixir: 7 }, {}]) {
    original.data.replace({ ...original.data.current, sharedInventory });
    await reload.labState.restoreCheckpoint(await original.labState.captureCheckpoint());
    assert.deepEqual(reload.data.current.sharedInventory, sharedInventory);
  }
  for (const count of [-1, 1.5, '3']) {
    assert.throws(() => original.data.replace({ ...original.data.current, sharedInventory: { potion: count } }));
  }
  checkpoint.modules['party-data']['party-data'].data.名称 = 123;
  await assert.rejects(reload.labState.restoreCheckpoint(checkpoint), /存档版本或字段类型无效/);
  assert.equal(reload.data.current.名称, '远征队');
});

test('scalar declarations drive inspection, validation and defaults for older saves', async () => {
  const memory = new LabMemoryRegistry();
  const labState = new LabState();
  const scope = memory.scope('record');
  const definition = definePersistentLabData({
    key: 'record', label: '记录', typeId: 'Record', defaults: { 名称: '队伍', 金币: 0, 已解锁: false },
  });
  const { data, unregister } = definition.register({ memory: scope, labState });
  try {
    assert.equal(scope.readScalar('record', ['金币']), 0);
    assert.throws(() => data.replace({ 名称: '队伍', 金币: '5', 已解锁: false }));
    data.replace({ 名称: '远征队', 金币: 5, 已解锁: true, 临时: 'ignored' });
    assert.deepEqual(labState.createSnapshot().modules.record.record.data, { 名称: '远征队', 金币: 5, 已解锁: true });
    assert.deepEqual(memory.inspectValue('record'), { 名称: '远征队', 金币: 5, 已解锁: true });
    const older = { ...labState.createSnapshot(), modules: { record: { record: { version: 1, data: { 名称: '旧队伍' } } } } };
    await labState.restore(older);
    assert.deepEqual(data.current, { 名称: '旧队伍', 金币: 0, 已解锁: false });
  } finally {
    unregister();
    labState.dispose();
    memory.dispose();
  }
});

test('JSON and TOML declarations derive nested data and merge defaults into older saves', async () => {
  const memory = new LabMemoryRegistry();
  const labState = new LabState();
  const scope = memory.scope('definitions');
  const info = { key: 'nested', label: '嵌套数据', typeId: 'Nested' };
  const toml = definePersistentLabData({
    ...info,
    source: { format: 'toml', text: '"名称" = "队伍"\n"队员" = []\n["仓库"]\n"金币" = 5\n"物品" = []' },
  });
  const json = definePersistentLabData({
    ...info,
    source: { format: 'json', text: '{"名称":"队伍","队员":[],"仓库":{"金币":5,"物品":[]}}' },
  });
  assert.deepEqual(toml.create(), json.create());
  assert.throws(() => definePersistentLabData({ ...info, source: { format: 'json', text: '[]' } }), /根节点/);
  assert.throws(() => definePersistentLabData({ ...info, source: { format: 'toml', text: '[oops' } }), /TOML/);
  const { data, unregister } = toml.register({ memory: scope, labState });
  try {
    const older = { ...labState.createSnapshot(), modules: { nested: { nested: { version: 1, data: {
      名称: '旧队伍', 队员: [{ 名称: '向导', 生命: 10 }], 仓库: { 额外仓位: { 已启用: true }, 金币: 12 },
    } } } } };
    await labState.restore(older);
    assert.equal(scope.readScalar('nested', ['队员', '0', '生命']), 10);
    assert.deepEqual(data.current.仓库, { 额外仓位: { 已启用: true }, 金币: 12, 物品: [] });
    assert.throws(() => data.replace({ ...data.current, 仓库: { ...data.current.仓库, 金币: '12' } }));
    assert.equal(toml.create().仓库.金币, 5);
    assert.deepEqual(labState.createSnapshot().modules.nested.nested.data, data.current);
  } finally {
    unregister();
    labState.dispose();
    memory.dispose();
  }
});
