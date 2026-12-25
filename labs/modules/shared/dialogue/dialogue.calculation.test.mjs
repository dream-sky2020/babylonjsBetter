import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { createServer } from 'vite';

test('random dialogue demos replay and resume without drawing twice', async () => {
  const server = await createServer({ configFile: false, cacheDir: `node_modules/.cache/vite-tests/dialogue-calc-${process.pid}`,
    server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] },
    resolve: { alias: { '@': path.resolve('.') } }, logLevel: 'error' });
  try {
    const { createDialogueManager } = await server.ssrLoadModule('/labs/modules/shared/dialogue/dialogue.runtime.ts');
    const { compileDialogueEditorDocument } = await server.ssrLoadModule('/core/dialogue-map/dialogueCompiler.ts');
    const { parseDialogueEditorDocument } = await server.ssrLoadModule('/core/dialogue-map/dialogueMap.ts');
    const { dialogueRuleCatalog } = await server.ssrLoadModule('/labs/modules/shared/dialogue/dialogueRuleCatalog.ts');
    const { LabCommunication } = await server.ssrLoadModule('/labs/kit/labCommunication.ts');
    const { createLabEvent } = await server.ssrLoadModule('/labs/kit/labCommunication.types.ts');
    const { addTomlInteger } = await server.ssrLoadModule('/core/dungeon-interaction/dungeonDialogueComponentInput.ts');
    const bus = new LabCommunication();
    const world = bus.scope('world'), dialogue = bus.scope('dialogue');
    const receipts = [], quests = [], values = new Map();
    world.on(createLabEvent('dialogue.reward.granted'), payload => receipts.push(payload));
    world.on(createLabEvent('dialogue.quest.accepted'), payload => quests.push(payload));
    let stock = '[stock]\npotions = 12';
    const map = {
      loadId: 4,
      execute(action) {
        assert.equal(action.type,'shared-variable');
        assert.equal(action.variableOperation,'add');
        assert.equal(typeof action.value,'number');
        values.set(action.variableId,(values.get(action.variableId) ?? 0) + action.value);
      },
      readMemory: key => values.get(key.split('.').at(-1)) ?? 0,
      addTomlInput({ path, amount }) { return stock = addTomlInteger(stock,path,amount); },
    };
    const { runDialogueEffect } = await server.ssrLoadModule('/labs/modules/shared/dialogue/dialogue.effects.ts');
    const manager = createDialogueManager({
      config: { preset: 'random_chest_demo', entry: 'start', 'ui-preset': 'test' },
      load: async (key, entry) => {
        const raw = JSON.parse(readFileSync('config/dialogueMapPresets/' + key + '.json', 'utf8'));
        const compiled = compileDialogueEditorDocument(parseDialogueEditorDocument(raw), entry, dialogueRuleCatalog);
        assert.ok(compiled.program, JSON.stringify(compiled.issues));
        return compiled.program;
      },
      acquireInput: () => () => {},
      open: async () => ({ update() {}, dispose() {}, show() {}, hide() {} }),
      runEffect: (instruction, request, signal) => runDialogueEffect(dialogue, instruction, request, signal),
    });
    const settle = async () => {
      await new Promise(resolve => setImmediate(resolve));
      assert.equal(manager.inspect().status, 'playing', manager.inspect().error);
      return manager.checkpoint();
    };
    const choose = async id => {
      assert.equal(manager.choose(id), true);
      return settle();
    };
    await manager.start({ map, seed: 123 });
    const first = await choose('start:open');
    assert.equal(first.calculation.cursor, 3);
    const { 奖励, 数量, 骰点 } = first.calculation.locals;
    assert.equal(values.get(奖励.id),数量);
    assert.deepEqual(receipts,[{ itemId:奖励.id, count:数量, lucky:骰点 >= 18 }]);
    assert.equal(first.nodeId, first.calculation.locals.骰点 >= 18 ? 'lucky' : 'plain');
    const second = await choose(first.nodeId + ':again');
    assert.equal(second.calculation.cursor, 6);
    manager.cancel();
    await manager.start({ map, resume: JSON.parse(JSON.stringify(first)) });
    assert.deepEqual(await settle(), first);
    assert.equal(receipts.length,2);
    assert.deepEqual(await choose(first.nodeId + ':again'), second);
    manager.cancel();
    await manager.start({ map, seed: 123 });
    assert.deepEqual(await choose('start:open'), first);
    manager.cancel();
    await manager.start({ presetKey: 'random_sampler_demo', seed: 21 });
    const { locals, cursor } = (await settle()).calculation;
    assert.equal(cursor, 2);
    assert.equal(new Set(locals.货架).size, 3);
    assert.equal(locals.货架[locals.索引], locals.推荐);
    assert.equal((await choose('goods:again')).calculation.locals.价格, locals.价格);
    manager.cancel();
    await manager.start({ presetKey: 'random_dice_demo', seed: 99 });
    const dice = (await settle()).calculation.locals;
    assert.equal(dice.总分, dice.点数 + 2);
    manager.cancel();
    await manager.start({ presetKey: 'parameter_quest_demo', seed: 1 });
    assert.deepEqual(quests,[{questId:(await settle()).calculation.locals.任务}]);
    manager.cancel();
    await manager.start({ presetKey: 'parameter_stock_demo', map, seed: 2 });
    const left = 12 - (await settle()).calculation.locals.领取;
    assert.ok(manager.inspect().playback.text.includes('剩余 ' + left));
    manager.cancel();
    await manager.start({ presetKey: 'parameter_score_demo', map, seed: 1, inputs:{
      积分:{ kind:'shared-variable',variableId:'score',valueType:'integer',read:()=>values.get('score') ?? 0 },
    } });
    assert.equal((await settle()).calculation.locals.点数 * 2,values.get('score'));
    manager.cancel();
    await manager.start({ presetKey: 'parameter_wait_demo', map, seed: 3 });
    const changed = createLabEvent('dungeon.variable.changed');
    const {机关,门槛} = manager.inspect().calculation.locals;
    await world.publish(changed,{loadId:4,variableId:机关,current:门槛-1});
    assert.equal(manager.inspect().waiting,true);
    await world.publish(changed,{loadId:4,variableId:机关,current:门槛});
    assert.equal((await settle()).nodeId,'hit');
    manager.dispose();
  } finally { await server.close(); }
});
