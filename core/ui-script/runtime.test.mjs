import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import preset from '../../config/uiPreviewPresets/party_attributes.json' with { type: 'json' };
import { UiRuntimeTree } from '../ui-document/uiRuntimeTree.ts';
import { ScriptRuntime } from './runtime.ts';
import { UIScript } from './index.ts';

const hooks = registerHooks({
  load(url, ctx, next) {
    if (!url.includes('/uiPreviewPresets/scripts/') || !url.endsWith('.ts')) return next(url, ctx);
    const { outputText } = ts.transpileModule(readFileSync(new URL(url), 'utf8'), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext },
    });
    return { format: 'module', shortCircuit: true, source: outputText };
  },
});
const entries = await Promise.all(
  preset.metadata.scripts.map(async (mount) => ({
    mount,
    type: (await import('../../config/uiPreviewPresets/scripts/' + mount.source)).default,
  })),
);
const { default: TogglePanel } = await import('../../config/uiPreviewPresets/scripts/shared/TogglePanel.ts');
hooks.deregister();

test('node reference, property, action and cleanup use this instance only', () => {
  const rt = new ScriptRuntime(new UiRuntimeTree(preset));
  rt.mount([
    {
      type: TogglePanel,
      mount: {
        id: 'toggle',
        node: 'character-name',
        properties: { initiallyVisible: false },
        references: { target: 'roster' },
      },
    },
  ]);
  assert.equal(rt.tree.getNode('roster').visible, false);
  rt.action('toggle.toggle');
  assert.equal(rt.tree.getNode('roster').visible, true);
  rt.tree.removeNode('character-name');
  assert.equal(rt.scripts.size, 0);
  assert.equal(preset.nodes.roster.visible, true);
  rt.dispose();
});
function create() {
  const rt = new ScriptRuntime(new UiRuntimeTree(preset));
  rt.mount(entries);
  assert.deepEqual(rt.records, []);
  return rt;
}
test('preview and game controllers isolate selection, page and events', () => {
  const a = create(),
    b = create();
  let id;
  a.on('characterChanged', (v) => (id = v));
  a.action('attributes.select', undefined, { key: 'actor1', listId: 'roster' });
  assert.equal(id, 'actor1');
  a.call('switchPage', 'combat');
  a.flush();
  assert.equal(a.tree.getSnapshot().values['attributes.character'], '雷恩');
  assert.equal(b.tree.getSnapshot().values['attributes.character'], '艾莉西亚');
  assert.equal(a.tree.getNode('combat').visible, true);
  a.run('preview', 'empty', []);
  a.flush();
  assert.equal(a.tree.getSnapshot().values['attributes.combatEmpty'], true);
  assert.throws(() => b.call('reconcile'));
  a.dispose();
  b.dispose();
});
test('write takes effect until the bound value itself changes', () => {
  const rt = create(),
    node = rt.requireNode('combat');
  node.visible = true;
  assert.equal(node.visible, true);
  assert.equal(rt.records[0].level, '警告');
  rt.call('selectCharacter', 'actor1');
  rt.flush();
  assert.equal(node.visible, true);
  rt.call('switchPage', 'combat');
  rt.flush();
  assert.equal(node.data.bindings.visible.source, 'attributes.combatActive');
  rt.call('switchPage', 'general');
  rt.flush();
  assert.equal(node.visible, false);
  rt.dispose();
});
test('removing a dynamic subtree cancels timers and releases the script exactly once', () => {
  let count = 0,
    removed = 0;
  class Live extends UIScript {
    onMount() {
      this.repeat(0.1, () => count++);
    }
    onDestroy() {
      removed++;
    }
  }
  const rt = create(),
    node = rt.createNode('group');
  const child = node.createChild('label', { content: 'Hello' });
  child.addScript(Live);
  rt.step(0.1);
  node.destroy();
  rt.step(0.1);
  assert.equal(child.isValid, false);
  rt.dispose();
  assert.equal(count, 1);
  assert.equal(removed, 1);
});
test('real overlay inputs can include functions and no preview script is needed', () => {
  const sample = create().controller;
  const rt = new ScriptRuntime(new UiRuntimeTree(preset));
  rt.mount(entries.slice(0, 1), {
    roster: sample.roster,
    getAttributes: () => ({ hp: 555 }),
    definitions: sample.definitions,
  });
  assert.equal(rt.scripts.size, 1);
  assert.equal(rt.tree.getSnapshot().values['attributes.general'][0].rows[0].value, '555');
  rt.dispose();
  sample.ui.dispose();
});
test('subtree duplication remaps node, script, action and binding references', async () => {
  const { duplicateUiSubtree } = await import('../ui-document/uiDocument.hierarchy.ts');
  const doc = structuredClone(preset);
  doc.metadata.scripts = [
    { id: 'first', node: 'attributes', source: 'A.ts', references: { child: 'character-name', peer: 'second' } },
    { id: 'second', node: 'character-name', source: 'B.ts' },
  ];
  doc.nodes['character-name'].props.action = 'first.close';
  doc.nodes['character-name'].bindings.text.source = 'second.title';
  duplicateUiSubtree(doc, 'attributes');
  const copy = doc.metadata.scripts[2];
  assert.equal(copy.references.child, 'character-name-copy');
  assert.equal(copy.references.peer, 'second_2');
  assert.equal(doc.nodes['character-name-copy'].bindings.text.source, 'second_2.title');
  assert.equal(doc.nodes['character-name-copy'].props.action, 'first_2.close');
});
test('logging arbitrary host references cannot interrupt input injection', () => {
  const rt = create();
  rt.tracing = true;
  rt.setInputs({ definitions: Object.create(null), getAttributes: () => ({ hp: 89 }) });
  assert.equal(rt.controller.getAttributes().hp, 89);
  rt.dispose();
});
