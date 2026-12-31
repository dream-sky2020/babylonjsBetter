import test from 'node:test';
import assert from 'node:assert/strict';
import { PreviewEditStore } from './PreviewEditStore.ts';
import { UiRuntimeTree } from '../../../core/ui-document/uiRuntimeTree.ts';
import { ScriptRuntime } from '../../../core/ui-script/runtime.ts';
import inventory from '../../../config/uiPreviewPresets/runtime_demo_inventory.json' with { type: 'json' };

function start() {
  const tree = new UiRuntimeTree(inventory, inventory.previewContext, true);
  const ui = new ScriptRuntime(tree);
  ui.mount([]);
  const store = new PreviewEditStore(inventory, tree, ui, () => ({
    bindableFields: [{ key: 'text', propertyPath: 'content' }],
  }));
  return { store, tree, ui };
}

test('editing live list properties retains item bindings and isolates siblings and the design', () => {
  const original = structuredClone(inventory);
  const { store, tree, ui } = start();
  const [a, b] = ui.requireNode('bag').list.instances;
  const id = a.findNode('item-name').id;
  const other = b.findNode('item-name').id;
  const before = store.getDocument().nodes[other].props.content;
  const name = store.getDocument().nodes[id].props.content;
  assert.equal(name, a.row.item.name);
  store.updateNode(id, 'edit', (n) => {
    n.props.content = 'temp';
    n.cssText = 'color:red';
    n.opacity = 0.4;
  });
  assert.equal(store.getDocument().nodes[id].bindings.text.source, '$item.name');
  assert.equal(store.getDocument().nodes[id].props.content, 'temp');
  assert.equal(store.getDocument().nodes[other].props.content, before);
  assert.equal(tree.getNode(id).opacity, 0.4);
  ui.update({
    ...ui.context,
    items: ui.context.items.map((item, i) => (i === 0 ? { ...item, name: 'changed' } : item)),
  });
  assert.equal(store.getDocument().nodes[id].props.content, 'changed');
  store.reset(id, 'cssText');
  assert.equal(tree.getNode(id).cssText, undefined);
  assert.equal(tree.getNode(id).opacity, 0.4);
  store.reset(id);
  assert.equal(store.modified(id).length, 0);
  assert.equal(store.getDocument().nodes[id].props.content, 'changed');
  assert.deepEqual(inventory, original);
  ui.dispose();
  tree.dispose();
});

test('cancelling a drag keeps concurrent script writes and removes the edit marker', () => {
  const { tree, store, ui } = start();
  const layout = structuredClone(tree.getNode('heading').layout);
  store.beginTransaction('drag');
  store.updateNode('heading', 'move', (n) => (n.layout.zIndex = 12));
  tree.setProps('heading', { textColor: '#00ff44' });
  store.updateNode('heading', 'move', (n) => (n.layout.zIndex = 15));
  assert.equal(store.rollbackTransaction(), true);
  assert.deepEqual(tree.getNode('heading').layout, layout);
  assert.equal(tree.getNode('heading').props.textColor, '#00ff44');
  assert.deepEqual(store.modified('heading'), []);
  ui.dispose();
  tree.dispose();
});

test('preview bindings and mock values update immediately and disappear on reset', () => {
  const { tree, store, ui } = start();
  store.mutate('bind', (doc) => {
    doc.previewContext.myColor = '#aa1122';
    doc.nodes.heading.bindings = { ...doc.nodes.heading.bindings, 'prop:textColor': { source: 'myColor' } };
  });
  assert.equal(tree.getNode('heading').props.textColor, '#aa1122');
  store.updateNode('heading', 'manual override', (n) => {
    n.props.textColor = '#ffee00';
  });
  assert.equal(tree.getNode('heading').props.textColor, '#ffee00');
  store.reset('heading');
  assert.equal(tree.getNode('heading').props.textColor, inventory.nodes.heading.props.textColor);
  ui.dispose();
  tree.dispose();
});
