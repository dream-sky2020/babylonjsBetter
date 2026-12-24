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
    const { resolveDialogueCondition } = await server.ssrLoadModule('/labs/modules/shared/dialogue/dialogue.effects.ts');
    const manager = createDialogueManager({
      config: { preset: 'random_chest_demo', entry: 'start', 'ui-preset': 'test' },
      load: async (key, entry) => {
        const raw = JSON.parse(readFileSync('config/dialogueMapPresets/' + key + '.json', 'utf8'));
        const compiled = compileDialogueEditorDocument(parseDialogueEditorDocument(raw), entry);
        assert.ok(compiled.program, JSON.stringify(compiled.issues));
        return compiled.program;
      },
      acquireInput: () => () => {},
      open: async () => ({ update() {}, dispose() {}, show() {}, hide() {} }),
      runEffect: async (instruction, request) => resolveDialogueCondition(instruction, request),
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
    await manager.start({ seed: 123 });
    const first = await choose('start:open');
    assert.equal(first.calculation.cursor, 3);
    assert.equal(first.nodeId, first.calculation.locals.骰点 >= 18 ? 'lucky' : 'plain');
    const second = await choose(first.nodeId + ':again');
    assert.equal(second.calculation.cursor, 6);
    manager.cancel();
    await manager.start({ resume: JSON.parse(JSON.stringify(first)) });
    assert.deepEqual(await settle(), first);
    assert.deepEqual(await choose(first.nodeId + ':again'), second);
    manager.cancel();
    await manager.start({ seed: 123 });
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
    manager.dispose();
  } finally { await server.close(); }
});
